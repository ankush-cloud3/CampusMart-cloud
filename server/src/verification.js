import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { pool, withTransaction } from './db.js';
import { config } from './config.js';
import { AppError } from './errors.js';

export async function sendCode(email, code, purpose = 'signup verification', instructions = 'It expires in 10 minutes. Only enter it on CampusMart.') {
  const sender = process.env.EMAIL_SENDER;
  const key = process.env.EMAIL_API_KEY;
  const unavailable = () => new AppError(503, 'EMAIL_UNAVAILABLE', 'Email delivery is unavailable. Please try again later.');
  if (!sender || !key) throw unavailable();
  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'api-key': key },
      body: JSON.stringify({
        sender: { name: 'CampusMart', email: sender }, to: [{ email }],
        subject: `Your CampusMart ${purpose} code`,
        textContent: `Your CampusMart ${purpose} code is ${code}. ${instructions}`
      }),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw unavailable();
  } catch { throw unavailable(); }
}

function digest(id, code) {
  return createHmac('sha256', config.jwtSecret).update(`campusmart/email/${id}/${code}`).digest();
}

// Each browser challenge is tied to the credentials that initiated it.
export async function beginVerification({ email, userId = null, name = null, hash }, deliver) {
  const id = randomUUID();
  const code = String(randomInt(100000, 1000000));
  await withTransaction(async conn => {
    await conn.query('INSERT INTO email_challenges (email) VALUES (?) ON DUPLICATE KEY UPDATE email = email', [email]);
    const [[row]] = await conn.query('SELECT sent_at > NOW() - INTERVAL 60 SECOND AS cooling FROM email_challenges WHERE email = ? FOR UPDATE', [email]);
    if (row.cooling) throw new AppError(429, 'WAIT_TO_RESEND', 'Wait one minute before requesting another code.');
    await conn.query(`UPDATE email_challenges SET challenge_id=?, user_id=?, signup_name=?, signup_hash=?,
      code_hash=?, attempts=5, sent_at=NOW(), expires_at=NOW() + INTERVAL 10 MINUTE WHERE email=?`,
      [id, userId, name, hash, digest(id, code), email]);
  });
  try { await deliver(email, code); }
  catch (err) {
    await pool.query('DELETE FROM email_challenges WHERE challenge_id=?', [id]);
    throw err;
  }
  return { challengeId: id };
}

export async function finishVerification(id, code) {
  const user = await withTransaction(async conn => {
    const [[challenge]] = await conn.query('SELECT * FROM email_challenges WHERE challenge_id=? AND expires_at>NOW() AND attempts>0 FOR UPDATE', [id]);
    if (!challenge) return null;
    if (!timingSafeEqual(challenge.code_hash, digest(id, code))) {
      await conn.query('UPDATE email_challenges SET attempts=attempts-1 WHERE challenge_id=?', [id]);
      return null;
    }
    let uid = challenge.user_id;
    if (!uid) {
      const [insert] = await conn.query('INSERT INTO users(full_name,email,password_hash,college_id) VALUES (?,?,?,?)',
        [challenge.signup_name, challenge.email, challenge.signup_hash, 'bmsce']);
      uid = insert.insertId;
    }
    const [[account]] = await conn.query("SELECT u.*, COALESCE(r.session_version,0) AS session_version FROM users u LEFT JOIN password_recovery r ON r.user_id=u.user_id WHERE u.user_id=? AND u.email=? AND u.college_id='bmsce' FOR UPDATE", [uid, challenge.email]);
    if (!account || !challenge.signup_hash) return null;
    if (challenge.user_id) {
      const [[verified]] = await conn.query('SELECT user_id FROM verified_mailboxes WHERE user_id=? FOR UPDATE', [uid]);
      if (verified) return null;
      await conn.query('UPDATE users SET password_hash=? WHERE user_id=?', [challenge.signup_hash, uid]);
    }
    await conn.query('INSERT INTO verified_mailboxes(user_id,email) VALUES (?,?) ON DUPLICATE KEY UPDATE email=VALUES(email)', [uid, account.email]);
    await conn.query('DELETE FROM email_challenges WHERE challenge_id=?', [id]);
    return account;
  });
  if (!user) throw new AppError(400, 'INVALID_CODE', 'This code is incorrect or expired. Request a new code if needed.');
  return user;
}
