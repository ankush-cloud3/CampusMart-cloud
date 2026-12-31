import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { start, stop, resetData, Client, newUser, pool, mailbox, RVCE, BMSCE } from './helpers.js';

before(start);
after(stop);
beforeEach(resetData);

const good = { name: 'Aarav Sharma', email: 'aarav@bmsce.ac.in', password: 'campus123', collegeId: BMSCE };

test('health check reports the database', async () => {
  const r = await new Client().get('/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.database, 'up');
});

test('signup rejects bad input with field messages', async () => {
  const c = new Client();
  const cases = [
    [{ email: 'aarav@gmail.com' }, 'email'],
    [{ email: 'not-an-email' }, 'email'],
    [{ email: 'student@rvce.edu.in' }, 'email'],
    [{ email: 'student@bmsce.ac.in.example.edu' }, 'email'],
    [{ password: 'short1' }, 'password'],
    [{ password: 'onlyletters' }, 'password'],
    [{ password: '12345678' }, 'password'],
    [{ name: 'A' }, 'name'],
    [{ name: '<script>alert(1)</script>' }, 'name'],
    [{ collegeId: 'nope' }, 'collegeId']
  ];
  for (const [patch, field] of cases) {
    const r = await c.post('/api/auth/signup', { ...good, ...patch });
    assert.equal(r.status, 400, JSON.stringify(patch));
    assert.equal(r.body.error.code, 'VALIDATION_ERROR');
    assert.ok(r.body.error.details.fields[field], `expected a message for ${field}`);
  }
  const extra = await c.post('/api/auth/signup', { ...good, isAdmin: true });
  assert.equal(extra.status, 400, 'unknown fields are rejected');
});

test('signup requires a mailbox code before creating a usable session', async () => {
  const c = new Client();
  const r = await c.post('/api/auth/signup', good);
  assert.equal(r.status, 202);
  assert.equal((await c.get('/api/auth/me')).status, 401);
  const challengeId = r.body.challengeId;
  assert.equal((await c.post('/api/auth/verify', { challengeId, code: '000000' })).status, 400);
  const proof = { challengeId, code: mailbox.get(good.email) };
  const verified = await c.post('/api/auth/verify', proof);
  assert.equal(verified.status, 200);
  assert.match(verified.headers.getSetCookie()[0], /HttpOnly/i);
  assert.equal((await c.get('/api/auth/me')).body.user.email, good.email);
  assert.equal((await c.post('/api/auth/verify', proof)).status, 400);
  assert.equal((await c.post('/api/auth/signup', { ...good, email: good.email.toUpperCase() })).status, 409);
});

test('verified users sign in with their password without sending email', async () => {
  const u = await newUser();
  const c = new Client();
  const credentials = { email: u.email, password: 'campus123' };
  assert.equal((await c.post('/api/auth/login', { ...credentials, password: 'incorrect' })).status, 401);
  assert.equal((await c.post('/api/auth/login', { ...credentials, collegeId: RVCE })).status, 400);
  mailbox.delete(u.email);
  const r = await c.post('/api/auth/login', credentials);
  assert.equal(r.status, 200);
  assert.equal(mailbox.has(u.email), false);
  assert.equal((await c.get('/api/products')).status, 200);
});

test('too many wrong attempts invalidate a correct code', async () => {
  const c = new Client();
  const r = await c.post('/api/auth/signup', good);
  for (let i = 0; i < 5; i++) await c.post('/api/auth/verify', { challengeId: r.body.challengeId, code: '000000' });
  assert.equal((await c.post('/api/auth/verify', { challengeId: r.body.challengeId, code: mailbox.get(good.email) })).status, 400);
});

test('protected routes need a session; logout ends it', async () => {
  const anon = new Client();
  assert.equal((await anon.get('/api/products')).status, 401);
  assert.equal((await anon.post('/api/checkout', {})).status, 401);
  const u = await newUser();
  assert.equal((await u.get('/api/auth/me')).status, 200);
  await u.post('/api/auth/logout');
  assert.equal((await u.get('/api/auth/me')).status, 401);
});

test('a forged or tampered session cookie is rejected', async () => {
  const c = new Client();
  c.cookie = 'cm_session=eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIn0.';
  assert.equal((await c.get('/api/auth/me')).status, 401);
});

test('requests from a foreign origin are refused', async () => {
  const u = await newUser();
  const r = await u.req('POST', '/api/auth/logout', {}, { Origin: 'https://evil.example' });
  assert.equal(r.status, 403);
});

test('changing details needs the right password', async () => {
  const u = await newUser();
  const body = { name: 'New Name', branch: 'ECE', hostel: 'Block A', password: 'wrongpass1' };
  const bad = await u.put('/api/auth/me', body);
  assert.equal(bad.status, 403);
  assert.equal((await u.get('/api/auth/me')).body.user.name, 'Test Student');
  const ok = await u.put('/api/auth/me', { ...body, password: 'campus123' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.name, 'New Name');
  assert.ok(ok.body.user.detailsUpdatedAt);
});

test('malformed JSON gets a clean 400', async () => {
  const u = await newUser();
  const r = await u.req('POST', '/api/auth/login', undefined, { 'Content-Type': 'application/json' });
  assert.ok([400, 401].includes(r.status));
});

test('password recovery replaces the password and revokes sessions', async () => {
  const member = await newUser();
  const client = new Client();
  const email = member.email;
  const old = { email, password: 'campus123' };
  assert.equal((await client.post('/api/auth/login', old)).status, 200);
  const recovery = '/api/auth/forgot-password';
  const reset = '/api/auth/reset-password';
  const requested = await client.post(recovery, { email });
  assert.equal(requested.status, 202);
  const code = mailbox.get(email);
  const password = 'UpdatedPassword123';
  assert.deepEqual((await client.post(recovery, { email: 'absent@bmsce.ac.in' })).body, requested.body);
  assert.equal((await client.post(recovery, { email: 'test@gmail.com' })).status, 400);
  assert.equal((await client.post(reset, { email, code: '000000', password })).status, 400);
  assert.equal((await client.post(reset, { email, code, password })).status, 200);
  assert.equal((await member.get('/api/auth/me')).status, 401);
  assert.equal((await client.get('/api/auth/me')).status, 401);
  assert.equal((await client.post(reset, { email, code, password })).status, 400);
  assert.equal((await client.post('/api/auth/login', old)).status, 401);
  const login = await client.post('/api/auth/login', { email, password });
  assert.equal(login.status, 200);
  assert.equal((await client.get('/api/auth/me')).status, 200);
});

test('expired or exhausted recovery codes cannot change a password', async () => {
  const u = await newUser();
  const email = u.email;
  const reset = (code) => u.post('/api/auth/reset-password', { email, code, password: 'Changed123' });
  await u.post('/api/auth/forgot-password', { email });
  const code = mailbox.get(email);
  for (let i = 0; i < 5; i++) assert.equal((await reset('000000')).status, 400);
  assert.equal((await reset(code)).status, 400);
  await pool.query('UPDATE password_recovery SET attempts=5, expires_at=NOW()-INTERVAL 1 MINUTE WHERE user_id=?', [u.user.id]);
  assert.equal((await reset(code)).status, 400);
  assert.equal((await u.get('/api/auth/me')).status, 200);
});

test('older unverified accounts complete signup once and keep their user ID', async () => {
  const u = await newUser();
  await pool.query('DELETE FROM verified_mailboxes WHERE user_id=?', [u.user.id]);
  const c = new Client();
  mailbox.delete(u.email);
  assert.equal((await c.post('/api/auth/login', { email: u.email, password: 'campus123' })).status, 403);
  assert.equal(mailbox.has(u.email), false);
  const signup = await c.post('/api/auth/signup', { ...good, email: u.email, password: 'FirstVerified123' });
  assert.equal(signup.status, 202);
  const verified = await c.post('/api/auth/verify', { challengeId: signup.body.challengeId, code: mailbox.get(u.email) });
  assert.equal(verified.body.user.id, u.user.id);
  assert.equal((await c.post('/api/auth/login', { email: u.email, password: 'FirstVerified123' })).status, 200);
});
