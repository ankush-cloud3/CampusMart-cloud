import { Router } from 'express';
import { z } from 'zod';
import { requireUser } from '../auth.js';
import { pool, withTransaction } from '../db.js';
import { conflict, notFound } from '../errors.js';
import { parse } from '../validation.js';

export const sellerReviewsRouter = Router();
sellerReviewsRouter.use(requireUser);

sellerReviewsRouter.get('/:id/reviews', async (req,res) => {
  const sellerId = parse(z.coerce.number().int().positive().max(4294967295), req.params.id);
  const [rows] = await pool.query(`SELECT rv.reservation_id AS id, rv.rating, rv.comment, rv.updated_at AS updatedAt,
      SUBSTRING_INDEX(buyer.full_name,' ',1) AS reviewer
    FROM seller_reviews rv
    JOIN reservations r ON r.id=rv.reservation_id
    JOIN users buyer ON buyer.user_id=r.buyer_id
    JOIN users seller ON seller.user_id=r.seller_id
    WHERE r.seller_id=? AND seller.college_id=? ORDER BY rv.updated_at DESC, rv.reservation_id DESC LIMIT 20`,
  [sellerId,req.user.college_id]);
  res.json({ reviews:rows });
});

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).default('')
}).strict();

export async function saveSellerReview(req,res) {
  const id = parse(z.uuid(),req.params.id);
  const { rating,comment } = parse(reviewSchema,req.body);
  const sellerId = await withTransaction(async conn => {
    const [[booking]] = await conn.query(`SELECT r.seller_id,r.state,h.purchase_id FROM reservations r
      LEFT JOIN booking_handoffs h ON h.reservation_id=r.id
      WHERE r.id=? AND r.buyer_id=? FOR UPDATE`, [id,req.user.user_id]);
    if (!booking) throw notFound('Booking unavailable.');
    if (booking.state !== 'completed' || !booking.purchase_id) {
      throw conflict('REVIEW_NOT_READY','You can review the seller after payment is complete.');
    }
    await conn.query(`INSERT INTO seller_reviews(reservation_id,rating,comment) VALUES (?,?,?)
      ON DUPLICATE KEY UPDATE rating=VALUES(rating),comment=VALUES(comment)`, [id,rating,comment]);
    return booking.seller_id;
  });
  req.app.locals.publishChat?.(req.user.user_id,sellerId);
  res.json({ review:{ rating,comment } });
}
