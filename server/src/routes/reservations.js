import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireUser } from '../auth.js';
import { pool, withTransaction } from '../db.js';
import { AppError, conflict, forbidden, notFound } from '../errors.js';
import { findOrCreateConversation } from '../conversations.js';
import { matchesMeetupPin, meetupPin, newPinNonce, preparePin } from '../booking-pin.js';
import { acceptMeetup, proposeMeetup } from './meetups.js';
import { recordAvailable } from './availability.js';
import { saveSellerReview } from './reviews.js';
import { parse } from '../validation.js';
import { availableImage } from '../serializers.js';

export const reservationsRouter = Router();
reservationsRouter.use(requireUser);

const productId = z.coerce.number().int().positive().max(4294967295);
const quantity = z.number().int().min(1).max(99);
const directSchema = z.object({
  requestId: z.uuid(), productId, quantity, expectedPrice: z.number().positive().max(500000), offerId: productId.optional()
}).strict();
const offerSchema = z.object({ quantity, unitPrice: z.number().int().min(1).max(500000) }).strict();

const active = "state='reserved' AND expires_at>NOW()";
const selectReservation = `SELECT r.*, buyer.full_name AS buyer_name, seller.full_name AS seller_name, pu.txn_id, v.verified_at, review.rating AS review_rating, review.comment AS review_comment,
  UNIX_TIMESTAMP(r.expires_at)*1000 AS deadline, c.id AS conversation_id,
  (SELECT i.image_url FROM product_images i WHERE i.product_id=r.product_id ORDER BY i.position LIMIT 1) AS image,
  pending.id AS proposal_id, pending.proposed_by AS proposal_by, pending.occurs_at_ms AS proposal_at, pending.pickup_spot AS proposal_spot,
  agreed.id AS meetup_id, agreed.proposed_by AS meetup_by, agreed.occurs_at_ms AS meetup_at, agreed.pickup_spot AS meetup_spot,
  CASE WHEN r.state='reserved' AND r.expires_at<=NOW() THEN 'expired' ELSE r.state END AS current_state
  FROM reservations r JOIN users buyer ON buyer.user_id=r.buyer_id
  JOIN users seller ON seller.user_id=r.seller_id
  LEFT JOIN conversations c ON c.product_id=r.product_id AND c.buyer_id=r.buyer_id
  LEFT JOIN booking_meetups pending ON pending.reservation_id=r.id AND pending.status='pending'
  LEFT JOIN booking_meetups agreed ON agreed.reservation_id=r.id AND agreed.status='confirmed'
  LEFT JOIN booking_handoffs h ON h.reservation_id=r.id
  LEFT JOIN purchases pu ON pu.purchase_id=h.purchase_id
  LEFT JOIN booking_verifications v ON v.reservation_id=r.id
  LEFT JOIN seller_reviews review ON review.reservation_id=r.id`;

function present(r) {
  return {
    id: r.id, productId: r.product_id, title: r.title, quantity: r.quantity,
    unitPrice: r.unit_price, total: Number((r.unit_price * r.quantity).toFixed(2)),
    buyerId: r.buyer_id, sellerId: r.seller_id, pickupSpot: r.pickup_spot,
    expiresAt: new Date(Number(r.deadline)).toISOString(), status: r.current_state,
    buyerName: r.buyer_name, sellerName: r.seller_name, receiptId: r.txn_id, pinVerified: Boolean(r.verified_at),
    conversationId: r.conversation_id, image: availableImage(r.image),
    review: r.review_rating == null ? null : { rating:r.review_rating, comment:r.review_comment },
    meetupProposal: r.proposal_id ? { id:r.proposal_id, proposedBy:r.proposal_by, scheduledAt:new Date(Number(r.proposal_at)).toISOString(), pickupSpot:r.proposal_spot } : null,
    meetup: r.meetup_id ? { id:r.meetup_id, proposedBy:r.meetup_by, scheduledAt:new Date(Number(r.meetup_at)).toISOString(), pickupSpot:r.meetup_spot } : null
  };
}

export async function reservedQuantity(conn, id) {
  const [[row]] = await conn.query(`SELECT COALESCE(SUM(quantity),0) AS held FROM reservations WHERE product_id=? AND ${active}`, [id]);
  return Number(row.held);
}

async function lockProduct(conn, id, user) {
  const [[product]] = await conn.query('SELECT * FROM products WHERE product_id=? AND college_id=? FOR UPDATE', [id, user.college_id]);
  if (!product || !product.is_active) throw notFound('This listing is unavailable.');
  return product;
}

async function reserve(conn, { requestId, product, buyer, quantity, unitPrice, offerId = null }) {
  if (product.seller_id === buyer.user_id) throw forbidden('You cannot reserve your own listing.');
  const [[current]] = await conn.query(`SELECT id FROM reservations WHERE product_id=? AND buyer_id=? AND ${active}`, [product.product_id, buyer.user_id]);
  if (current) throw conflict('ALREADY_RESERVED', 'You already booked this item.');
  const left = product.stock - await reservedQuantity(conn, product.product_id);
  if (left < quantity) throw conflict('INSUFFICIENT_STOCK', `Only ${Math.max(0, left)} available to book.`);
  const watcherIds = await recordAvailable(conn,product.product_id);
  await conn.query(`INSERT INTO reservations(id,product_id,title,buyer_id,seller_id,quantity,unit_price,pickup_spot,offer_id,expires_at)
    VALUES (?,?,?,?,?,?,?,?,?,NOW()+INTERVAL 2 DAY)`,
  [requestId, product.product_id, product.title, buyer.user_id, product.seller_id, quantity, unitPrice, product.pickup_spot, offerId]);
  await preparePin(conn, requestId);
  await findOrCreateConversation(conn, product, buyer.user_id);
  const [[row]] = await conn.query(selectReservation + ' WHERE r.id=?', [requestId]);
  return { row, watcherIds };
}

async function acceptedPrice(conn, product, buyer) {
  const [[offer]] = await conn.query(`SELECT o.message_id AS id,o.unit_price AS unitPrice,o.quantity
    FROM conversations c JOIN accepted_chat_offers a ON a.conversation_id=c.id
    JOIN chat_offers o ON o.message_id=a.offer_id
    LEFT JOIN reservations r ON r.offer_id=o.message_id
    WHERE c.product_id=? AND c.buyer_id=? AND o.expires_at>NOW() AND r.id IS NULL`, [product,buyer]);
  return offer ?? null;
}

reservationsRouter.post('/', async (req, res) => {
  const body = parse(directSchema, req.body);
  const result = await withTransaction(async conn => {
    const product = await lockProduct(conn, body.productId, req.user);
    const [[prior]] = await conn.query(selectReservation + ' WHERE r.id=?', [body.requestId]);
    if (prior) {
      if (prior.buyer_id !== req.user.user_id || prior.product_id !== body.productId || prior.quantity !== body.quantity || prior.unit_price !== body.expectedPrice || prior.offer_id !== (body.offerId ?? null)) {
        throw conflict('REQUEST_ALREADY_USED', 'Start a new booking to continue.');
      }
      return { row:prior, watcherIds:[] };
    }
    const accepted = await acceptedPrice(conn, body.productId, req.user.user_id);
    if ((accepted?.id ?? null) !== (body.offerId ?? null) ||
        (accepted?.quantity ?? body.quantity) !== body.quantity ||
        (accepted?.unitPrice ?? product.price) !== body.expectedPrice) {
      throw conflict('PRICE_CHANGED', 'The booking price changed. Review the updated price and try again.');
    }
    return reserve(conn, {
      requestId: body.requestId, product, buyer: req.user, quantity: body.quantity,
      unitPrice: accepted?.unitPrice ?? product.price, offerId: accepted?.id ?? null
    });
  });
  req.app.locals.publishChat?.(result.row.buyer_id,result.row.seller_id,...result.watcherIds);
  res.status(201).json({ reservation: present(result.row) });
});

export async function postOffer(req, res) {
  const { unitPrice, quantity } = parse(offerSchema, req.body);
  const thread = req.conversation;
  await withTransaction(async conn => {
    const product = await lockProduct(conn, thread.product_id, req.user);
    if (product.stock - await reservedQuantity(conn, product.product_id) < quantity) {
      throw conflict('INSUFFICIENT_STOCK', 'There are not enough units available for this offer.');
    }
    await conn.query('UPDATE chat_offers SET withdrawn=1 WHERE conversation_id=? AND withdrawn=0', [thread.id]);
    const description = thread.buyer_id === req.user.user_id ? 'Counteroffer proposed' : 'Price offer';
    const [message] = await conn.query('INSERT INTO chat_messages(conversation_id,sender_id,body) VALUES (?,?,?)', [thread.id, req.user.user_id, `${description}: ₹${unitPrice * quantity} for ${quantity} × ${product.title}`]);
    await conn.query(`INSERT INTO chat_offers(message_id,conversation_id,quantity,unit_price,expires_at)
      VALUES (?,?,?,?,NOW()+INTERVAL 1 DAY)`, [message.insertId, thread.id, quantity, unitPrice]);
  });
  req.app.locals.publishChat?.(thread.buyer_id, thread.seller_id);
  res.status(201).json({ ok: true });
}

export async function acceptOffer(req, res) {
  const offerId = parse(productId, req.params.offerId);
  const thread = req.conversation;
  await withTransaction(async conn => {
    await lockProduct(conn, thread.product_id, req.user);
    const [[offer]] = await conn.query('SELECT o.*,m.sender_id,o.expires_at>NOW() AS valid FROM chat_offers o JOIN chat_messages m ON m.id=o.message_id WHERE o.message_id=? AND o.conversation_id=? FOR UPDATE', [offerId, thread.id]);
    if (!offer) throw notFound('Offer unavailable.');
    if (offer.sender_id === req.user.user_id) throw forbidden('Only the other student can accept your offer.');
    const [[accepted]] = await conn.query('SELECT offer_id FROM accepted_chat_offers WHERE conversation_id=?', [thread.id]);
    if (accepted?.offer_id === offerId) return;
    if (!offer.valid || offer.withdrawn) throw conflict('OFFER_UNAVAILABLE', 'This offer has expired or been replaced.');
    const [[used]] = await conn.query(`SELECT id FROM reservations WHERE offer_id=? OR (product_id=? AND buyer_id=? AND ${active})`, [offerId,thread.product_id,thread.buyer_id]);
    if (used) throw conflict('ALREADY_RESERVED', 'This offer or item has already been booked.');
    await conn.query(`INSERT INTO accepted_chat_offers (conversation_id,offer_id) VALUES (?,?)
      ON DUPLICATE KEY UPDATE offer_id=VALUES(offer_id)`, [thread.id,offerId]);
  });
  req.app.locals.publishChat?.(thread.buyer_id, thread.seller_id);
  res.json({ accepted: true });
}

reservationsRouter.get('/', async (req, res) => {
  const filters = parse(z.object({ productId: productId.optional(), buyerId: productId.optional() }).strict(), req.query);
  const uid = req.user.user_id;
  const where = ['(r.buyer_id=? OR r.seller_id=?)'];
  const params = [uid, uid];
  if (filters.productId) { where.push('r.product_id=?'); params.push(filters.productId); }
  if (filters.buyerId) { where.push('r.buyer_id=?'); params.push(filters.buyerId); }
  const [rows] = await pool.query(selectReservation + ' WHERE ' + where.join(' AND ') + ' ORDER BY r.created_at DESC,r.id DESC', params);
  const quote = filters.productId ? await acceptedPrice(pool, filters.productId, uid) : null;
  res.json({ reservations: rows.map(present), quote });
});

reservationsRouter.get('/:id', async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const uid = req.user.user_id;
  const [[row]] = await pool.query(selectReservation + ' WHERE r.id=? AND (r.buyer_id=? OR r.seller_id=?)', [id,uid,uid]);
  if (!row) throw notFound('Booking unavailable.');
  res.json({ reservation: present(row) });
});

reservationsRouter.put('/:id/review', saveSellerReview);
reservationsRouter.post('/:id/meetup', proposeMeetup);
reservationsRouter.post('/:id/meetup/accept', acceptMeetup);

reservationsRouter.post('/:id/cancel', async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const uid = req.user.user_id;
  const [[reservation]] = await pool.query('SELECT product_id,buyer_id,seller_id FROM reservations WHERE id=? AND (buyer_id=? OR seller_id=?)', [id, uid, uid]);
  if (!reservation) throw notFound('Reservation unavailable.');
  const watcherIds = await withTransaction(async conn => {
    await conn.query('SELECT product_id FROM products WHERE product_id=? FOR UPDATE', [reservation.product_id]);
    await conn.query('SELECT id FROM reservations WHERE id=? FOR UPDATE', [id]);
    const [[verification]] = await conn.query('SELECT reservation_id FROM booking_verifications WHERE reservation_id=?', [id]);
    if (verification) throw conflict('PIN_ALREADY_VERIFIED', 'This booking has reached the payment step.');
    await conn.query(`UPDATE reservations SET state='cancelled' WHERE id=? AND ${active}`, [id]);
    return recordAvailable(conn,reservation.product_id);
  });
  req.app.locals.publishChat?.(reservation.buyer_id, reservation.seller_id, ...watcherIds);
  res.json({ ok: true });
});

// Only the buyer can reveal or email the PIN. Existing bookings get a PIN on first use.
reservationsRouter.post('/:id/pin', async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const { email, rotate } = parse(z.object({ email: z.boolean().optional(), rotate: z.boolean().optional() }).strict(), req.body);
  const pin = await withTransaction(async conn => {
    const [[booking]] = await conn.query(`SELECT id FROM reservations WHERE id=? AND buyer_id=? AND ${active} FOR UPDATE`, [id, req.user.user_id]);
    if (!booking) throw notFound('No active booking found for this buyer.');
    const [[verified]] = await conn.query('SELECT reservation_id FROM booking_verifications WHERE reservation_id=?', [id]);
    if (verified) throw conflict('PIN_ALREADY_VERIFIED', 'The seller already verified your PIN.');
    await preparePin(conn, id);
    const [[handoff]] = await conn.query(`SELECT pin_nonce,attempts_left,
      last_emailed_at>NOW()-INTERVAL 1 MINUTE AS email_cooldown,
      rotated_at>NOW()-INTERVAL 5 MINUTE AS rotate_cooldown
      FROM booking_handoffs WHERE reservation_id=? FOR UPDATE`, [id]);
    let nonce = handoff.pin_nonce;
    if (rotate) {
      if (handoff.attempts_left > 0) throw conflict('PIN_STILL_ACTIVE', 'Your current PIN can still be used.');
      if (handoff.rotate_cooldown) throw new AppError(429, 'PIN_COOLDOWN', 'Wait five minutes before replacing the PIN again.');
      nonce = newPinNonce();
      await conn.query('UPDATE booking_handoffs SET pin_nonce=?,attempts_left=5,rotated_at=NOW() WHERE reservation_id=?', [nonce,id]);
    } else if (handoff.attempts_left === 0) {
      throw new AppError(423, 'PIN_LOCKED', 'Too many attempts. Generate a new PIN.');
    }
    if (email) {
      if (handoff.email_cooldown) throw new AppError(429, 'EMAIL_COOLDOWN', 'Wait one minute before emailing the PIN again.');
      await conn.query('UPDATE booking_handoffs SET last_emailed_at=NOW() WHERE reservation_id=?', [id]);
    }
    return meetupPin(id, nonce);
  });
  if (email) await req.app.locals.deliverCode(req.user.email, pin, 'meetup PIN', 'Share this PIN with the seller only when you have checked the item in person. It is valid while your booking is active.');
  if (rotate) {
    const [[booking]] = await pool.query('SELECT seller_id FROM reservations WHERE id=?', [id]);
    req.app.locals.publishChat?.(req.user.user_id, booking.seller_id);
  }
  res.set('Cache-Control', 'no-store').json({ pin });
});

reservationsRouter.post('/:id/verify-pin', async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const { pin } = parse(z.object({ pin: z.string().regex(/^\d{6}$/, 'Enter the six-digit meetup PIN.') }).strict(), req.body);
  const bookingResult = await withTransaction(async conn => {
    const [[booking]] = await conn.query('SELECT *,expires_at>NOW() AS valid FROM reservations WHERE id=? AND seller_id=? FOR UPDATE', [id,req.user.user_id]);
    if (!booking) throw notFound('Booking unavailable.');
    if (booking.state !== 'reserved' || !booking.valid) throw conflict('BOOKING_INACTIVE', 'This booking has expired or been cancelled.');
    const [[verified]] = await conn.query('SELECT reservation_id FROM booking_verifications WHERE reservation_id=?', [id]);
    if (verified) return { buyerId: booking.buyer_id };
    const [[handoff]] = await conn.query('SELECT pin_nonce,attempts_left FROM booking_handoffs WHERE reservation_id=? FOR UPDATE', [id]);
    if (!handoff) throw conflict('PIN_REQUIRED', 'Ask the buyer to open their meetup PIN first.');
    if (!handoff.attempts_left) throw new AppError(423, 'PIN_LOCKED', 'Ask the buyer to generate a new meetup PIN.');
    if (!matchesMeetupPin(id, handoff.pin_nonce, pin)) {
      await conn.query('UPDATE booking_handoffs SET attempts_left=attempts_left-1 WHERE reservation_id=?', [id]);
      return { attempts: handoff.attempts_left - 1 };
    }
    await conn.query('INSERT INTO booking_verifications (reservation_id) VALUES (?)', [id]);
    await conn.query('UPDATE booking_handoffs SET pin_nonce=NULL,attempts_left=0 WHERE reservation_id=?', [id]);
    return { buyerId: booking.buyer_id };
  });
  if (!bookingResult.buyerId) {
    if (!bookingResult.attempts) throw new AppError(423, 'PIN_LOCKED', 'Too many attempts. Ask the buyer for a new PIN.');
    throw new AppError(400, 'INVALID_PIN', 'Incorrect PIN. Attempts left: ' + bookingResult.attempts + '.');
  }
  req.app.locals.publishChat?.(req.user.user_id, bookingResult.buyerId);
  res.json({ verified: true });
});

reservationsRouter.post('/:id/pay', async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const { method } = parse(z.object({ method: z.enum(['upi','card']) }).strict(), req.body);
  const [[buyerBooking]] = await pool.query('SELECT product_id FROM reservations WHERE id=? AND buyer_id=?', [id,req.user.user_id]);
  if (!buyerBooking) throw notFound('Booking unavailable.');

  const result = await withTransaction(async conn => {
    // Inventory edits, cancellation and payment take the product lock first.
    const [[product]] = await conn.query('SELECT stock FROM products WHERE product_id=? FOR UPDATE', [buyerBooking.product_id]);
    const [[booking]] = await conn.query('SELECT *,expires_at>NOW() AS valid FROM reservations WHERE id=? FOR UPDATE', [id]);
    if (booking.state === 'completed') {
      const [[receipt]] = await conn.query('SELECT p.txn_id FROM booking_handoffs h JOIN purchases p ON p.purchase_id=h.purchase_id WHERE h.reservation_id=?', [id]);
      return { receiptId: receipt.txn_id, sellerId: booking.seller_id };
    }
    if (booking.state !== 'reserved' || !booking.valid) throw conflict('BOOKING_INACTIVE', 'This booking has expired or been cancelled.');
    const [[verified]] = await conn.query('SELECT reservation_id FROM booking_verifications WHERE reservation_id=?', [id]);
    if (!verified) throw conflict('PIN_REQUIRED', 'The seller must verify your meetup PIN before you can pay.');
    if (!product || product.stock < booking.quantity) throw conflict('INSUFFICIENT_STOCK', 'The booked quantity is unavailable.');

    // The simulator records one purchase at the booked price without calling a gateway.
    const receiptId = 'TXN' + randomBytes(6).toString('hex').toUpperCase();
    const [payment] = await conn.query(`INSERT INTO purchases
      (request_id,txn_id,buyer_id,product_id,quantity,unit_price,payment_method,collected)
      VALUES (?,?,?,?,?,?,?,1)`, ['meetup:' + id,receiptId,booking.buyer_id,booking.product_id,booking.quantity,booking.unit_price,method]);
    await conn.query('UPDATE products SET stock=stock-? WHERE product_id=?', [booking.quantity,booking.product_id]);
    await conn.query("UPDATE reservations SET state='completed' WHERE id=?", [id]);
    await conn.query('UPDATE booking_handoffs SET purchase_id=? WHERE reservation_id=?', [payment.insertId,id]);
    return { receiptId, sellerId: booking.seller_id };
  });
  req.app.locals.publishChat?.(req.user.user_id, result.sellerId);
  res.json({ receiptId: result.receiptId });
});
