import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { pool } from '../db.js';
import { parse, signupSchema, loginSchema, updateDetailsSchema } from '../validation.js';
import { AppError, conflict } from '../errors.js';
import { setSession, clearSession, requireUser } from '../auth.js';
import { toUser } from '../serializers.js';
import { z } from 'zod';
import { beginVerification, finishVerification } from '../verification.js';

export const authRouter = Router();

// A fixed hash to compare against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password-1', 10);

authRouter.post('/signup', async (req, res) => {
  const { name, email, password } = parse(signupSchema, req.body);
  const [[existing]] = await pool.query("SELECT u.user_id, u.college_id, v.email AS verified FROM users u LEFT JOIN verified_mailboxes v ON v.user_id=u.user_id AND v.email=u.email WHERE u.email=?", [email]);
  if (existing && (existing.verified || existing.college_id !== 'bmsce')) throw conflict('EMAIL_TAKEN', 'This email already has an account. Please sign in.');
  const hash = await bcrypt.hash(password, 10);
  const challenge = await beginVerification({ email, name, hash, userId: existing?.user_id }, req.app.locals.deliverCode);
  res.status(202).json(challenge);
});

authRouter.post('/login', async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);
  const [[user]] = await pool.query(`SELECT u.*, v.email AS verified, COALESCE(r.session_version,0) AS session_version
    FROM users u LEFT JOIN verified_mailboxes v ON v.user_id=u.user_id AND v.email=u.email
    LEFT JOIN password_recovery r ON r.user_id=u.user_id WHERE u.email=? AND u.college_id='bmsce'`, [email]);
  const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
  if (!user.verified) throw new AppError(403, 'VERIFICATION_REQUIRED', 'Use Sign Up to verify your student email for the first time.');
  setSession(res, user.user_id, user.session_version);
  res.json({ user: toUser(user) });
});

const verificationSchema = z.object({ challengeId: z.uuid(), code: z.string().regex(/^\d{6}$/, 'Enter the six-digit code.') }).strict();
authRouter.post('/verify', async (req, res) => {
  const { challengeId, code } = parse(verificationSchema, req.body);
  const user = await finishVerification(challengeId, code);
  setSession(res, user.user_id, user.session_version);
  res.json({ user: toUser(user) });
});

authRouter.post('/logout', (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

authRouter.get('/me', requireUser, (req, res) => res.json({ user: toUser(req.user) }));

// Personal details change only after the password is confirmed.
authRouter.put('/me', requireUser, async (req, res) => {
  const { name, branch, hostel, password } = parse(updateDetailsSchema, req.body);
  const ok = await bcrypt.compare(password, req.user.password_hash);
  if (!ok) throw new AppError(403, 'WRONG_PASSWORD', 'Password is incorrect. Details were not changed.', { fields: { password: 'Password is incorrect.' } });
  await pool.query('UPDATE users SET full_name = ?, branch = ?, hostel = ?, details_updated_at = NOW() WHERE user_id = ?', [name, branch, hostel, req.user.user_id]);
  const [rows] = await pool.query('SELECT * FROM users WHERE user_id = ?', [req.user.user_id]);
  res.json({ user: toUser(rows[0]) });
});
