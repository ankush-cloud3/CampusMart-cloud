import { config } from './config.js';

// Structured JSON lines on stdout. Cloud Run forwards these to Cloud Logging as-is.
// Never pass passwords, tokens, card details or request bodies in here.
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };
const SENSITIVE = /pass|token|secret|cookie|card|cvv|authorization/i;

function clean(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj ?? {})) out[k] = SENSITIVE.test(k) ? '[redacted]' : v;
  return out;
}

function write(level, msg, fields) {
  if (LEVELS[level] < (LEVELS[config.logLevel] ?? 20)) return;
  const line = JSON.stringify({ severity: level.toUpperCase(), time: new Date().toISOString(), message: msg, ...clean(fields) });
  (level === 'error' ? process.stderr : process.stdout).write(line + '\n');
}

export const log = {
  debug: (m, f) => write('debug', m, f),
  info: (m, f) => write('info', m, f),
  warn: (m, f) => write('warn', m, f),
  error: (m, f) => write('error', m, f)
};
