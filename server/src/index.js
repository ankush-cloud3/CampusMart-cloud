import { checkAvailability } from './routes/availability.js';
import { attachChat } from './live-chat.js';
import { createApp } from './app.js';
import { config } from './config.js';
import { pool, ping } from './db.js';
import { log } from './logger.js';

try {
  await ping();
} catch (err) {
  log.error('database unreachable', { error: err.message, code: err.code, host: config.db.socketPath ?? `${config.db.host}:${config.db.port}`, database: config.db.database });
  console.error('\nCould not connect to MySQL. Is it running, and are DB_* values in .env correct?\nThen run: npm run db:setup\n');
  process.exit(1);
}

const app = createApp();
const server = app.listen(config.port, () => log.info('server started', { port: config.port, env: config.env }));

attachChat(server, app);

let checkingAvailability = false;
const availabilityTimer = setInterval(async () => {
  if (checkingAvailability) return;
  checkingAvailability = true;
  try { await checkAvailability(app.locals.publishChat); }
  catch (error) { log.warn('availability.check_failed', { code:error.code }); }
  finally { checkingAvailability = false; }
}, 5000);
availabilityTimer.unref();

const shutdown = (signal) => {
  clearInterval(availabilityTimer);
  log.info('shutting down', { signal });
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
