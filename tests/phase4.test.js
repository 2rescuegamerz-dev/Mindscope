const h = require('./helpers'); h.setPaymentEnv();
const test = require('node:test'), assert = require('node:assert');
const { createApp } = require('../src/server'), { client, newSession, quickFinish, payFully } = h, { startFakeCashfree } = require('./fakeCashfree');
const sent = []; const mailer = { enabled: true, send: async (to, m) => sent.push({ to, ...m }) };
let fake, server, url;
test.before(async () => { fake = await startFakeCashfree(); process.env.CASHFREE_TEST_BASE_URL = fake.url; server = createApp(':memory:', { mailer }); const l = server.listen(0); url = `http://localhost:${l.address().port}`; server.l = l; });
test.after(() => { fake.close(); server.l.close(); });

test('dev reset deletes only my test session; disabled in production', async () => {
  const a = client(url), b = client(url); await newSession(a); await newSession(b);
  assert.strictEqual((await a.call('GET', '/api/config')).body.devTools, true);
  assert.strictEqual((await a.call('POST', '/api/dev/reset')).status, 200);
  assert.strictEqual((await a.call('GET', '/api/assessment/state')).status, 401, 'my session is gone'); assert.strictEqual((await b.call('GET', '/api/assessment/state')).status, 200, 'other sessions untouched');
  process.env.NODE_ENV = 'production'; process.env.CASHFREE_ENV = 'sandbox';
  try { assert.strictEqual((await b.call('POST', '/api/dev/reset')).status, 404); assert.strictEqual((await b.call('GET', '/api/config')).body.devTools, false); } finally { process.env.NODE_ENV = 'test'; }
});
test('email: locked until paid, validated, sent once with IQ range, capped at 3', async () => {
  const c = client(url); await newSession(c); quickFinish(c, server.db);
  assert.strictEqual((await c.call('POST', '/api/assessment/email', { email: 'a@b.co' })).status, 402);
  await payFully(c, fake);
  for (const bad of ['', 'nope', 'a@b', 'a b@c.com', 'x@y.z', 'a'.repeat(130) + '@b.com']) assert.strictEqual((await c.call('POST', '/api/assessment/email', { email: bad })).status, 400, bad);
  assert.strictEqual((await c.call('POST', '/api/assessment/email', { email: 'user@example.com' })).status, 200);
  assert.strictEqual(sent.length, 1); assert.strictEqual(sent[0].to, 'user@example.com');
  assert.match(sent[0].text, /Estimated IQ range: (\d{2,3}–\d{2,3}|Below 70|140\+)/); assert.ok(!/<script/i.test(sent[0].html));
  await c.call('POST', '/api/assessment/email', { email: 'user@example.com' }); await c.call('POST', '/api/assessment/email', { email: 'user@example.com' });
  assert.strictEqual((await c.call('POST', '/api/assessment/email', { email: 'user@example.com' })).status, 429); assert.strictEqual(sent.length, 3);
});
test('email unavailable -> clear 503 and config says so; an email failure never affects the payment', async () => {
  const a2 = createApp(':memory:', { mailer: { enabled: true, send: async () => { throw new Error('smtp down'); } } }), s2 = a2.listen(0), u2 = `http://localhost:${s2.address().port}`;
  const a3 = createApp(':memory:', { mailer: { enabled: false, send: async () => {} } }), s3 = a3.listen(0), u3 = `http://localhost:${s3.address().port}`;
  try {
    const c2 = client(u2); await newSession(c2); quickFinish(c2, a2.db); await payFully(c2, fake);
    assert.strictEqual((await c2.call('POST', '/api/assessment/email', { email: 'a@b.co' })).status, 502); assert.strictEqual((await c2.call('GET', '/api/assessment/results')).status, 200, 'still paid and unlocked');
    const c3 = client(u3); await newSession(c3); quickFinish(c3, a3.db); await payFully(c3, fake);
    assert.strictEqual((await c3.call('GET', '/api/config')).body.emailEnabled, false); assert.strictEqual((await c3.call('POST', '/api/assessment/email', { email: 'a@b.co' })).status, 503);
  } finally { s2.close(); s3.close(); }
});
