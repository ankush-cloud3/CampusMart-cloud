// Creates the database, applies schema.sql and loads demo data.
//   npm run db:setup           create + seed if empty
//   npm run db:reset           drop everything and start fresh
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { config } from '../src/config.js';
import { colleges } from '../src/colleges.js';
import { CATEGORIES } from '../src/validation.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const reset = process.argv.includes('--reset');
const DEMO_PASSWORD = 'campus123';

const DOMAINS = {
  bmsce: 'bmsce.ac.in',
  rvce: 'rvce.edu.in',
  msrit: 'msrit.edu',
  pes: 'pes.edu',
  uvce: 'uvce.ac.in',
  nitk: 'nitk.edu.in'
};

const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');
const domainFor = (collegeId) => DOMAINS[collegeId] ?? `${slug(colleges.find((c) => c.id === collegeId)?.shortName ?? collegeId).replace(/\./g, '')}.edu.in`;

// "2 hours ago" -> a real timestamp, so ordering by newest still works.
function postedAt(text, index) {
  const m = /(\d+)\s*(minute|hour|day|week)/i.exec(text ?? '');
  const unit = { minute: 60, hour: 3600, day: 86400, week: 604800 };
  const secs = m ? Number(m[1]) * unit[m[2].toLowerCase()] : 3600;
  return new Date(Date.now() - secs * 1000 - index * 1000);
}

const conn = await mysql.createConnection({
  host: config.db.socketPath ? undefined : config.db.host,
  port: config.db.socketPath ? undefined : config.db.port,
  socketPath: config.db.socketPath,
  user: config.db.user,
  password: config.db.password,
  serverPublicKey: config.db.serverPublicKey,
  multipleStatements: true,
  charset: 'utf8mb4'
});

try {
  const db = config.db.database;
  if (!/^[A-Za-z0-9_]+$/.test(db)) throw new Error('DB_NAME may only contain letters, digits and underscores.');
  if (reset) await conn.query(`DROP DATABASE IF EXISTS \`${db}\``);
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${db}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${db}\``);
  await conn.query(fs.readFileSync(path.join(here, 'schema.sql'), 'utf8'));
  console.log(`Schema ready in database "${db}".`);

  for (const name of CATEGORIES) await conn.query('INSERT IGNORE INTO categories (name) VALUES (?)', [name]);

  const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM users');
  if (n > 0 || process.argv.includes('--no-seed')) {
    console.log(n > 0 ? 'Data already present, skipping seed. Use "npm run db:reset" for a fresh start.' : 'Skipped seed.');
  } else {
    const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
    const listings = JSON.parse(fs.readFileSync(path.join(here, 'seed-listings.json'), 'utf8'));
    const [catRows] = await conn.query('SELECT category_id, name FROM categories');
    const catId = Object.fromEntries(catRows.map((c) => [c.name, c.category_id]));

    await conn.query(
      'INSERT INTO users (full_name, email, password_hash, college_id, branch, hostel) VALUES (?, ?, ?, ?, ?, ?)',
      ['Aarav Sharma', 'aarav.sharma.cs22@rvce.edu.in', hash, 'rvce', 'Computer Science & Engineering', 'Cauvery Hostel, Block B']
    );

    const sellerIds = new Map();
    const used = new Set(['aarav.sharma.cs22@rvce.edu.in']);
    let seeded = 0;

    for (const [i, l] of listings.entries()) {
      const sellerKey = `${l.seller.collegeId}:${l.seller.name}`;
      let sellerId = sellerIds.get(sellerKey);
      if (!sellerId) {
        let email = `${slug(l.seller.name)}@${domainFor(l.seller.collegeId)}`;
        for (let k = 2; used.has(email); k++) email = `${slug(l.seller.name)}${k}@${domainFor(l.seller.collegeId)}`;
        used.add(email);
        const [u] = await conn.query(
          'INSERT INTO users (full_name, email, password_hash, college_id, branch, hostel) VALUES (?, ?, ?, ?, ?, ?)',
          [l.seller.name, email, hash, l.seller.collegeId, l.seller.branch, l.seller.hostelOrArea ?? '']
        );
        sellerId = u.insertId;
        sellerIds.set(sellerKey, sellerId);
      }

      const [p] = await conn.query(
        `INSERT INTO products (seller_id, category_id, title, description, price, original_price, stock, is_active, condition_label, college_id, pickup_spot, specs, tags, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
        [sellerId, catId[l.category], l.title, l.description, l.price, l.originalPrice, l.quantity ?? 1, l.condition, l.collegeId, l.campusPickupSpot, JSON.stringify(l.specs ?? {}), JSON.stringify(l.tags ?? []), postedAt(l.postedAt, i)]
      );

      const photos = (l.images ?? []).slice(0, 2);
      for (const [pos, photo] of photos.entries()) {
        await conn.query('INSERT INTO product_images (product_id, image_url, position) VALUES (?, ?, ?)', [p.insertId, photo, pos + 1]);
      }
      seeded++;
    }
    console.log(`Seeded ${seeded} listings and ${sellerIds.size + 1} users. Demo login: aarav.sharma.cs22@rvce.edu.in / ${DEMO_PASSWORD}`);
  }
} finally {
  await conn.end();
}
