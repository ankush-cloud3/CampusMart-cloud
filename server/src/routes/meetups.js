import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { withTransaction } from '../db.js';
import { AppError, conflict, forbidden, notFound } from '../errors.js';
import { collegeById } from '../colleges.js';
import { parse } from '../validation.js';

const proposalSchema = z.object({ scheduledAt: z.iso.datetime(), pickupSpot: z.string().min(1).max(120) }).strict();

async function activeBooking(conn, id, userId) {
  const [[row]] = await conn.query(`SELECT *, UNIX_TIMESTAMP(expires_at)*1000 AS deadline FROM reservations
    WHERE id=? AND (buyer_id=? OR seller_id=?) FOR UPDATE`, [id,userId,userId]);
  if (!row) throw notFound('Booking unavailable.');
  if (row.state !== 'reserved' || Number(row.deadline) <= Date.now()) {
    throw conflict('BOOKING_INACTIVE', 'This booking has expired or ended.');
  }
  const [[verified]] = await conn.query('SELECT reservation_id FROM booking_verifications WHERE reservation_id=?', [id]);
  if (verified) throw conflict('PIN_ALREADY_VERIFIED', 'The meetup has already been verified.');
  return row;
}

function checkTime(time, deadline) {
  if (!Number.isFinite(time) || time <= Date.now() || time >= Number(deadline)) {
    throw new AppError(400, 'MEETUP_TIME', 'Choose a future time before this booking expires.');
  }
}

export async function proposeMeetup(req, res) {
  const id = parse(z.uuid(), req.params.id);
  const { scheduledAt, pickupSpot } = parse(proposalSchema, req.body);
  const at = Date.parse(scheduledAt);
  if (!collegeById(req.user.college_id)?.campusSpots.includes(pickupSpot)) {
    throw new AppError(400, 'MEETUP_LOCATION', 'Choose a pickup spot from your campus.');
  }
  const booking = await withTransaction(async conn => {
    const row = await activeBooking(conn,id,req.user.user_id);
    checkTime(at,row.deadline);
    await conn.query("UPDATE booking_meetups SET status='replaced' WHERE reservation_id=? AND status='pending'", [id]);
    await conn.query('INSERT INTO booking_meetups(id,reservation_id,proposed_by,occurs_at_ms,pickup_spot) VALUES (?,?,?,?,?)',
      [randomUUID(),id,req.user.user_id,at,pickupSpot]);
    return row;
  });
  req.app.locals.publishChat?.(booking.buyer_id,booking.seller_id);
  res.status(201).json({ ok: true });
}

export async function acceptMeetup(req, res) {
  const id = parse(z.uuid(), req.params.id);
  const { proposalId } = parse(z.object({ proposalId: z.uuid() }).strict(), req.body);
  const booking = await withTransaction(async conn => {
    const row = await activeBooking(conn,id,req.user.user_id);
    const [[proposal]] = await conn.query("SELECT * FROM booking_meetups WHERE id=? AND reservation_id=? AND status IN ('pending','confirmed') FOR UPDATE", [proposalId,id]);
    if (!proposal) throw conflict('MEETUP_REPLACED', 'The meetup proposal changed. Review the latest time and place.');
    if (proposal.proposed_by === req.user.user_id) throw forbidden('The other student must accept your proposal.');
    if (proposal.status === 'confirmed') return row;
    checkTime(Number(proposal.occurs_at_ms),row.deadline);
    await conn.query("UPDATE booking_meetups SET status='replaced' WHERE reservation_id=? AND status='confirmed'", [id]);
    await conn.query("UPDATE booking_meetups SET status='confirmed' WHERE id=?", [proposalId]);
    await conn.query('UPDATE reservations SET pickup_spot=? WHERE id=?', [proposal.pickup_spot,id]);
    return row;
  });
  req.app.locals.publishChat?.(booking.buyer_id,booking.seller_id);
  res.json({ ok: true });
}
