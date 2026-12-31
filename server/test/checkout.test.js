import { randomUUID } from 'node:crypto';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { start, stop, resetData, newUser, newProduct, pool, purchaseCount, mailbox } from './helpers.js';

before(start);
after(stop);
beforeEach(resetData);

const reservations = '/api/reservations';
const chats = '/api/chat/conversations';
function direct(product, quantity = 1) {
  return { productId: product.id, quantity, requestId: randomUUID(), expectedPrice: product.price };
}

test('direct reservations lock the displayed price and release inventory on cancellation or expiry', async () => {
  const seller = await newUser(), buyer = await newUser(), other = await newUser();
  const product = await newProduct(seller, { price: 850, quantity: 1 });
  const wrongPrice = await buyer.post(reservations, { ...direct(product), expectedPrice: 740 });
  assert.equal(wrongPrice.body.error.code, 'PRICE_CHANGED');
  const [a,b] = await Promise.all([buyer,other].map(client => client.post(reservations,direct(product))));
  assert.deepEqual([a.status,b.status].sort(), [201,409]);
  const [winner, loser, held] = a.status === 201 ? [buyer,other,a.body.reservation] : [other,buyer,b.body.reservation];
  assert.equal(held.total, 850);
  assert.equal((await loser.post(reservations + '/' + held.id + '/cancel')).status, 404);
  assert.equal((await loser.get('/api/products/' + product.id)).body.listing.status, 'Reserved');
  assert.equal((await seller.put('/api/products/' + product.id, {
    title: product.title, category: product.category, condition: product.condition, description: product.description,
    quantity: 0, price: 850, originalPrice: 900, pickupSpot: product.campusPickupSpot, images: []
  })).body.error.code, 'STOCK_RESERVED');
  assert.equal((await winner.post(reservations + '/' + held.id + '/cancel')).status, 200);
  const next = await loser.post(reservations, direct(product));
  assert.equal(next.status, 201);
  await pool.query('UPDATE reservations SET expires_at=NOW()-INTERVAL 1 SECOND WHERE id=?', [next.body.reservation.id]);
  assert.equal((await loser.get(reservations)).body.reservations[0].status, 'expired');
  assert.equal((await winner.post(reservations,direct(product))).status, 201);
  assert.equal(await purchaseCount(), 0);
});

test('only the intended buyer can reserve the negotiated price, which survives listing price changes', async () => {
  const seller = await newUser(), buyer = await newUser(), other = await newUser();
  const product = await newProduct(seller, { price: 850, quantity: 2 });
  const thread = chats + '/' + (await buyer.post(chats, { productId:product.id })).body.id;
  assert.equal((await other.post(thread + '/offers', {unitPrice:740,quantity:1})).status, 404);
  await seller.post(thread + '/offers', { unitPrice: 775, quantity: 1 });
  assert.equal((await seller.post(thread + '/offers', { unitPrice:740,quantity:1 })).status, 201);
  const { messages } = (await buyer.get(thread + '/messages')).body;
  const accept = id => thread + '/offers/' + id + '/accept';
  assert.equal((await buyer.post(accept(messages[0].id))).body.error.code, 'OFFER_UNAVAILABLE');
  assert.equal((await seller.post(accept(messages[1].id))).status, 403);
  assert.equal((await other.post(accept(messages[1].id))).status, 404);
  assert.equal((await buyer.post(accept(messages[1].id))).status, 200);
  assert.equal((await buyer.get(reservations)).body.reservations.length, 0);
  assert.equal((await buyer.get('/api/products/' + product.id)).body.listing.quantity, 2);
  assert.equal((await buyer.post(reservations, direct(product))).body.error.code, 'PRICE_CHANGED');
  const offer = { ...direct(product), expectedPrice: 740, offerId: messages[1].id };
  const [a,b] = await Promise.all([buyer.post(reservations, offer), buyer.post(reservations, offer)]);
  assert.equal(a.status, 201);
  assert.equal(a.body.reservation.id, b.body.reservation.id);
  assert.equal(a.body.reservation.total, 740);
  assert.equal((await buyer.get('/api/products/' + product.id)).body.listing.price, 850);
  assert.equal((await buyer.get('/api/products/' + product.id)).body.listing.quantity, 1);
  await pool.query('UPDATE products SET price=870 WHERE product_id=?', [product.id]);
  assert.equal((await seller.get(reservations)).body.reservations[0].total, 740);
  assert.equal((await other.get(reservations)).body.reservations.length, 0);
});

test('legacy payment is gated and existing receipts are still accessible to their buyers', async () => {
  const seller = await newUser(), buyer = await newUser();
  const product = await newProduct(seller);
  const response = await buyer.post('/api/checkout', {});
  assert.equal(response.status, 409);
  assert.equal(await purchaseCount(), 0);
  const tx = 'TXN123456789ABC';
  await pool.query(`INSERT INTO purchases(request_id,txn_id,buyer_id,product_id,quantity,unit_price,service_fee,tax_amount,payment_method)
    VALUES ('old-payment',?,?,?,1,850,20,4,'upi')`, [tx,buyer.user.id,product.id]);
  const receipt = await buyer.get('/api/transactions/' + tx);
  assert.equal(receipt.body.transaction.pricing.total, 874);
  assert.equal((await seller.get('/api/transactions/' + tx)).status, 404);
});

test('buyer counteroffers appear to both students and only the seller can accept them', async () => {
  const seller = await newUser(), buyer = await newUser();
  const product = await newProduct(seller, { price: 850, quantity: 1 });
  const thread = chats + '/' + (await buyer.post(chats, { productId:product.id })).body.id;
  assert.equal((await seller.post(thread + '/offers', {unitPrice:800,quantity:1})).status, 201);
  assert.equal((await buyer.post(thread + '/offers', {unitPrice:740,quantity:1})).status, 201);
  const buyerMessages = (await buyer.get(thread + '/messages')).body.messages;
  const sellerMessages = (await seller.get(thread + '/messages')).body.messages;
  const counter = buyerMessages[1];
  assert.equal(counter.text, 'Counteroffer proposed: ₹740 for 1 × ' + product.title);
  assert.equal(sellerMessages[1].offerPrice, 740);
  assert.equal(buyerMessages[0].offerStatus, 'closed');
  const accept = thread + '/offers/' + counter.id + '/accept';
  assert.equal((await buyer.post(accept)).status, 403);
  assert.equal((await seller.post(accept)).status, 200);
  assert.equal((await buyer.get(reservations)).body.reservations.length, 0);
  const { quote } = (await buyer.get(reservations + '?productId=' + product.id)).body;
  assert.deepEqual(quote, { id:counter.id,quantity:1,unitPrice:740 });
  const { reservation } = (await buyer.post(reservations, { ...direct(product), expectedPrice:740, offerId:counter.id })).body;
  assert.equal(reservation.buyerId, Number(buyer.user.id));
  assert.equal(reservation.total, 740);
});

test('seller verifies the PIN and only the buyer pays once at the agreed price', async () => {
  const seller = await newUser(), buyer = await newUser(), other = await newUser();
  const product = await newProduct(seller, { price:850, quantity:1 });
  const thread = chats + '/' + (await buyer.post(chats, {productId:product.id})).body.id;
  await seller.post(thread + '/offers', {unitPrice:740,quantity:1});
  const [offer] = (await buyer.get(thread + '/messages')).body.messages;
  assert.equal((await buyer.post(thread + '/offers/' + offer.id + '/accept')).status, 200);
  const { reservation } = (await buyer.post(reservations, { ...direct(product), expectedPrice:740, offerId:offer.id })).body;
  const route = reservations + '/' + reservation.id;
  assert.equal((await seller.post(route + '/pin')).status, 404);
  const { pin } = (await buyer.post(route + '/pin', { email: true })).body;
  assert.match(pin, /^\d{6}$/);
  assert.equal(mailbox.get(buyer.email), pin);
  assert.equal((await buyer.post(route + '/verify-pin', { pin })).status, 404);
  const wrong = pin === '000000' ? '000001' : '000000';
  assert.equal((await seller.post(route + '/verify-pin', {pin:wrong})).body.error.code, 'INVALID_PIN');
  assert.equal((await buyer.post(route + '/pay', {method:'upi'})).body.error.code, 'PIN_REQUIRED');
  assert.equal((await seller.post(route + '/verify-pin', {pin})).status, 200);
  assert.equal((await seller.post(route + '/pay', {method:'upi'})).status, 404);
  assert.equal((await other.post(route + '/pay', {method:'upi'})).status, 404);
  assert.equal(await purchaseCount(), 0);
  assert.equal((await buyer.get(route)).body.reservation.pinVerified, true);
  assert.equal((await buyer.get('/api/products/' + product.id)).body.listing.status, 'Reserved');
  await pool.query('UPDATE products SET price=870 WHERE product_id=?', [product.id]);
  const [first,retry] = await Promise.all([buyer.post(route + '/pay', { method:'card' }), buyer.post(route + '/pay', { method:'card' })]);
  assert.equal(first.status, 200);
  assert.equal(first.body.receiptId, retry.body.receiptId);
  assert.equal(await purchaseCount(), 1);
  assert.equal((await buyer.get('/api/products/' + product.id)).body.listing.status, 'Sold');
  const receipt = '/api/transactions/' + first.body.receiptId;
  for (const participant of [buyer, seller]) {
    const { transaction } = (await participant.get(receipt)).body;
    assert.equal(transaction.simulatedMeetup, true);
    assert.equal(transaction.pricing.total, 740);
    assert.equal(transaction.method, 'card');
    assert.equal(transaction.items[0].collected, true);
  }
  assert.equal((await other.get(receipt)).status, 404);
  assert.equal((await buyer.post(route + '/pin')).status, 404);
  assert.equal((await buyer.get(reservations)).body.reservations[0].status, 'completed');
});

test('meetup PIN attempts lock at five and expired bookings cannot be completed', async () => {
  const seller = await newUser(), buyer = await newUser();
  const product = await newProduct(seller, { quantity:1 });
  const { reservation } = (await buyer.post(reservations, direct(product))).body;
  const route = reservations + '/' + reservation.id;
  const { pin } = (await buyer.post(route + '/pin')).body;
  const wrong = pin === '000000' ? '000001' : '000000';
  for (let i = 0; i < 4; i++) assert.equal((await seller.post(route + '/verify-pin', {pin:wrong})).status, 400);
  assert.equal((await seller.post(route + '/verify-pin', {pin:wrong})).status, 423);
  assert.equal((await seller.post(route + '/verify-pin', {pin})).status, 423);
  const changed = await buyer.post(route + '/pin', {rotate:true});
  assert.equal(changed.status, 200);
  await pool.query('UPDATE reservations SET expires_at=NOW()-INTERVAL 1 SECOND WHERE id=?', [reservation.id]);
  assert.equal((await seller.post(route + '/verify-pin', {pin:changed.body.pin})).body.error.code, 'BOOKING_INACTIVE');
  assert.equal(await purchaseCount(), 0);
});
