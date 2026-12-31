import { Router } from 'express';
import { z } from 'zod';
import { requireUser } from '../auth.js';
import { pool, withTransaction } from '../db.js';
import { AVAILABLE_STOCK } from '../serializers.js';
import { conflict, notFound } from '../errors.js';
import { parse } from '../validation.js';

export const availabilityRouter = Router();
availabilityRouter.use(requireUser);
const productId = z.coerce.number().int().positive().max(4294967295);

availabilityRouter.get('/', async (req,res) => {
  const [alerts] = await pool.query(`SELECT p.product_id AS productId,p.title,a.status,a.notified_at AS notifiedAt
    FROM availability_alerts a JOIN products p ON p.product_id=a.product_id
    WHERE a.user_id=? AND p.college_id=? ORDER BY a.notified_at DESC,p.product_id DESC`, [req.user.user_id,req.user.college_id]);
  res.json({ alerts });
});

availabilityRouter.post('/:id/watch', async (req,res) => {
  const id = parse(productId, req.params.id);
  await withTransaction(async conn => {
    const [[product]] = await conn.query("SELECT product_id FROM products WHERE product_id=? AND college_id=? AND seller_id<>? AND is_active=1 AND stock>0 FOR UPDATE",
      [id,req.user.college_id,req.user.user_id]);
    if (!product) throw notFound('Listing unavailable.');
    const [[row]] = await conn.query(`SELECT ${AVAILABLE_STOCK} AS available FROM products p WHERE p.product_id=?`, [id]);
    if (Number(row.available) > 0) throw conflict('ALREADY_AVAILABLE', 'This item is available now. You can book it from the listing.');
    await conn.query(`INSERT INTO availability_alerts (product_id,user_id) VALUES (?,?)
      ON DUPLICATE KEY UPDATE status='watching',notified_at=NULL`, [id,req.user.user_id]);
  });
  req.app.locals.publishChat?.(req.user.user_id);
  res.status(201).json({ ok:true });
});

availabilityRouter.delete('/:id/watch', async (req,res) => {
  const id = parse(productId,req.params.id);
  await pool.query("DELETE FROM availability_alerts WHERE product_id=? AND user_id=? AND status='watching'", [id,req.user.user_id]);
  req.app.locals.publishChat?.(req.user.user_id);
  res.json({ ok:true });
});

availabilityRouter.post('/:id/read', async (req,res) => {
  const id = parse(productId,req.params.id);
  await pool.query("UPDATE availability_alerts SET status='read' WHERE product_id=? AND user_id=? AND status='unread'", [id,req.user.user_id]);
  req.app.locals.publishChat?.(req.user.user_id);
  res.json({ ok:true });
});

// The caller holds the product row lock so availability and alert creation use the same inventory state.
export async function recordAvailable(conn,id) {
  const [watchers] = await conn.query(`SELECT a.user_id FROM availability_alerts a JOIN products p ON p.product_id=a.product_id
    WHERE a.product_id=? AND a.status='watching' AND p.is_active=1 AND ${AVAILABLE_STOCK}>0 FOR UPDATE`, [id]);
  if (watchers.length) {
    await conn.query("UPDATE availability_alerts SET status='unread',notified_at=NOW() WHERE product_id=? AND status='watching'", [id]);
  }
  return watchers.map(row => row.user_id);
}

// Expiry and seller stock changes can reopen availability between booking requests.
export async function checkAvailability(publish) {
  const [products] = await pool.query(`SELECT DISTINCT a.product_id FROM availability_alerts a
    JOIN products p ON p.product_id=a.product_id WHERE a.status='watching' AND p.is_active=1 AND ${AVAILABLE_STOCK}>0`);
  for (const {product_id} of products) {
    const ids = await withTransaction(async conn => {
      await conn.query('SELECT product_id FROM products WHERE product_id=? FOR UPDATE', [product_id]);
      return recordAvailable(conn,product_id);
    });
    if (ids.length) publish(...ids);
  }
}
