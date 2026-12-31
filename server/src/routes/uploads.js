import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { requireUser } from '../auth.js';
import { AppError } from '../errors.js';

export const uploadsRouter = Router();

export const UPLOAD_URL = /^\/uploads\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadBytes, files: 1 } });

// Decides the type from the file's own bytes, not from the name or the Content-Type the browser sent.
function sniff(buf) {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 12 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

uploadsRouter.post('/', requireUser, upload.single('photo'), async (req, res) => {
  if (!req.file) throw new AppError(400, 'NO_FILE', 'Choose a photo to upload.');
  const ext = sniff(req.file.buffer);
  if (!ext) throw new AppError(400, 'BAD_FILE_TYPE', 'Photos must be JPEG, PNG or WebP images.');
  const name = `${crypto.randomUUID()}.${ext}`;
  await fs.mkdir(config.uploadDir, { recursive: true });
  await fs.writeFile(path.join(config.uploadDir, name), req.file.buffer);
  res.status(201).json({ url: `/uploads/${name}` });
});
