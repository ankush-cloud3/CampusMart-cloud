import { attachChat } from '../src/live-chat.js';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { colleges } from '../src/colleges.js';

export { pool };
export const RVCE = 'rvce';
export const BMSCE = 'bmsce';
export const rvceSpot = colleges.find((c) => c.id === 'bmsce').campusSpots[0];

export const mailbox = new Map();
let server;
export let base;
export async function start() {
  const app = createApp({ deliverCode: async (email, code) => mailbox.set(email, code) });
  server = app.listen(0);
  attachChat(server, app);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
}
export async function stop() {
  await new Promise((r) => server.close(r));
  await pool.end();
}

export async function resetData() {
  await pool.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of ['demo_seller_ratings', 'seller_reviews', 'availability_alerts', 'booking_meetups', 'booking_verifications', 'accepted_chat_offers', 'booking_handoffs', 'reservations', 'chat_offers', 'chat_messages', 'conversations', 'password_recovery', 'email_challenges', 'verified_mailboxes', 'purchases', 'product_images', 'products', 'users']) await pool.query(`TRUNCATE TABLE ${t}`);
  await pool.query('SET FOREIGN_KEY_CHECKS = 1');
}

// A tiny HTTP client that keeps the session cookie, like a browser tab.
export class Client {
  cookie = '';
  async req(method, path, body, headers = {}) {
    const isForm = body instanceof FormData;
    const res = await fetch(base + path, {
      method,
      headers: { ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}), ...(this.cookie ? { Cookie: this.cookie } : {}), ...headers },
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined
    });
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) {
      const [pair] = c.split(';');
      this.cookie = pair.endsWith('=') ? '' : pair;
    }
    let json = null;
    try { json = await res.json(); } catch { /* no body */ }
    return { status: res.status, body: json, headers: res.headers };
  }
  get = (p) => this.req('GET', p);
  post = (p, b) => this.req('POST', p, b ?? {});
  put = (p, b) => this.req('PUT', p, b);
  patch = (p, b) => this.req('PATCH', p, b ?? {});
  del = (p) => this.req('DELETE', p);
}

let n = 0;
export async function newUser(collegeId = BMSCE, overrides = {}) {
  const c = new Client();
  const email = `student${++n}.${Date.now()}@bmsce.ac.in`;
  const res = await c.post('/api/auth/signup', { name: 'Test Student', email, password: 'campus123', collegeId, ...overrides });
  if (res.status !== 202) throw new Error('signup failed: ' + JSON.stringify(res.body));
  const verified = await c.post('/api/auth/verify', { challengeId: res.body.challengeId, code: mailbox.get(email) });
  if (verified.status !== 200) throw new Error('verification failed');
  c.user = verified.body.user;
  c.email = email;
  return c;
}

export const productBody = (o = {}) => ({ title: 'Casio fx-991ES calculator', description: 'Works great', price: 500, originalPrice: 900, category: 'Electronics', condition: 'Good', pickupSpot: rvceSpot, quantity: 2, images: [], ...o });

export async function newProduct(seller, o = {}) {
  const r = await seller.post('/api/products', productBody(o));
  if (r.status !== 201) throw new Error('product failed: ' + JSON.stringify(r.body));
  return r.body.listing;
}

export const cardOk = { method: 'card', cardNumber: '4242 4242 4242 4242', expiry: '12 / 40', cvv: '123' };
export const upiOk = { method: 'upi', upiId: 'student@okcampus' };
export const uuid = () => crypto.randomUUID();

export const stockOf = async (id) => (await pool.query('SELECT stock FROM products WHERE product_id = ?', [id]))[0][0].stock;
export const purchaseCount = async () => (await pool.query('SELECT COUNT(*) n FROM purchases'))[0][0].n;
