import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { start, stop, resetData, newUser, newProduct, productBody, pool, rvceSpot } from './helpers.js';

before(start);
after(stop);
beforeEach(resetData);

test('create listing validation', async () => {
  const s = await newUser();
  const bad = [
    [{ title: 'abc' }, 'title'],
    [{ price: 0 }, 'price'],
    [{ price: -5 }, 'price'],
    [{ price: 99.5 }, 'price'],
    [{ price: '500' }, 'price'],
    [{ price: 600000 }, 'price'],
    [{ price: 800, originalPrice: 500 }, 'originalPrice'],
    [{ category: 'Weapons' }, 'category'],
    [{ condition: 'Mint' }, 'condition'],
    [{ pickupSpot: 'Somewhere else' }, 'pickupSpot'],
    [{ quantity: 0 }, 'quantity'],
    [{ quantity: 100 }, 'quantity'],
    [{ images: ['/uploads/a.png', '/uploads/b.png', '/uploads/c.png'] }, 'images'],
    [{ images: ['https://evil.example/x.png'] }, 'images']
  ];
  for (const [patch, field] of bad) {
    const r = await s.post('/api/products', productBody(patch));
    assert.equal(r.status, 400, JSON.stringify(patch));
    assert.ok(r.body.error.details.fields[field], `expected ${field} message for ${JSON.stringify(patch)}`);
  }
  const extra = await s.post('/api/products', { ...productBody(), sellerId: 1 });
  assert.equal(extra.status, 400);
});

test('create, read, edit a listing; the seller comes from the session, not the body', async () => {
  const s = await newUser();
  const p = await newProduct(s);
  assert.equal(p.status, 'Available');
  assert.equal(p.quantity, 2);
  assert.equal(p.seller.id, s.user.id);
  const edited = await s.put(`/api/products/${p.id}`, productBody({ title: 'Casio fx-991CW', price: 450, quantity: 5 }));
  assert.equal(edited.status, 200);
  assert.equal(edited.body.listing.price, 450);
  assert.equal(edited.body.listing.quantity, 5);
  const got = await s.get(`/api/products/${p.id}`);
  assert.equal(got.body.listing.title, 'Casio fx-991CW');
});

test('only the owner can edit, hide or delete', async () => {
  const owner = await newUser();
  const other = await newUser();
  const p = await newProduct(owner);
  assert.equal((await other.put(`/api/products/${p.id}`, productBody())).status, 403);
  assert.equal((await other.patch(`/api/products/${p.id}/visibility`, { isActive: false })).status, 404);
  assert.equal((await other.del(`/api/products/${p.id}`)).status, 404);
  assert.equal((await owner.get(`/api/products/${p.id}`)).status, 200);
});

test('listings are private to the seller\'s own college', async () => {
  const seller = await newUser();
  const buyer = await newUser();
  const p = await newProduct(seller);
  assert.equal((await buyer.get('/api/products')).body.listings.length, 1);
  await pool.query("UPDATE products SET college_id='rvce' WHERE product_id=?", [p.id]);
  assert.equal((await buyer.get('/api/products/' + p.id)).status, 404);
  assert.equal((await buyer.get('/api/products')).body.listings.length, 0);
});

test('hidden listings disappear for others but stay visible to the owner', async () => {
  const owner = await newUser();
  const buyer = await newUser();
  const p = await newProduct(owner);
  const h = await owner.patch(`/api/products/${p.id}/visibility`, { isActive: false });
  assert.equal(h.body.listing.status, 'Hidden');
  assert.equal((await buyer.get(`/api/products/${p.id}`)).status, 404);
  assert.equal((await buyer.get('/api/products')).body.listings.length, 0);
  assert.equal((await owner.get('/api/products/mine')).body.listings.length, 1);
  await owner.patch(`/api/products/${p.id}/visibility`, { isActive: true });
  assert.equal((await buyer.get(`/api/products/${p.id}`)).status, 200);
  assert.equal((await owner.patch(`/api/products/${p.id}/visibility`, { isActive: 'yes' })).status, 400);
});

test('search, filters and sorting', async () => {
  const s = await newUser();
  const b = await newUser();
  await newProduct(s, { title: 'Arduino Uno starter kit', category: 'Electronics', price: 700, originalPrice: 1000 });
  await newProduct(s, { title: 'Engineering Maths textbook', category: 'Textbooks', price: 200, originalPrice: 800, condition: 'Fair' });
  await newProduct(s, { title: 'Hostel mattress 100% cotton', category: 'Hostel Essentials', price: 1500, originalPrice: 1600 });
  const titles = (r) => r.body.listings.map((l) => l.title);
  assert.equal((await b.get('/api/products?search=arduino')).body.listings.length, 1);
  assert.equal((await b.get('/api/products?category=Textbooks')).body.listings.length, 1);
  assert.equal((await b.get('/api/products?condition=Fair')).body.listings.length, 1);
  assert.equal((await b.get('/api/products?minPrice=500&maxPrice=1000')).body.listings.length, 1);
  assert.deepEqual(titles(await b.get('/api/products?sort=price_low')).length, 3);
  assert.equal((await b.get('/api/products?sort=price_low')).body.listings[0].price, 200);
  assert.equal((await b.get('/api/products?sort=price_high')).body.listings[0].price, 1500);
  assert.equal((await b.get('/api/products?sort=discount')).body.listings[0].price, 200);
  assert.equal((await b.get('/api/products?search=_')).body.listings.length, 0, 'LIKE wildcards are escaped');
  assert.equal((await b.get("/api/products?search=' OR 1=1 --")).body.listings.length, 0, 'SQL injection attempt finds nothing');
  assert.equal((await b.get('/api/products?sort=evil')).status, 400);
  assert.equal((await b.get('/api/products/abc')).status, 404);
  assert.equal((await b.get('/api/products/999999')).status, 404);
});

test('photo upload checks the real file type and size', async () => {
  const s = await newUser();
  const form = (bytes, name = 'a.png', type = 'image/png') => {
    const f = new FormData();
    f.append('photo', new Blob([bytes], { type }), name);
    return f;
  };
  const notImage = await s.req('POST', '/api/uploads', form(Buffer.from('<?php echo 1; ?> just some text here'), 'evil.png'));
  assert.equal(notImage.status, 400);
  assert.equal(notImage.body.error.code, 'BAD_FILE_TYPE');
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
  const ok = await s.req('POST', '/api/uploads', form(png));
  assert.equal(ok.status, 201);
  assert.match(ok.body.url, /^\/uploads\/[0-9a-f-]{36}\.png$/);
  const p = await newProduct(s, { images: [ok.body.url] });
  assert.deepEqual(p.images, [ok.body.url]);
  const big = await s.req('POST', '/api/uploads', form(Buffer.concat([png, Buffer.alloc(4 * 1024 * 1024)])));
  assert.equal(big.status, 400);
  assert.equal((await s.req('POST', '/api/uploads', new FormData())).body.error.code, 'NO_FILE');
});
