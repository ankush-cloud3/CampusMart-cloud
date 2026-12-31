// These talk to MySQL directly: the rules must hold even if the API is bypassed.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { start, stop, resetData, newUser, newProduct, pool } from './helpers.js';

before(start);
after(stop);
beforeEach(resetData);

const rejects = async (sql, args, codes) => {
  await assert.rejects(() => pool.query(sql, args), (e) => {
    assert.ok(codes.includes(e.code) || codes.includes(e.errno), `got ${e.code}/${e.errno}: ${e.message}`);
    return true;
  });
};

const CHECK = ['ER_CONSTRAINT_FAILED', 'ER_CHECK_CONSTRAINT_VIOLATED', 4025, 3819];
const DUP = ['ER_DUP_ENTRY'];
const FK = ['ER_NO_REFERENCED_ROW_2', 'ER_ROW_IS_REFERENCED_2'];

async function fixtures() {
  const seller = await newUser();
  const buyer = await newUser();
  const p = await newProduct(seller, { quantity: 3 });
  return { seller, buyer, pid: Number(p.id) };
}

const insertProduct = (sellerId, o = {}) =>
  pool.query(
    `INSERT INTO products (seller_id, category_id, title, description, price, original_price, stock, condition_label, college_id, pickup_spot)
     VALUES (?, ?, ?, 'd', ?, ?, ?, ?, 'rvce', 'Main Gate')`,
    [sellerId, o.cat ?? 1, o.title ?? 'A valid title', o.price ?? 100, o.orig ?? 200, o.stock ?? 1, o.cond ?? 'Good']
  );

test('products: CHECK constraints', async () => {
  const { seller } = await fixtures();
  const sid = Number(seller.user.id);
  await rejects(...[`INSERT INTO products (seller_id, category_id, title, description, price, original_price, stock, condition_label, college_id, pickup_spot) VALUES (${sid}, 1, 'abc', 'd', 100, 200, 1, 'Good', 'rvce', 'x')`, [], CHECK]);
  await assert.rejects(() => insertProduct(sid, { price: 0 }));
  await assert.rejects(() => insertProduct(sid, { price: -10 }));
  await assert.rejects(() => insertProduct(sid, { price: 300, orig: 200 }));
  await assert.rejects(() => insertProduct(sid, { cond: 'Mint' }));
  await assert.rejects(() => insertProduct(sid, { stock: -1 }), (e) => ['ER_WARN_DATA_OUT_OF_RANGE', 'ER_DATA_OUT_OF_RANGE', 'ER_TRUNCATED_WRONG_VALUE', 1264, 1690].includes(e.code) || [1264, 1690].includes(e.errno));
  await insertProduct(sid);
});

test('products: foreign keys block orphans', async () => {
  await fixtures();
  await rejects('INSERT INTO products (seller_id, category_id, title, description, price, original_price, stock, condition_label, college_id, pickup_spot) VALUES (999999, 1, "A valid title", "d", 100, 200, 1, "Good", "rvce", "x")', [], FK);
  const { seller } = await fixtures();
  await rejects('INSERT INTO products (seller_id, category_id, title, description, price, original_price, stock, condition_label, college_id, pickup_spot) VALUES (?, 250, "A valid title", "d", 100, 200, 1, "Good", "rvce", "x")', [Number(seller.user.id)], FK);
});

test('users: unique email, valid format, lowercase only', async () => {
  const u = await newUser();
  await rejects('INSERT INTO users (full_name, email, password_hash, college_id) VALUES ("Dup User", ?, "h", "rvce")', [u.email], DUP);
  await assert.rejects(() => pool.query('INSERT INTO users (full_name, email, password_hash, college_id) VALUES ("Bad Mail", "nope", "h", "rvce")'));
  await assert.rejects(() => pool.query('INSERT INTO users (full_name, email, password_hash, college_id) VALUES ("Upper Case", "UPPER@rvce.edu.in", "h", "rvce")'));
});

test('categories: unique name', async () => {
  await rejects('INSERT INTO categories (name) VALUES ("Textbooks")', [], DUP);
});

test('product_images: position must be 1 or 2, one image per slot, deleted with the product', async () => {
  const { pid } = await fixtures();
  await pool.query('INSERT INTO product_images (product_id, image_url, position) VALUES (?, "/a.jpg", 1)', [pid]);
  await rejects('INSERT INTO product_images (product_id, image_url, position) VALUES (?, "/b.jpg", 1)', [pid], DUP);
  await assert.rejects(() => pool.query('INSERT INTO product_images (product_id, image_url, position) VALUES (?, "/c.jpg", 3)', [pid]));
  await rejects('INSERT INTO product_images (product_id, image_url, position) VALUES (999999, "/d.jpg", 1)', [], FK);
  await pool.query('DELETE FROM products WHERE product_id = ?', [pid]);
  const [[{ n }]] = await pool.query('SELECT COUNT(*) n FROM product_images');
  assert.equal(n, 0);
});

test('purchases: request_id unique, quantity positive, no orphans, total is computed', async () => {
  const { buyer, pid } = await fixtures();
  const bid = Number(buyer.user.id);
  const ins = (req, qty = 1, product = pid, buyerId = bid, method = 'upi') =>
    pool.query('INSERT INTO purchases (request_id, txn_id, buyer_id, product_id, quantity, unit_price, payment_method) VALUES (?, "TXN1", ?, ?, ?, 250, ?)', [req, buyerId, product, qty, method]);
  await ins('r1', 3);
  const [[row]] = await pool.query('SELECT total_amount FROM purchases WHERE request_id = "r1"');
  assert.equal(row.total_amount, 750, 'total_amount = quantity x unit_price');
  await rejects('INSERT INTO purchases (request_id, txn_id, buyer_id, product_id, quantity, unit_price, payment_method) VALUES ("r1", "TXN2", ?, ?, 1, 250, "upi")', [bid, pid], DUP);
  await assert.rejects(() => ins('r2', 0));
  await assert.rejects(() => ins('r3', 1, pid, bid, 'bitcoin'));
  await rejects('INSERT INTO purchases (request_id, txn_id, buyer_id, product_id, quantity, unit_price, payment_method) VALUES ("r4", "T", ?, 999999, 1, 10, "upi")', [bid], FK);
  await rejects('INSERT INTO purchases (request_id, txn_id, buyer_id, product_id, quantity, unit_price, payment_method) VALUES ("r5", "T", 999999, ?, 1, 10, "upi")', [pid], FK);
});

test('purchase history cannot be orphaned by deleting a user or product', async () => {
  const { seller, buyer, pid } = await fixtures();
  await pool.query('INSERT INTO purchases (request_id, txn_id, buyer_id, product_id, quantity, unit_price, payment_method) VALUES ("x1", "T", ?, ?, 1, 250, "upi")', [Number(buyer.user.id), pid]);
  await rejects('DELETE FROM products WHERE product_id = ?', [pid], FK);
  await rejects('DELETE FROM users WHERE user_id = ?', [Number(buyer.user.id)], FK);
  await rejects('DELETE FROM users WHERE user_id = ?', [Number(seller.user.id)], FK);
});
