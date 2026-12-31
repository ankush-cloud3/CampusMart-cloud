import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config.js';
import { ping } from './db.js';
import { log } from './logger.js';
import { AppError } from './errors.js';
import { checkOrigin } from './auth.js';
import { authRouter } from './routes/auth.js';
import { productsRouter } from './routes/products.js';
import { uploadsRouter } from './routes/uploads.js';
import { checkoutRouter, ordersRouter } from './routes/checkout.js';
import { colleges } from './colleges.js';

import { recoveryRouter } from './password-reset.js';
import { availabilityRouter } from './routes/availability.js';
import { sellerReviewsRouter } from './routes/reviews.js';
import { reservationsRouter } from './routes/reservations.js';
import { chatRouter } from './routes/chat.js';
import { sendCode } from './verification.js';

export function createApp({ deliverCode = sendCode } = {}) {
  const app = express();
  app.locals.deliverCode = deliverCode;
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Cloud Run / the Vite proxy

  app.use(
    helmet({
      contentSecurityPolicy: config.isProd
  ? {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        scriptSrc: ["'self'"],
        connectSrc: ["'self'"],
        upgradeInsecureRequests: null
      }
    }
  : false
    })
  );

  // One log line per request: method, path, status, time. No bodies, headers or cookies.
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      if (req.originalUrl.startsWith('/api/health')) return;
      log.info('request', { method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode, ms: Date.now() - start });
    });
    next();
  });

  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());
  app.use(checkOrigin);

  app.get('/api/health', async (_req, res) => {
    try {
      res.json({ status: 'ok', database: (await ping()) ? 'up' : 'down' });
    } catch {
      res.status(503).json({ status: 'degraded', database: 'down' });
    }
  });

  app.get('/api/colleges', (_req, res) => res.json({ colleges }));

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: config.authRateLimit, standardHeaders: true, legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again in a few minutes.' } } });
  app.use(['/api/auth/forgot-password', '/api/auth/reset-password'], authLimiter);
  app.use('/api/auth', recoveryRouter);
  app.use('/api/auth/verify', authLimiter);
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/signup', authLimiter);
  app.put('/api/auth/me', authLimiter); // password re-entry is guessable, so it is limited too

  app.use('/api/auth', authRouter);
  app.use('/api/availability', availabilityRouter);
  app.use('/api/sellers', sellerReviewsRouter);
  app.use('/api/reservations', reservationsRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/products', productsRouter);
  app.use('/api/uploads', uploadsRouter);
  app.use('/api/checkout', checkoutRouter);
  app.use('/api/transactions', ordersRouter);

  app.use('/uploads', express.static(config.uploadDir, { fallthrough: false, index: false, setHeaders: (res) => res.setHeader('Cache-Control', 'public, max-age=604800, immutable') }));

  // In production the built frontend is served from here too (one Cloud Run container).
  if (fs.existsSync(path.join(config.distDir, 'index.html'))) {
    app.use(express.static(config.distDir));
  }

  app.use('/api', (_req, _res, next) => next(new AppError(404, 'NOT_FOUND', 'No such API route.')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err instanceof AppError) return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'BAD_JSON', message: 'The request body is not valid JSON.' } });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: { code: 'TOO_LARGE', message: 'The request is too large.' } });
    if (err?.name === 'MulterError') {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? `Photos must be under ${Math.round(config.maxUploadBytes / 1048576)} MB.` : 'Upload failed.';
      return res.status(400).json({ error: { code: 'UPLOAD_ERROR', message: msg } });
    }
    if (err?.status === 404 && req.path.startsWith('/uploads')) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'File not found.' } });
    log.error('unhandled', { method: req.method, path: req.path, error: err?.message, code: err?.code });
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong on our side. Please try again.' } });
  });

  return app;
}
