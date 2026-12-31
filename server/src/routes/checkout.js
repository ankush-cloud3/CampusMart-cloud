import { Router } from 'express';
import { pool } from '../db.js';
import { requireUser } from '../auth.js';
import { AppError, notFound } from '../errors.js';
import { availableImage } from '../serializers.js';

export const checkoutRouter = Router();
checkoutRouter.use(requireUser);

const TXN_SQL = `
  SELECT pu.*, COALESCE(b.title,p.title) AS title, COALESCE(b.pickup_spot,p.pickup_spot) AS pickup_spot, b.seller_id AS booked_seller_id, c.name AS category_name, u.full_name AS seller_name,
         (SELECT image_url FROM product_images i WHERE i.product_id = p.product_id ORDER BY i.position LIMIT 1) AS image
  FROM purchases pu
  JOIN products p ON p.product_id = pu.product_id
  JOIN categories c ON c.category_id = p.category_id
  JOIN users u ON u.user_id = p.seller_id
  LEFT JOIN booking_handoffs h ON h.purchase_id=pu.purchase_id
  LEFT JOIN reservations b ON b.id=h.reservation_id`;

// Groups purchase rows into payments. Fee, tax and discount sit on a payment's first row, so sums give the totals.
function groupTransactions(rows) {
  const map = new Map();
  for (const r of rows) {
    let t = map.get(r.txn_id);
    if (!t) {
      t = { txnId: r.txn_id, placedAt: new Date(r.purchased_at).toISOString(), method: r.payment_method, simulatedMeetup: r.booked_seller_id != null, pricing: { subtotal: 0, serviceFee: 0, tax: 0, discount: 0, total: 0, coupon: null }, items: [] };
      map.set(r.txn_id, t);
    }
    t.pricing.subtotal += r.total_amount;
    t.pricing.serviceFee += r.service_fee;
    t.pricing.tax += r.tax_amount;
    t.pricing.discount += r.discount_amount;
    if (r.coupon_code) t.pricing.coupon = r.coupon_code;
    t.items.push({
      purchaseId: String(r.purchase_id),
      listingId: String(r.product_id),
      title: r.title,
      image: availableImage(r.image) ?? '',
      category: r.category_name,
      price: r.unit_price,
      quantity: r.quantity,
      pickupSpot: r.pickup_spot,
      sellerName: r.seller_name,
      collected: !!r.collected
    });
  }
  for (const t of map.values()) t.pricing.total = t.pricing.subtotal + t.pricing.serviceFee + t.pricing.tax - t.pricing.discount;
  return [...map.values()];
}

async function loadTransactions(conn, userId, txnId) {
  const filter = txnId ? '(pu.buyer_id=? OR b.seller_id=?) AND pu.txn_id=?' : 'pu.buyer_id=?';
  const params = txnId ? [userId,userId,txnId] : [userId];
  const [rows] = await conn.query(`${TXN_SQL} WHERE ${filter} ORDER BY pu.purchased_at DESC, pu.purchase_id ASC`, params);
  return groupTransactions(rows);
}

checkoutRouter.post('/', (_req, _res) => {
  throw new AppError(409, 'RESERVATION_REQUIRED', 'Book the listing and complete meetup verification before payment.');
});

export const ordersRouter = Router();
ordersRouter.use(requireUser);

ordersRouter.get('/', async (req, res) => {
  res.json({ transactions: await loadTransactions(pool, req.user.user_id) });
});

ordersRouter.get('/:txnId', async (req, res) => {
  if (!/^TXN[0-9A-F]{12}$/.test(req.params.txnId)) throw notFound('Receipt not found.');
  const [t] = await loadTransactions(pool, req.user.user_id, req.params.txnId);
  if (!t) throw notFound('Receipt not found.');
  res.json({ transaction: t });
});

// The buyer confirms they picked the item up.
ordersRouter.patch('/items/:purchaseId/collected', async (req, res) => {
  const id = Number(req.params.purchaseId);
  if (!Number.isInteger(id) || id <= 0) throw notFound('Order not found.');
  const [r] = await pool.query('UPDATE purchases SET collected = 1 WHERE purchase_id = ? AND buyer_id = ?', [id, req.user.user_id]);
  if (r.affectedRows === 0) {
    const [rows] = await pool.query('SELECT 1 FROM purchases WHERE purchase_id = ? AND buyer_id = ?', [id, req.user.user_id]);
    if (rows.length === 0) throw notFound('Order not found.');
  }
  res.json({ ok: true });
});
