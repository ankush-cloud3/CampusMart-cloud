import { Router } from 'express';
import { z } from 'zod';
import { requireUser } from '../auth.js';
import { pool, withTransaction } from '../db.js';
import { forbidden, notFound } from '../errors.js';
import { acceptOffer, postOffer } from './reservations.js';
import { findOrCreateConversation } from '../conversations.js';
import { AVAILABLE_STOCK, availableImage } from '../serializers.js';
import { parse } from '../validation.js';

export const chatRouter = Router();
chatRouter.use(requireUser);
const id = z.coerce.number().int().positive().max(4294967295);
const messageSchema = z.object({ text: z.string().trim().min(1).max(2000) }).strict();
const readSchema = z.object({ through: id }).strict();

chatRouter.post('/conversations', async (req, res) => {
  const { productId } = parse(z.object({ productId: id }).strict(), req.body);
  const buyer = req.user;
  const conversationId = await withTransaction(async conn => {
    const [[product]] = await conn.query('SELECT * FROM products WHERE product_id=? AND college_id=? AND is_active=1 FOR UPDATE', [productId, buyer.college_id]);
    if (!product) throw notFound('Listing unavailable.');
    if (product.seller_id === buyer.user_id) throw forbidden('This is your own listing.');
    return findOrCreateConversation(conn, product, buyer.user_id);
  });
  res.json({ id: conversationId });
});

chatRouter.get('/conversations', async (req, res) => {
  const uid = req.user.user_id;
  const [rows] = await pool.query(`SELECT c.id,c.product_id AS productId,COALESCE(p.title,c.title) AS title, c.buyer_id AS buyerId,
    p.price AS price, IF(p.is_active=1, ${AVAILABLE_STOCK}, 0) AS available,
    (SELECT i.image_url FROM product_images i WHERE i.product_id=p.product_id ORDER BY i.position LIMIT 1) AS image,
    IF(c.buyer_id=?,seller.full_name,buyer.full_name) AS peer, (c.seller_id=?) AS isSeller, m.body AS preview, m.sent_at AS updated,
    (SELECT COUNT(*) FROM chat_messages u WHERE u.conversation_id=c.id AND u.sender_id<>? AND u.read_at IS NULL) AS unread
    FROM conversations c JOIN users seller ON seller.user_id=c.seller_id JOIN users buyer ON buyer.user_id=c.buyer_id
    LEFT JOIN products p ON p.product_id=c.product_id
    LEFT JOIN chat_messages m ON m.id=(SELECT MAX(last.id) FROM chat_messages last WHERE last.conversation_id=c.id)
    WHERE c.buyer_id=? OR (c.seller_id=? AND (m.id IS NOT NULL OR EXISTS (
      SELECT 1 FROM reservations b WHERE b.product_id=c.product_id AND b.buyer_id=c.buyer_id
    ))) ORDER BY m.id DESC,c.id DESC`, [uid,uid,uid,uid,uid]);
  res.json({ conversations: rows.map(row => ({ ...row, image: availableImage(row.image) })) });
});

chatRouter.use('/conversations/:id', async (req, res, next) => {
  const thread = parse(id, req.params.id);
  const [[row]] = await pool.query('SELECT * FROM conversations WHERE id=? AND (buyer_id=? OR seller_id=?)', [thread, req.user.user_id, req.user.user_id]);
  if (!row) throw notFound('Conversation unavailable.');
  req.conversation = row;
  next();
});

chatRouter.post('/conversations/:id/offers', postOffer);
chatRouter.post('/conversations/:id/offers/:offerId/accept', acceptOffer);

chatRouter.get('/conversations/:id/messages', async (req, res) => {
  const [messages] = await pool.query(`SELECT m.id,m.sender_id AS senderId,m.body AS text,m.sent_at AS sentAt,m.read_at AS readAt,
    o.unit_price AS offerPrice,o.quantity AS offerQuantity,
    CASE WHEN r.id IS NOT NULL THEN 'booked'
      WHEN o.expires_at<=NOW() THEN 'closed'
      WHEN a.offer_id IS NOT NULL THEN 'accepted'
      WHEN o.withdrawn THEN 'closed' ELSE 'open' END AS offerStatus
    FROM chat_messages m LEFT JOIN chat_offers o ON o.message_id=m.id
    LEFT JOIN reservations r ON r.offer_id=o.message_id
    LEFT JOIN accepted_chat_offers a ON a.offer_id=o.message_id WHERE m.conversation_id=? ORDER BY m.id`, [req.conversation.id]);
  res.json({ messages });
});

chatRouter.post('/conversations/:id/messages', async (req, res) => {
  const { text } = parse(messageSchema, req.body);
  const { id, buyer_id, seller_id } = req.conversation;
  await withTransaction(async conn => {
    await conn.query('SELECT id FROM conversations WHERE id=? FOR UPDATE', [id]);
    await conn.query('INSERT INTO chat_messages(conversation_id,sender_id,body) VALUES (?,?,?)', [id,req.user.user_id,text]);
  });
  req.app.locals.publishChat?.(buyer_id, seller_id);
  res.status(201).json({ ok: true });
});

chatRouter.post('/conversations/:id/read', async (req, res) => {
  const { through } = parse(readSchema, req.body);
  const [result] = await pool.query('UPDATE chat_messages SET read_at=NOW(3) WHERE conversation_id=? AND sender_id<>? AND id<=? AND read_at IS NULL', [req.conversation.id, req.user.user_id, through]);
  if (result.affectedRows) {
    const { buyer_id, seller_id } = req.conversation;
    req.app.locals.publishChat?.(buyer_id, seller_id);
  }
  res.json({ ok: true });
});
