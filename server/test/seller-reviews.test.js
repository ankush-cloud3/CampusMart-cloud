import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { newProduct, newUser, pool, resetData, start, stop } from './helpers.js';

before(start);
after(stop);
beforeEach(resetData);

test('only the buyer of a completed trade can review and the seller rating updates listing filters', async () => {
  const seller = await newUser(), buyer = await newUser(), other = await newUser();
  const product = await newProduct(seller,{quantity:2,price:850});
  const unrated = await newProduct(other,{title:'Unrated seller book'});
  await pool.query('INSERT INTO demo_seller_ratings(seller_id,rating) VALUES (?,4.8)', [seller.user.id]);
  const demo = (await buyer.get('/api/products?minSellerRating=4.5')).body.listings;
  assert.deepEqual(demo.map(item => item.id), [product.id]);
  assert.equal(demo[0].seller.rating, 4.8);
  assert.equal(demo[0].seller.ratingIsDemo, true);
  assert.equal(demo[0].seller.reviewCount, 0);
  assert.deepEqual((await buyer.get('/api/sellers/' + seller.user.id + '/reviews')).body.reviews, []);

  const booked = await buyer.post('/api/reservations',{
    requestId:randomUUID(), productId:product.id, quantity:1, expectedPrice:850
  });
  assert.equal(booked.status,201);
  const path = '/api/reservations/' + booked.body.reservation.id;
  const review = { rating:4, comment:'Easy pickup.' };
  assert.equal((await buyer.put(path + '/review',review)).body.error.code,'REVIEW_NOT_READY');
  const { pin } = (await buyer.post(path + '/pin')).body;
  assert.equal((await seller.post(path + '/verify-pin',{pin})).status,200);
  assert.equal((await buyer.put(path + '/review',review)).body.error.code,'REVIEW_NOT_READY');
  assert.equal((await buyer.post(path + '/pay',{method:'upi'})).status,200);
  assert.equal((await seller.put(path + '/review',review)).status,404);
  assert.equal((await other.put(path + '/review',review)).status,404);
  assert.equal((await buyer.put(path + '/review',{rating:6})).status,400);

  assert.deepEqual((await buyer.put(path + '/review',review)).body.review,review);
  const initial = (await other.get('/api/products/' + product.id)).body.listing.seller;
  assert.equal(initial.rating,4);
  assert.equal(initial.ratingIsDemo,false);
  assert.equal(initial.reviewCount,1);
  assert.deepEqual((await buyer.get('/api/products?minSellerRating=4.5')).body.listings,[]);
  const revised = { rating:5, comment:'Easy pickup and accurate description.' };
  assert.deepEqual((await buyer.put(path + '/review',revised)).body.review,revised);
  assert.deepEqual((await buyer.get(path)).body.reservation.review,revised);
  const results = (await buyer.get('/api/products?minSellerRating=4.5')).body.listings;
  assert.deepEqual(results.map(item => item.id),[product.id]);
  assert.equal(results[0].seller.reviewCount,1);
  assert.equal((await buyer.get('/api/products/' + unrated.id)).body.listing.seller.rating,null);

  const { reviews } = (await other.get('/api/sellers/' + seller.user.id + '/reviews')).body;
  assert.equal(reviews.length,1);
  assert.equal(reviews[0].comment,revised.comment);
  assert.equal(reviews[0].rating,5);
  assert.equal(reviews[0].reviewer,buyer.user.name.split(' ')[0]);
  assert.equal('email' in reviews[0],false);
});
