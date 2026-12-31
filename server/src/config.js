import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..', '..');

const env = process.env;
const isProd = env.NODE_ENV === 'production';
const isTest = env.NODE_ENV === 'test';

const int = (v, d) => (v === undefined || v === '' ? d : Number.parseInt(v, 10));

export const config = {
  env: env.NODE_ENV || 'development',
  isProd,
  isTest,
  port: int(env.PORT, 4000),
  clientOrigins: (env.CLIENT_ORIGIN || 'http://localhost:3000').split(',').map((s) => s.trim()).filter(Boolean),
  db: {
    host: env.DB_HOST || '127.0.0.1',
    port: int(env.DB_PORT, 3306),
    // On Cloud Run, set DB_SOCKET_PATH=/cloudsql/<project>:<region>:<instance> to use the Cloud SQL socket.
    socketPath: env.DB_SOCKET_PATH || undefined,
    user: env.DB_USER || 'root',
    // The password comes from the environment only. On Cloud Run, map it from Secret Manager.
    password: env.DB_PASSWORD ?? '',
    serverPublicKey: env.DB_SERVER_PUBLIC_KEY ? Buffer.from(env.DB_SERVER_PUBLIC_KEY, 'base64').toString('utf8') : undefined,
    // Tests always run on their own database, so they can never touch your dev data.
    database: isTest ? env.DB_NAME_TEST || 'campusmart_test' : env.DB_NAME || 'campusmart',
    poolSize: int(env.DB_POOL_SIZE, 10)
  },
  jwtSecret: env.JWT_SECRET || 'dev-only-secret-change-me-dev-only-secret-change-me',
  sessionDays: int(env.SESSION_DAYS, 7),
  uploadDir: path.resolve(env.UPLOAD_DIR || path.join(ROOT, 'server', 'uploads')),
  maxUploadBytes: int(env.MAX_UPLOAD_MB, 3) * 1024 * 1024,
  authRateLimit: int(env.AUTH_RATE_LIMIT, isTest ? 100000 : 20),
  logLevel: env.LOG_LEVEL || (isTest ? 'silent' : 'info'),
  distDir: path.join(ROOT, 'dist')
};

if (isProd && (!env.JWT_SECRET || env.JWT_SECRET.length < 32)) {
  throw new Error('JWT_SECRET must be set (32+ characters) in production.');
}
