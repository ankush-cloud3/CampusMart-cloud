import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { pool, withTransaction, parseJson } from '../db.js';
import { requireUser } from '../auth.js';
import { parse, productSchema, visibilitySchema, listQuerySchema } from '../validation.js';
import { AppError, notFound, forbidden, conflict } from '../errors.js';
import { collegeById } from '../colleges.js';
import { AVAILABLE_STOCK, PRODUCT_SELECT, toListing, withImages } from '../serializers.js';
import { reservedQuantity } from './reservations.js';
import { UPLOAD_URL } from './uploads.js';
import { config } from '../config.js';
import { log } from '../logger.js';

export const productsRouter = Router();
productsRouter.use(requireUser);

const likeEscape = (s) => s.replace(/[\\%_]/g, (m) => '\\' + m);

const idParam = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw notFound('Item not found.');
  return n;
};

async function categoryId(conn, name) {
  const [rows] = await conn.query('SELECT category_id FROM categories WHERE name = ?', [name]);
  if (rows.length === 0) throw new AppError(400, 'VALIDATION_ERROR', 'Choose a valid category.', { fields: { category: 'Choose a valid category.' } });
  return rows[0].category_id;
}

// Photos must be files this API stored, or ones the product already had (e.g. seeded photos).
function checkImages(images, existing = []) {
  const fields = {};
  for (const url of images) {
    if (existing.includes(url)) continue;
    if (!UPLOAD_URL.test(url) || !fs.existsSync(path.join(config.uploadDir, path.basename(url)))) fields.images = 'One of the photos was not uploaded correctly. Upload it again.';
  }
  if (new Set(images).size !== images.length) fields.images = 'The same photo was added twice.';
  if (Object.keys(fields).length) throw new AppError(400, 'VALIDATION_ERROR', fields.images, { fields });
}

function checkPickup(user, pickupSpot) {
  const college = collegeById(user.college_id);
  if (!college?.campusSpots.includes(pickupSpot)) throw new AppError(400, 'VALIDATION_ERROR', 'Choose a pickup spot from your campus.', { fields: { pickupSpot: 'Choose a pickup spot from your campus.' } });
}

async function loadOne(conn, id) {
  const [rows] = await conn.query(`${PRODUCT_SELECT} WHERE p.product_id = ?`, [id]);
  return (await withImages(conn, rows))[0];
}

// Browse: active listings from the signed-in student's own college, with optional filters and sorting.
productsRouter.get('/', async (req, res) => {
  const q = parse(listQuerySchema, req.query);
  const where = ['p.college_id = ?', 'p.is_active = 1'];
  const args = [req.user.college_id];
  if (q.availableOnly === 'true') where.push(AVAILABLE_STOCK + ' > 0');
  if (q.minSellerRating !== undefined) { where.push('COALESCE(sr.rating, demo.rating) >= ?'); args.push(q.minSellerRating); }
  if (q.category) { where.push('c.name = ?'); args.push(q.category); }
  if (q.condition) { where.push('p.condition_label = ?'); args.push(q.condition); }
  if (q.minPrice !== undefined) { where.push('p.price >= ?'); args.push(q.minPrice); }
  if (q.maxPrice !== undefined) { where.push('p.price <= ?'); args.push(q.maxPrice); }
  if (q.search) {
    const like = `%${likeEscape(q.search)}%`;
    where.push('(p.title LIKE ? OR p.description LIKE ? OR CAST(p.tags AS CHAR) LIKE ?)');
    args.push(like, like, like);
  }
  const order = { newest: 'p.created_at DESC, p.product_id DESC', price_low: 'p.price ASC', price_high: 'p.price DESC', discount: '(p.original_price - p.price) / p.original_price DESC' }[q.sort];
  const [rows] = await pool.query(`${PRODUCT_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`, [...args, q.limit, q.offset]);
  res.json({ listings: (await withImages(pool, rows)).map(toListing) });
});

// The seller's own listings, including hidden and sold-out ones.
productsRouter.get('/mine', async (req, res) => {
  const [rows] = await pool.query(`${PRODUCT_SELECT} WHERE p.seller_id = ? ORDER BY p.created_at DESC, p.product_id DESC`, [req.user.user_id]);
  res.json({ listings: (await withImages(pool, rows)).map(toListing) });
});

productsRouter.get('/:id', async (req, res) => {
  const p = await loadOne(pool, idParam(req.params.id));
  const isOwner = p && p.seller_id === req.user.user_id;
  // Other colleges' items and hidden items look like they do not exist.
  if (!p || (!isOwner && (p.college_id !== req.user.college_id || !p.is_active))) throw notFound('This item is no longer available.');
  res.json({ listing: toListing(p) });
});

productsRouter.post('/', async (req, res) => {
  const b = parse(productSchema, req.body);
  if (b.quantity < 1) throw new AppError(400, 'VALIDATION_ERROR', 'Quantity must be at least 1.', { fields: { quantity: 'Quantity must be at least 1.' } });
  checkPickup(req.user, b.pickupSpot);
  checkImages(b.images);
  const id = await withTransaction(async (conn) => {
    const cat = await categoryId(conn, b.category);
    const [r] = await conn.query(
      `INSERT INTO products (seller_id, category_id, title, description, price, original_price, stock, condition_label, college_id, pickup_spot, specs, tags)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.user.user_id, cat, b.title, b.description || 'Listed on CampusMart.', b.price, b.originalPrice, b.quantity, b.condition, req.user.college_id, b.pickupSpot, JSON.stringify({ Condition: b.condition, Category: b.category }), JSON.stringify([b.category.toLowerCase()])]
    );
    for (const [i, url] of b.images.entries()) await conn.query('INSERT INTO product_images (product_id, image_url, position) VALUES (?, ?, ?)', [r.insertId, url, i + 1]);
    return r.insertId;
  });
  log.info('product.created', { productId: id, sellerId: req.user.user_id });
  res.status(201).json({ listing: toListing(await loadOne(pool, id)) });
});

productsRouter.put('/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const b = parse(productSchema, req.body);
  checkPickup(req.user, b.pickupSpot);
  await withTransaction(async (conn) => {
    // Lock the row so an edit and a purchase of the same item cannot interleave.
    const [rows] = await conn.query('SELECT * FROM products WHERE product_id = ? FOR UPDATE', [id]);
    const p = rows[0];
    if (!p) throw notFound('Item not found.');
    if (p.seller_id !== req.user.user_id) throw p.college_id === req.user.college_id ? forbidden('You can only edit your own listings.') : notFound('Item not found.');
    const held = await reservedQuantity(conn, id);
    if (b.quantity < held) throw conflict('STOCK_RESERVED', `Keep at least ${held} units in stock for active reservations.`);
    const [imgs] = await conn.query('SELECT image_url FROM product_images WHERE product_id = ?', [id]);
    checkImages(b.images, imgs.map((i) => i.image_url));
    const cat = await categoryId(conn, b.category);
    const specs = { ...parseJson(p.specs, {}), Condition: b.condition, Category: b.category };
    await conn.query(
      `UPDATE products SET category_id = ?, title = ?, description = ?, price = ?, original_price = ?, stock = ?, condition_label = ?, pickup_spot = ?, specs = ? WHERE product_id = ?`,
      [cat, b.title, b.description || 'Listed on CampusMart.', b.price, b.originalPrice, b.quantity, b.condition, b.pickupSpot, JSON.stringify(specs), id]
    );
    await conn.query('DELETE FROM product_images WHERE product_id = ?', [id]);
    for (const [i, url] of b.images.entries()) await conn.query('INSERT INTO product_images (product_id, image_url, position) VALUES (?, ?, ?)', [id, url, i + 1]);
  });
  res.json({ listing: toListing(await loadOne(pool, id)) });
});

// Hide or show a listing (the "hide" in sell / edit / hide / delete).
productsRouter.patch('/:id/visibility', async (req, res) => {
  const id = idParam(req.params.id);
  const { isActive } = parse(visibilitySchema, req.body);
  const [r] = await pool.query('UPDATE products SET is_active = ? WHERE product_id = ? AND seller_id = ?', [isActive ? 1 : 0, id, req.user.user_id]);
  if (r.affectedRows === 0) {
    const [rows] = await pool.query('SELECT seller_id FROM products WHERE product_id = ?', [id]);
    if (rows[0] && rows[0].seller_id === req.user.user_id) return res.json({ listing: toListing(await loadOne(pool, id)) }); // already in that state
    throw notFound('Item not found.');
  }
  res.json({ listing: toListing(await loadOne(pool, id)) });
});

// Delete removes the listing. If someone already bought it, the purchase history must stay intact
// (foreign key), so the listing is hidden instead.
productsRouter.delete('/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const result = await withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT seller_id FROM products WHERE product_id = ? FOR UPDATE', [id]);
    if (!rows[0] || rows[0].seller_id !== req.user.user_id) throw notFound('Item not found.');
    const [[{ n }]] = await conn.query('SELECT EXISTS(SELECT 1 FROM purchases WHERE product_id = ?) OR EXISTS(SELECT 1 FROM reservations WHERE product_id = ?) AS n', [id, id]);
    if (n > 0) {
      await conn.query('UPDATE products SET is_active = 0 WHERE product_id = ?', [id]);
      return { deleted: false, hidden: true };
    }
    await conn.query('DELETE FROM products WHERE product_id = ?', [id]); // images cascade
    return { deleted: true, hidden: false };
  });
  log.info('product.removed', { productId: id, ...result });
  res.json(result);
});
