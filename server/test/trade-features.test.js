import { randomUUID } from 'node:crypto';
import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAvailability } from '../src/routes/availability.js';
import { newProduct, newUser, pool, resetData, start, stop, rvceSpot } from './helpers.js';

before(start);
after(stop);
beforeEach(resetData);

async function book(buyer, product) {
  const result = await buyer.post('/api/reservations', {
    requestId:randomUUID(), productId:product.id, quantity:1, expectedPrice:product.price
  });
  assert.equal(result.status,201);
  return result.body.reservation;
}

test('both participants can propose a meetup but only the other party can confirm it', async () => {
  const seller = await newUser(), buyer = await newUser(), other = await newUser();
  const product = await newProduct(seller,{quantity:1,price:850});
  const booking = await book(buyer,product);
  const address = '/api/reservations/' + booking.id;
  const time = new Date(Date.now() + 3600000).toISOString();
  const alternative = new Date(Date.now() + 7200000).toISOString();
  const pickupSpot = rvceSpot;
  assert.equal((await other.post(address + '/meetup',{scheduledAt:time,pickupSpot})).status,404);
  assert.equal((await other.get(address)).status,404);
  assert.equal((await buyer.post(address + '/meetup',{scheduledAt:time,pickupSpot:'Off campus'})).body.error.code,'MEETUP_LOCATION');
  assert.equal((await buyer.post(address + '/meetup',{scheduledAt:booking.expiresAt,pickupSpot})).body.error.code,'MEETUP_TIME');
  assert.equal((await buyer.post(address + '/meetup',{scheduledAt:time,pickupSpot})).status,201);
  const original = (await seller.get(address)).body.reservation.meetupProposal;
  assert.equal(original.scheduledAt,time);
  assert.equal((await buyer.post(address + '/meetup/accept',{proposalId:original.id})).status,403);
  assert.equal((await seller.post(address + '/meetup',{scheduledAt:alternative,pickupSpot})).status,201);
  assert.equal((await seller.post(address + '/meetup/accept',{proposalId:original.id})).body.error.code,'MEETUP_REPLACED');
  const revised = (await buyer.get(address)).body.reservation.meetupProposal;
  assert.equal((await buyer.post(address + '/meetup/accept',{proposalId:revised.id})).status,200);
  for (const participant of [buyer,seller]) {
    const result = (await participant.get('/api/reservations')).body.reservations[0];
    assert.equal(result.meetup.scheduledAt,alternative);
    assert.equal(result.meetupProposal,null);
    assert.equal(result.pickupSpot,pickupSpot);
    assert.equal(result.total,850);
    assert.ok(result.conversationId);
  }
  const { pin } = (await buyer.post(address + '/pin')).body;
  assert.equal((await seller.post(address + '/verify-pin',{pin})).status,200);
  assert.equal((await buyer.post(address + '/meetup',{scheduledAt:time,pickupSpot})).body.error.code,'PIN_ALREADY_VERIFIED');
});

test('availability alerts are delivered once on cancellation and release after expiry', async () => {
  const seller = await newUser(), buyer = await newUser(), watcher = await newUser(), other = await newUser();
  const product = await newProduct(seller,{quantity:1});
  const notice = '/api/availability/' + product.id;
  assert.equal((await watcher.post(notice + '/watch')).body.error.code,'ALREADY_AVAILABLE');
  const booking = await book(buyer,product);
  assert.equal((await seller.post(notice + '/watch')).status,404);
  assert.equal((await watcher.post(notice + '/watch')).status,201);
  assert.equal((await watcher.get('/api/availability')).body.alerts[0].status,'watching');
  assert.equal((await buyer.post('/api/reservations/' + booking.id + '/cancel')).status,200);
  assert.equal((await watcher.get('/api/availability')).body.alerts[0].status,'unread');
  await other.post(notice + '/read');
  assert.equal((await watcher.get('/api/availability')).body.alerts[0].status,'unread');
  await watcher.post(notice + '/read');
  assert.equal((await watcher.get('/api/availability')).body.alerts[0].status,'read');
  const next = await book(buyer,product);
  await watcher.post(notice + '/watch');
  await other.post(notice + '/watch');
  await other.del(notice + '/watch');
  await pool.query('UPDATE reservations SET expires_at=NOW()-INTERVAL 1 SECOND WHERE id=?',[next.id]);
  const notified = [];
  await checkAvailability((...ids) => notified.push(...ids));
  await checkAvailability((...ids) => notified.push(...ids));
  assert.deepEqual(notified,[Number(watcher.user.id)]);
  assert.equal((await watcher.get('/api/availability')).body.alerts[0].status,'unread');
  assert.deepEqual((await other.get('/api/availability')).body.alerts,[]);
});
