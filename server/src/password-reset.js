import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { config } from './config.js';
import { pool, withTransaction } from './db.js';
import { AppError } from './errors.js';
import { emailSchema, passwordSchema, parse } from './validation.js';

export const recoveryRouter = Router();
const requestSchema = z.object({ email: emailSchema }).strict();
const resetSchema = requestSchema.extend({ code: z.string().regex(/^\d{6}$/), password: passwordSchema });
const acknowledgement = { message: 'If this email belongs to a verified account, a recovery code will arrive shortly.' };
const verifiedAccount = `SELECT u.user_id FROM users u JOIN verified_mailboxes v ON v.user_id=u.user_id AND v.email=u.email
  WHERE u.email=? AND u.college_id='bmsce' FOR UPDATE`;

function digest(uid, code) {
  return createHmac('sha256', config.jwtSecret).update(`campusmart/password-reset/${uid}/${code}`).digest();
}

recoveryRouter.post('/forgot-password', async (req, res) => {
  const { email } = parse(requestSchema, req.body);
  const code = String(randomInt(100000, 1000000));
  const uid = await withTransaction(async conn => {
    const [[account]] = await conn.query(verifiedAccount, [email]);
    if (!account) return;
    const id = account.user_id;
    await conn.query('INSERT IGNORE INTO password_recovery (user_id) VALUES (?)', [id]);
    const [[row]] = await conn.query(`SELECT sent_at > NOW() - INTERVAL 60 SECOND AS cooling,
      window_start > NOW() - INTERVAL 10 MINUTE AS in_window, send_count FROM password_recovery WHERE user_id=? FOR UPDATE`, [id]);
    if (row.cooling || (row.in_window && row.send_count >= 3)) return;
    await conn.query(`UPDATE password_recovery SET code_hash=?, attempts=5, expires_at=NOW()+INTERVAL 10 MINUTE,
      sent_at=NOW(), send_count=?, window_start=IF(?,window_start,NOW()) WHERE user_id=?`,
      [digest(id, code), row.in_window ? row.send_count + 1 : 1, Boolean(row.in_window), id]);
    return id;
  });
  if (uid) {
    try { await req.app.locals.deliverCode(email, code, 'password reset'); }
    catch {
      await pool.query('UPDATE password_recovery SET code_hash=NULL WHERE user_id=? AND code_hash=?', [uid, digest(uid, code)]);
      console.warn('CampusMart recovery email delivery failed.');
    }
  }
  res.status(202).json(acknowledgement);
});

recoveryRouter.post('/reset-password', async (req, res) => {
  const { email, code, password } = parse(resetSchema, req.body);
  const updated = await withTransaction(async conn => {
    const [[account]] = await conn.query(verifiedAccount, [email]);
    if (!account) return false;
    const id = account.user_id;
    const [[row]] = await conn.query(`SELECT code_hash FROM password_recovery WHERE user_id=? AND code_hash IS NOT NULL
      AND expires_at>NOW() AND attempts>0 FOR UPDATE`, [id]);
    if (!row) return false;
    if (!timingSafeEqual(row.code_hash, digest(id, code))) {
      await conn.query('UPDATE password_recovery SET attempts=attempts-1 WHERE user_id=?', [id]);
      return false;
    }
    await conn.query('UPDATE users SET password_hash=? WHERE user_id=?', [await bcrypt.hash(password, 10), id]);
    await conn.query('UPDATE password_recovery SET code_hash=NULL, session_version=session_version+1 WHERE user_id=?', [id]);
    await conn.query('DELETE FROM email_challenges WHERE email=?', [email]);
    return true;
  });
  if (!updated) throw new AppError(400, 'INVALID_CODE', 'Invalid or expired recovery code. Request a new code if needed.');
  res.json({ message: 'Password updated. Sign in with your new password.' });
});
