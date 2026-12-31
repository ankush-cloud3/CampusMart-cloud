import mysql from 'mysql2/promise';
import { config } from './config.js';
import { log } from './logger.js';

export function createPool(overrides = {}) {
  const { db } = config;
  return mysql.createPool({
    host: db.socketPath ? undefined : db.host,
    port: db.socketPath ? undefined : db.port,
    socketPath: db.socketPath,
    user: db.user,
    password: db.password,
    serverPublicKey: db.serverPublicKey,
    database: db.database,
    connectionLimit: db.poolSize,
    waitForConnections: true,
    decimalNumbers: true, // DECIMAL columns come back as numbers, not strings
    dateStrings: false,
    timezone: 'Z',
    charset: 'utf8mb4',
    namedPlaceholders: false,
    ...overrides
  });
}

export const pool = createPool();

export async function ping() {
  const [rows] = await pool.query('SELECT 1 AS ok');
  return rows[0].ok === 1;
}

// Runs fn(conn) inside one transaction: commit on success, rollback on any error.
// Deadlocks are retried a few times; the checkout locks rows in a fixed order so they should be rare.
export async function withTransaction(fn, attempts = 3) {
  for (let i = 1; ; i++) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const result = await fn(conn);
      await conn.commit();
      return result;
    } catch (err) {
      try {
        await conn.rollback();
      } catch (rollbackErr) {
        log.error('rollback failed', { error: rollbackErr.message });
      }
      if (err?.code === 'ER_LOCK_DEADLOCK' && i < attempts) {
        log.warn('deadlock, retrying', { attempt: i });
        continue;
      }
      throw err;
    } finally {
      conn.release();
    }
  }
}

export const parseJson = (v, fallback) => {
  if (v == null) return fallback;
  if (typeof v !== 'string') return v; // MySQL returns parsed JSON, MariaDB returns text
  try {
    return JSON.parse(v);
  } catch {
    return fallback;
  }
};
