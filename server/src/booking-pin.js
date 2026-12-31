import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from './config.js';

export function newPinNonce() {
  return randomBytes(32);
}

export function meetupPin(id, nonce) {
  const digest = createHmac('sha256', config.jwtSecret)
    .update('campusmart/meetup-pin/v1:')
    .update(id)
    .update(nonce)
    .digest();
  return String(digest.readUIntBE(0, 6) % 1000000).padStart(6, '0');
}

export function matchesMeetupPin(id, nonce, attempt) {
  return timingSafeEqual(Buffer.from(meetupPin(id, nonce)), Buffer.from(attempt));
}

export async function preparePin(conn, id) {
  await conn.query('INSERT IGNORE INTO booking_handoffs (reservation_id, pin_nonce) VALUES (?,?)', [id, newPinNonce()]);
}
