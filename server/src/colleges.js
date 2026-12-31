import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';

// One list shared with the frontend (shared/colleges.json).
export const colleges = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared', 'colleges.json'), 'utf8'));
export const collegeById = (id) => colleges.find((c) => c.id === id);
export const collegeIds = colleges.map((c) => c.id);
