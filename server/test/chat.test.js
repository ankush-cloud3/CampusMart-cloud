import { once } from 'node:events';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { start, stop, resetData, newUser, newProduct, base, Client } from './helpers.js';

before(start);
after(stop);
beforeEach(resetData);

test('seller and buyer receive live changes, retain history, and track unread messages', { timeout: 15000 }, async t => {
  const seller = await newUser(), buyer = await newUser(), outsider = await newUser();
  const product = await newProduct(seller);
  const path = '/api/chat/conversations';
  const item = { productId: product.id };
  const [created, reopened] = await Promise.all([buyer.post(path, item), buyer.post(path, item)]);
  assert.equal(created.status, 200);
  assert.equal(reopened.body.id, created.body.id);
  const thread = path + '/' + created.body.id;
  assert.equal((await seller.post(path, item)).status, 403);
  assert.equal((await new Client().get(thread + '/messages')).status, 401);
  assert.equal((await outsider.post(thread + '/messages', { text:'not a participant' })).status, 404);
  assert.equal((await outsider.get(thread + '/messages')).status, 404);
  assert.equal((await outsider.post(thread + '/read', {through:1})).status, 404);
  const sockets = await Promise.all([buyer, seller].map(async user => {
    const ws = new WebSocket(base.replace('http:', 'ws:') + '/api/chat/live', { origin: base, headers: { Cookie: user.cookie } });
    t.after(() => ws.terminate());
    assert.equal(String((await once(ws, 'message'))[0]), 'ready');
    return ws;
  }));
  const updates = sockets.map(ws => once(ws, 'message'));
  assert.equal((await buyer.post(thread + '/messages', { text:'Meet at the library?' })).status, 201);
  for (const packet of await Promise.all(updates)) assert.equal(String(packet[0]), 'chat_changed');
  assert.equal((await seller.get(path)).body.conversations[0].unread, 1);
  assert.equal((await buyer.get(path)).body.conversations[0].unread, 0);
  const { messages } = (await seller.get(thread + '/messages')).body;
  assert.equal(messages[0].text, 'Meet at the library?');
  assert.equal(messages[0].readAt, null);
  await buyer.post(thread + '/read', { through: messages[0].id });
  assert.equal((await buyer.get(thread + '/messages')).body.messages[0].readAt, null);
  const receipt = once(sockets[0], 'message');
  await seller.post(thread + '/read', { through: messages[0].id });
  assert.equal(String((await receipt)[0]), 'chat_changed');
  assert.ok((await buyer.get(thread + '/messages')).body.messages[0].readAt);
  assert.equal((await seller.get(path)).body.conversations[0].unread, 0);
  await seller.post(thread + '/messages', { text:'Yes, at noon.' });
  assert.equal((await buyer.get(path)).body.conversations[0].unread, 1);
  assert.equal((await buyer.get(thread + '/messages')).body.messages[1].text, 'Yes, at noon.');
  for (const ws of sockets) ws.close();
});

test('chat socket requires a session and a permitted origin', async () => {
  const buyer = await newUser();
  for (const options of [{ origin: base }, { origin:'https://other.example', headers:{ Cookie:buyer.cookie } }]) {
    const ws = new WebSocket(base.replace('http:', 'ws:') + '/api/chat/live', options);
    await once(ws, 'error');
    assert.notEqual(ws.readyState, WebSocket.OPEN);
  }
});
