import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { pool } from './db.js';
import { unauthorized, forbidden } from './errors.js';

export const COOKIE = 'cm_session';

export function setSession(res, userId, version) {
  const token = jwt.sign({ sub: String(userId), emailVerified: true, version }, config.jwtSecret, { algorithm: 'HS256', expiresIn: `${config.sessionDays}d` });
  res.cookie(COOKIE, token, {
    httpOnly: true, // not readable from JavaScript, so XSS cannot steal it
    sameSite: 'lax',
    secure: config.isProd && process.env.COOKIE_SECURE !== 'false',
    maxAge: config.sessionDays * 86400 * 1000,
    path: '/'
  });
}

export const clearSession = (res) => res.clearCookie(COOKIE, { path: '/' });

// Loads the signed-in user from the database on every request, so deleted users lose access immediately.
export async function sessionUser(token) {
  if (!token) throw unauthorized();
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw unauthorized('Your session has expired. Please sign in again.');
  }
  if (payload.emailVerified !== true) throw unauthorized('Please sign in and verify your student email.');
  const [rows] = await pool.query(
    "SELECT u.* FROM users u JOIN verified_mailboxes v ON v.user_id=u.user_id AND v.email=u.email LEFT JOIN password_recovery r ON r.user_id=u.user_id WHERE COALESCE(r.session_version,0)=? AND u.user_id=? AND u.college_id='bmsce' AND u.email LIKE '%@bmsce.ac.in'",
    [payload.version ?? 0, Number(payload.sub)]
  );
  if (rows.length === 0) throw unauthorized();
  return rows[0];
}

export async function requireUser(req, _res, next) {
  req.user = await sessionUser(req.cookies?.[COOKIE]);
  next();
}

// Cheap CSRF defence on top of SameSite=Lax: state-changing requests must come from an allowed origin.
export function checkOrigin(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin && !config.clientOrigins.includes(origin) && origin !== `${req.protocol}://${req.get('host')}`) throw forbidden('Request origin is not allowed.');
  next();
}
