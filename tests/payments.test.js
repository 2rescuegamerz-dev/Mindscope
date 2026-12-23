// Payment tests against a LOCAL FAKE Cashfree. They prove MindScope's logic; they are NOT tests of real Cashfree payments.
const h = require('./helpers'); h.setPaymentEnv();
const test = require('node:test'), assert = require('node:assert'), os = require('os'), path = require('path'), fs = require('fs');
const { createApp } = require('../src/server'), gateways = require('../src/services/payments'), checkEnv = require('../src/utils/checkEnv'), log = require('../src/utils/logger');
const { client, newSession, quickFinish, payFully } = h;
const { startFakeCashfree, paymentEvent, refundEvent } = require('./fakeCashfree');

let fake, server, url, app;
const ADMIN = { 'x-admin-key': process.env.ADMIN_KEY };
test.before(async () => { fake = await startFakeCashfree(); process.env.CASHFREE_TEST_BASE_URL = fake.url; app = createApp(':memory:'); server = app.listen(0); url = `http://localhost:${server.address().port}`; });
test.after(() => { fake.close(); server.close(); });

const finished = async () => { const c = client(url); await newSession(c); quickFinish(c, app.db); return c; };
const startPay = (c, phone = '9876543210', extra = {}) => c.call('POST', '/api/payments/create', { phone, ...extra });
const status = async (c, id) => (await c.call('GET', '/api/payments/status?order=' + id)).body;
const row = (id) => app.db.prepare('SELECT * FROM orders WHERE merchant_order_id=?').get(id);
const admin = (m, p, body) => client(url).call(m, '/api/admin' + p, body, null, ADMIN);
const hook = async (w, gateway = 'cashfree') => { const r = await fetch(`${url}/api/payments/webhook/${gateway}`, { method: 'POST', headers: w.headers, body: w.body }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const stats = async () => (await admin('GET', '/stats')).body;

test('create order: sends what Cashfree documents, price from the server only, real phone, no session token leaked', async () => {
  const c = await finished();
  const r = await startPay(c, '+91 98765 43210', { amountPaise: 1, amount: 1, price: 1, order_amount: 1 });   // a customer trying to cheat the price
  assert.strictEqual(r.status, 200); const id = r.body.orderId;
  assert.deepStrictEqual(r.body.checkout, { type: 'cashfree_js', sessionId: 'session_' + id, mode: 'sandbox' });
  const req = fake.seen.find(x => x.method === 'POST' && x.path === '/orders' && x.body.order_id === id);
  assert.strictEqual(req.headers['x-api-version'], '2026-01-01'); assert.strictEqual(req.headers['x-client-id'], 'test_id');
  assert.strictEqual(req.body.order_amount, 49); assert.strictEqual(req.body.order_currency, 'INR');
  assert.strictEqual(req.body.customer_details.customer_phone, '9876543210'); assert.match(req.body.customer_details.customer_id, /^C[0-9a-f]{24}$/);
  assert.ok(!JSON.stringify(req.body).includes(c.token), 'session token must never be sent to the gateway');
  assert.strictEqual(req.body.order_meta.return_url, `https://mindscope.test/?order=${id}`);
  assert.strictEqual(req.body.order_meta.notify_url, 'https://mindscope.test/api/payments/webhook/cashfree');
  assert.ok(!('customer_email' in req.body.customer_details), 'email is optional and was not given');
  const o = row(id); assert.deepStrictEqual([o.amount, o.currency, o.environment, o.gateway, o.state], [4900, 'INR', 'sandbox', 'cashfree', 'CREATED']);
  const e = await finished(); await startPay(e, '9123456780', { email: 'me@example.com' });
  assert.strictEqual(fake.seen.filter(x => x.body && x.body.customer_details && x.body.customer_details.customer_email === 'me@example.com').length, 1, 'optional email is passed when given');
});
test('create order: input validation and access control', async () => {
  const c = await finished(), before = fake.ordersCreated();
  assert.strictEqual((await c.call('POST', '/api/payments/create', {})).status, 400, 'no phone at all');
  for (const phone of ['', '12345', '5876543210', '98765abcde', '98765432101234']) assert.strictEqual((await startPay(c, phone)).status, 400, phone);
  assert.strictEqual((await startPay(c, '9876543210', { email: 'not-an-email' })).status, 400);
  assert.strictEqual(fake.ordersCreated(), before, 'nothing reached the gateway');
  const early = client(url); await newSession(early);
  assert.strictEqual((await startPay(early)).status, 409, 'must finish the questions first');
  assert.strictEqual((await client(url).call('POST', '/api/payments/create', { phone: '9876543210' }, 'bogus')).status, 401);
});
test('returning from checkout alone unlocks nothing', async () => {
  const c = await finished(), id = (await startPay(c)).body.orderId;
  const s = await status(c, id); assert.deepStrictEqual([s.state, s.paid, s.attempt], ['CREATED', false, null]);
  assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 402);
});
test('successful payment: verified with the gateway, transaction recorded, results unlock, no second order', async () => {
  const c = await finished(), id = (await startPay(c)).body.orderId, payId = fake.pay(id);
  const s = await status(c, id); assert.deepStrictEqual([s.state, s.paid], ['PAID', true]);
  assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 200);
  const o = row(id); assert.strictEqual(o.transaction_id, payId); assert.ok(o.paid_at);
  const p = app.db.prepare('SELECT * FROM payments WHERE order_id=?').all(id);
  assert.deepStrictEqual(p.map(x => [x.gateway_payment_id, x.status, x.amount, x.currency, x.environment]), [[payId, 'SUCCESS', 4900, 'INR', 'sandbox']]);
  assert.strictEqual((await startPay(c)).body.paid, true, 'already paid: no new order');
});
test('failed payment keeps results locked; retry reuses the same order and can then succeed', async () => {
  const c = await finished(), id = (await startPay(c)).body.orderId, created = fake.ordersCreated();
  fake.fail(id, 'FAILED'); const s = await status(c, id);
  assert.deepStrictEqual([s.state, s.attempt, s.paid], ['CREATED', 'FAILED', false]);
  assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 402);
  const again = await startPay(c); assert.strictEqual(again.body.orderId, id, 'same order reused'); assert.strictEqual(fake.ordersCreated(), created);
  fake.pay(id); assert.strictEqual((await status(c, id)).state, 'PAID');
  const d = await finished(), id2 = (await startPay(d)).body.orderId; fake.fail(id2, 'USER_DROPPED'); assert.strictEqual((await status(d, id2)).attempt, 'DROPPED');
});
test('expired order: shown as expired, next attempt gets a fresh order', async () => {
  const c = await finished(), id = (await startPay(c)).body.orderId; fake.expire(id);
  assert.strictEqual((await status(c, id)).state, 'EXPIRED');
  const again = await startPay(c); assert.strictEqual(again.status, 200); assert.notStrictEqual(again.body.orderId, id);
});
test('wrong amount or wrong currency never unlocks (flagged MISMATCH for manual review)', async () => {
  const cases = [['payment amount', (id) => fake.pay(id, { amount: 1 })], ['order amount', (id) => { fake.tamper(id, { order_amount: 1 }); fake.pay(id, { amount: 49 }); }],
    ['payment currency', (id) => fake.pay(id, { currency: 'USD' })], ['order currency', (id) => { fake.tamper(id, { order_currency: 'USD' }); fake.pay(id); }]];
  for (const [name, doIt] of cases) {
    const c = await finished(), id = (await startPay(c)).body.orderId; doIt(id);
    const s = await status(c, id); assert.deepStrictEqual([s.state, s.paid], ['MISMATCH', false], name);
    assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 402, name); assert.strictEqual(row(id).failure_reason, 'verification_failed');
  }
  assert.ok((await stats()).needsAttention.mismatches >= 4, 'mismatches are visible to the owner');
});
test('webhooks: invalid signatures rejected; valid ones are re-verified with the gateway; duplicates are harmless', async () => {
  const c = await finished(), id = (await startPay(c)).body.orderId, evt = paymentEvent('PAYMENT_SUCCESS_WEBHOOK', id, '777');
  assert.strictEqual((await hook(fake.webhook(evt, { signWith: 'wrong-secret' }))).status, 401, 'wrong secret');
  const good = fake.webhook(evt); assert.strictEqual((await hook({ body: good.body, headers: { 'content-type': 'application/json' } })).status, 401, 'no signature headers');
  const other = fake.webhook(paymentEnvironmentless(id)); assert.strictEqual((await hook({ body: good.body, headers: other.headers })).status, 401, 'signature of a different body');
  assert.strictEqual((await hook(fake.webhook(evt, { timestamp: 'tampered' }, ))).status, 200, 'sanity: valid signature with its own timestamp passes');
  assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 402, 'webhook claimed success but the gateway order is not paid');
  fake.pay(id); const evt2 = paymentEvent('PAYMENT_SUCCESS_WEBHOOK', id, '778', '2026-11-01T10:05:00+05:30');
  assert.strictEqual((await hook(fake.webhook(evt2))).status, 200); assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 200);
  const w = fake.webhook(evt2); assert.strictEqual((await hook(w)).status, 200); assert.strictEqual((await hook(w)).status, 200);   // delivered again and again
  assert.strictEqual(app.db.prepare("SELECT COUNT(*) n FROM payment_events WHERE gateway='cashfree' AND event_key LIKE ?").get(`%${id}:778:%`).n, 1);
  assert.strictEqual(app.db.prepare('SELECT COUNT(*) n FROM payments WHERE order_id=?').get(id).n, 1); assert.strictEqual(row(id).state, 'PAID');
  assert.strictEqual((await hook(fake.webhook(paymentEvent('PAYMENT_SUCCESS_WEBHOOK', 'MS_unknown', '1')))).status, 200, 'unknown order: acknowledged, ignored');
  assert.strictEqual((await hook(fake.webhook(evt), 'phonepe')).status, 404, 'gateway that is not enabled');
});
function paymentEnvironmentless(id) { return paymentEvent('PAYMENT_FAILED_WEBHOOK', id, '999'); }

test('duplicate payments: second payment is recorded, flagged, never lost, and can be refunded', async () => {
  const c = await finished(), A = (await startPay(c, '9876543210')).body.orderId, B = (await startPay(c, '9123456780')).body.orderId;
  assert.notStrictEqual(A, B, 'changing the phone number opens a second order (two tabs)');
  const before = await stats(); fake.pay(A); fake.pay(B);
  assert.strictEqual((await status(c, A)).state, 'PAID');
  const sb = await c.call('GET', '/api/payments/status?order=' + B); assert.strictEqual(sb.status, 200, 'no crash'); assert.deepStrictEqual([sb.body.state, sb.body.paid], ['DUPLICATE_PAID', true]);
  assert.strictEqual(app.db.prepare("SELECT COUNT(*) n FROM payments WHERE order_id IN (?,?) AND status='SUCCESS'").get(A, B).n, 2, 'both transactions recorded');
  assert.strictEqual((await stats()).needsAttention.duplicatesNeedingRefund, before.needsAttention.duplicatesNeedingRefund + 1);
  const rf = await admin('POST', '/refunds', { orderId: B, reason: 'duplicate payment' }); assert.strictEqual(rf.status, 200); assert.strictEqual(rf.body.state, 'PENDING');
  assert.strictEqual(fake.refundsOf(B)[0].refund_amount, 49);
  assert.strictEqual((await stats()).needsAttention.duplicatesNeedingRefund, before.needsAttention.duplicatesNeedingRefund, 'refund in progress');
  fake.setRefundStatus(B, rf.body.refund_id, 'SUCCESS'); assert.strictEqual((await admin('GET', '/refunds/' + rf.body.refund_id)).body.state, 'SUCCESS');
  assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 200, 'the customer keeps the report paid for by the first order');
});
test('two simultaneous pay clicks create only one order', async () => {
  const c = await finished(), before = fake.ordersCreated(); fake.mode.delayMs = 150;
  try { const rs = await Promise.all([startPay(c), startPay(c)]); assert.deepStrictEqual(rs.map(r => r.status).sort(), [200, 409]); } finally { fake.mode.delayMs = 0; }
  assert.strictEqual(fake.ordersCreated(), before + 1);
});
test('AUTO_REFUND_DUPLICATES=1 refunds the second payment automatically', async () => {
  process.env.AUTO_REFUND_DUPLICATES = '1';
  try { const c = await finished(), A = (await startPay(c, '9876543210')).body.orderId, B = (await startPay(c, '9123456780')).body.orderId; fake.pay(A); fake.pay(B);
    await status(c, A); await status(c, B); await new Promise(r => setTimeout(r, 150));
    assert.strictEqual(app.db.prepare("SELECT COUNT(*) n FROM refunds WHERE order_id=? AND actor='system'").get(B).n, 1); } finally { delete process.env.AUTO_REFUND_DUPLICATES; }
});
test('refunds: owner-only, tracked to completion, access ends when fully refunded, replayed webhooks cannot re-unlock', async () => {
  assert.strictEqual((await client(url).call('POST', '/api/admin/refunds', { orderId: 'x' }, null)).status, 401);
  assert.strictEqual((await client(url).call('POST', '/api/admin/refunds', { orderId: 'x' }, null, { 'x-admin-key': 'wrong' })).status, 401);
  const c = await finished(), id = await payFully(c, fake);
  assert.strictEqual((await admin('POST', '/refunds', { orderId: id, amountPaise: 50 })).status, 400, 'below minimum');
  assert.strictEqual((await admin('POST', '/refunds', { orderId: id, amountPaise: '49abc' })).status, 400);
  assert.strictEqual((await admin('POST', '/refunds', { orderId: 'MS_nope' })).status, 404);
  const part = await admin('POST', '/refunds', { orderId: id, amountPaise: 1000, reason: 'goodwill' }); assert.strictEqual(part.status, 200);
  assert.strictEqual((await admin('POST', '/refunds', { orderId: id, amountPaise: 3901 })).status, 400, 'more than what is left');
  fake.setRefundStatus(id, part.body.refund_id, 'SUCCESS'); await admin('GET', '/refunds/' + part.body.refund_id);
  assert.strictEqual(row(id).state, 'PAID', 'partial refund keeps access');
  const rest = await admin('POST', '/refunds', { orderId: id, reason: 'customer request' }); assert.strictEqual(rest.status, 200);
  assert.strictEqual(fake.seen.filter(r => r.path.endsWith('/refunds') && r.method === 'POST').pop().body.refund_amount, 39, 'remaining amount only');
  assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 200, 'refund still pending: access continues');
  fake.setRefundStatus(id, rest.body.refund_id, 'SUCCESS');
  assert.strictEqual((await hook(fake.webhook(refundEvent(id, rest.body.refund_id, 'SUCCESS')))).status, 200);   // refund webhook updates the record
  assert.strictEqual(app.db.prepare('SELECT state FROM refunds WHERE refund_id=?').get(rest.body.refund_id).state, 'SUCCESS'); assert.strictEqual(row(id).state, 'REFUNDED');
  assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 402, 'fully refunded: access ends');
  const s = await status(c, id); assert.deepStrictEqual([s.state, s.paid, s.refund.state], ['REFUNDED', false, 'SUCCESS']);
  assert.strictEqual((await hook(fake.webhook(paymentEvent('PAYMENT_SUCCESS_WEBHOOK', id, '4242', '2026-12-01T00:00:00+05:30')))).status, 200);
  assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 402, 'replayed old success webhook must not re-unlock');
  assert.strictEqual((await admin('POST', '/refunds', { orderId: id })).status, 400, 'already refunded');
  const unpaid = await finished(), uid = (await startPay(unpaid)).body.orderId; assert.strictEqual((await admin('POST', '/refunds', { orderId: uid })).status, 400, 'unpaid orders cannot be refunded');
});
test('sandbox and production never mix', async () => {
  const c = await finished(), id = await payFully(c, fake);
  assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 200);
  process.env.CASHFREE_ENV = 'production';
  try {
    assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 402, 'a sandbox payment cannot unlock a production report');
    assert.strictEqual((await status(c, id)).paid, false);
    const r = await admin('POST', '/refunds', { orderId: id }); assert.strictEqual(r.status, 400); assert.match(r.body.error, /sandbox/);
    const w = await hook(fake.webhook(paymentEvent('PAYMENT_SUCCESS_WEBHOOK', id, '5', '2027-01-01T00:00:00+05:30'))); assert.strictEqual(w.status, 401, 'sandbox secret is not accepted in production mode');
    const before = fake.ordersCreated(), d = await finished(); assert.strictEqual((await startPay(d)).status, 502, 'no production credentials: nothing is sent to the gateway');
    assert.strictEqual(fake.ordersCreated(), before);
    // an order created in production unlocks only in production
    const e = await finished(); app.db.prepare("INSERT INTO orders(merchant_order_id,session_token,amount,state,environment,gateway,created_at) VALUES('PRODX',?,4900,'PAID','production','cashfree',1)").run(e.token);
    assert.strictEqual((await e.call('GET', '/api/assessment/results')).status, 200);
  } finally { process.env.CASHFREE_ENV = 'sandbox'; }
  assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 200, 'back in sandbox the sandbox order works again: nothing was lost');
  const e2 = await finished(); app.db.prepare("INSERT INTO orders(merchant_order_id,session_token,amount,state,environment,gateway,created_at) VALUES('PRODY',?,4900,'PAID','production','cashfree',1)").run(e2.token);
  assert.strictEqual((await e2.call('GET', '/api/assessment/results')).status, 402, 'a production order cannot unlock sandbox');
  const legacy = await finished(); app.db.prepare("INSERT INTO orders(merchant_order_id,session_token,amount,state,created_at) VALUES('OLDMOCK',?,4900,'PAID',1)").run(legacy.token);
  assert.strictEqual((await legacy.call('GET', '/api/assessment/results')).status, 402, 'old orders with no environment (e.g. from the removed mock payments) never unlock');
  assert.doesNotThrow(() => app.db.prepare("INSERT INTO orders(merchant_order_id,session_token,amount,state,environment,created_at) VALUES('P2',?,4900,'PAID','production',1)").run(c.token), 'same session may hold a PAID order in each environment');
  assert.throws(() => app.db.prepare("INSERT INTO orders(merchant_order_id,session_token,amount,state,environment,created_at) VALUES('P3',?,4900,'PAID','production',1)").run(c.token), 'but never two PAID in one environment');
});
test('gateway timeout / outage: customer told nothing was charged, nothing unlocks, no secrets in responses', async () => {
  const c = await finished(); fake.mode.delayMs = 1000;
  let r; try { r = await startPay(c); } finally { fake.mode.delayMs = 0; }
  assert.strictEqual(r.status, 502); assert.match(r.body.error, /Nothing was charged/); assert.ok(!JSON.stringify(r.body).includes('test_secret'));
  assert.strictEqual(app.db.prepare("SELECT state FROM orders WHERE session_token=?").get(c.token).state, 'FAILED_CREATE');
  const ok = await startPay(c); assert.strictEqual(ok.status, 200, 'a new attempt works once the gateway is back');
  fake.mode.down = true; try { assert.strictEqual((await status(c, ok.body.orderId)).orderId, undefined); assert.strictEqual((await startPay(c, '9111111111')).status, 502); } finally { fake.mode.down = false; }
  assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 402);
});
test('other customers cannot see or use my order; admin lists mask phone numbers', async () => {
  const mine = await finished(), id = await payFully(mine, fake), other = await finished();
  assert.strictEqual((await other.call('GET', '/api/payments/status?order=' + id)).status, 404);
  assert.strictEqual((await other.call('GET', '/api/assessment/results')).status, 402);
  assert.strictEqual((await other.call('POST', '/api/assessment/email', { email: 'a@b.co' })).status, 402);
  assert.strictEqual((await client(url).call('GET', '/api/admin/orders', null, null)).status, 401);
  const list = JSON.stringify((await admin('GET', '/orders')).body); assert.ok(list.includes('XXXXXX3210') && !list.includes('9876543210'));
});
test('gateway choice: Cashfree is the default; a choice appears only with two gateways; any gateway can be switched off', async () => {
  const cfgOf = async () => (await client(url).call('GET', '/api/config', null, null)).body.payments;
  let p = await cfgOf(); assert.deepStrictEqual([p.gateways.map(g => g.id), p.default, p.open, p.environment], [['cashfree'], 'cashfree', true, 'sandbox']);
  const c = await finished(); assert.strictEqual((await startPay(c, '9876543210', { gateway: 'phonepe' })).status, 400, 'not enabled');
  gateways.register('phonepe', { id: 'phonepe', label: 'PhonePe' }); process.env.PAYMENT_GATEWAYS = 'cashfree,phonepe';
  try { p = await cfgOf(); assert.deepStrictEqual([p.gateways.map(g => g.id), p.default], [['cashfree', 'phonepe'], 'cashfree']);
    process.env.PAYMENT_DEFAULT_GATEWAY = 'phonepe'; assert.strictEqual((await cfgOf()).default, 'phonepe'); } finally { delete gateways.registry.phonepe; delete process.env.PAYMENT_DEFAULT_GATEWAY; process.env.PAYMENT_GATEWAYS = 'cashfree'; }
  process.env.PAYMENT_GATEWAYS = '';
  try { p = await cfgOf(); assert.strictEqual(p.open, false); const r = await startPay(c); assert.strictEqual(r.status, 503);
    assert.strictEqual((await c.call('GET', '/api/assessment/state')).status, 200, 'rest of the site keeps working'); assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 402); }
  finally { process.env.PAYMENT_GATEWAYS = 'cashfree'; }
});
test('mock payments no longer exist', async () => {
  for (const p of ['/api/payments/mock-pay?order=x', '/api/payments/mock-complete?order=x&result=success']) assert.strictEqual((await fetch(url + p)).status, 404, p);
});
test('logs never contain secrets, tokens, phones, emails or signatures', () => {
  const r = log.redact({ orderId: 'MS1', client_secret: 's', phone: '9999999999', customer_email: 'a@b.co', nested: { 'x-webhook-signature': 'sig', amountPaise: 4900 }, session_token: 't', authorization: 'Bearer x' });
  assert.deepStrictEqual(r, { orderId: 'MS1', client_secret: '[redacted]', phone: '[redacted]', customer_email: '[redacted]', nested: { 'x-webhook-signature': '[redacted]', amountPaise: 4900 }, session_token: '[redacted]', authorization: '[redacted]' });
});
test('production configuration safety: unsafe settings stop the server from starting', () => {
  const good = { NODE_ENV: 'production', PAYMENT_GATEWAYS: 'cashfree', CASHFREE_ENV: 'production', CASHFREE_PRODUCTION_CLIENT_ID: 'a', CASHFREE_PRODUCTION_CLIENT_SECRET: 'b', BASE_URL: 'https://x.in' };
  const bad = (env, re) => assert.ok(checkEnv(env).some(e => re.test(e)), `expected /${re}/ in ${JSON.stringify(checkEnv(env))}`);
  assert.deepStrictEqual(checkEnv(good), []); assert.deepStrictEqual(checkEnv({}), [], 'payments closed by default is a valid, safe state');
  assert.deepStrictEqual(checkEnv({ NODE_ENV: 'production' }), [], 'live site with payments closed starts fine');
  bad({ ...good, PAYMENT_MODE: 'mock' }, /mock/); bad({ PAYMENT_MODE: 'phonepe' }, /not supported/); bad({ ...good, PAYMENT_GATEWAYS: 'cashfree,phonepe' }, /not available yet/);
  bad({ ...good, CASHFREE_ENV: undefined, NODE_ENV: undefined, BASE_URL: 'http://localhost:3000', CASHFREE_ENV: 'production' }, /only allowed when NODE_ENV=production/);
  bad({ ...good, CASHFREE_ENV: 'sandbox', CASHFREE_SANDBOX_CLIENT_ID: 'a', CASHFREE_SANDBOX_CLIENT_SECRET: 'b', CASHFREE_PRODUCTION_CLIENT_ID: undefined, CASHFREE_PRODUCTION_CLIENT_SECRET: undefined }, /live site.*SANDBOX/);
  assert.deepStrictEqual(checkEnv({ ...good, CASHFREE_ENV: 'sandbox', ALLOW_SANDBOX_PAYMENTS: '1', CASHFREE_SANDBOX_CLIENT_ID: 'a', CASHFREE_SANDBOX_CLIENT_SECRET: 'b', CASHFREE_PRODUCTION_CLIENT_ID: undefined, CASHFREE_PRODUCTION_CLIENT_SECRET: undefined }), [], 'private sandbox test deployment is allowed only with the explicit flag');
  bad({ ...good, CASHFREE_SANDBOX_CLIENT_ID: 'x' }, /Remove CASHFREE_SANDBOX/); bad({ NODE_ENV: 'development', PAYMENT_GATEWAYS: 'cashfree', BASE_URL: 'http://localhost:3000', CASHFREE_SANDBOX_CLIENT_ID: 'a', CASHFREE_SANDBOX_CLIENT_SECRET: 'b', CASHFREE_PRODUCTION_CLIENT_ID: 'p' }, /Remove CASHFREE_PRODUCTION/);
  bad({ ...good, CASHFREE_PRODUCTION_CLIENT_SECRET: undefined }, /CASHFREE_PRODUCTION_CLIENT_SECRET is required/); bad({ ...good, BASE_URL: 'http://x.in' }, /https/); bad({ ...good, BASE_URL: undefined }, /BASE_URL is required/);
  bad({ ...good, PAYMENT_DEFAULT_GATEWAY: 'phonepe' }, /must be one of/); bad({ ...good, ADMIN_KEY: 'short' }, /ADMIN_KEY/);
});
test('server restart: orders, payments and webhook history survive; a repeated webhook is still harmless', async () => {
  const file = path.join(os.tmpdir(), `ms-restart-${Date.now()}.db`);
  const a1 = createApp(file), s1 = a1.listen(0), c1 = client(`http://localhost:${s1.address().port}`); await newSession(c1); quickFinish(c1, a1.db);
  const id = (await c1.call('POST', '/api/payments/create', { phone: '9876543210' })).body.orderId; fake.pay(id);
  const evt = fake.webhook(paymentEvent('PAYMENT_SUCCESS_WEBHOOK', id, '31337', '2026-11-02T10:00:00+05:30'));
  assert.strictEqual((await fetch(`http://localhost:${s1.address().port}/api/payments/webhook/cashfree`, { method: 'POST', headers: evt.headers, body: evt.body })).status, 200); s1.close();
  const a2 = createApp(file), s2 = a2.listen(0), c2 = client(`http://localhost:${s2.address().port}`); c2.token = c1.token;   // "restarted" server, same database file and same browser session
  try { const s = (await c2.call('GET', '/api/payments/status?order=' + id)).body; assert.deepStrictEqual([s.state, s.paid], ['PAID', true]);
    assert.strictEqual((await c2.call('GET', '/api/assessment/results')).status, 200);
    assert.strictEqual((await fetch(`http://localhost:${s2.address().port}/api/payments/webhook/cashfree`, { method: 'POST', headers: evt.headers, body: evt.body })).status, 200);
    assert.strictEqual(a2.db.prepare('SELECT COUNT(*) n FROM payment_events').get().n, 1); } finally { s2.close(); fs.rmSync(file, { force: true }); }
});
test('database failure: nothing unlocks, the server survives, and a webhook retry succeeds once the database is back', async () => {
  const a = createApp(':memory:'), s = a.listen(0), u = `http://localhost:${s.address().port}`, c = client(u); await newSession(c); quickFinish(c, a.db);
  const id = (await c.call('POST', '/api/payments/create', { phone: '9876543210' })).body.orderId; fake.pay(id);
  a.db.exec('ALTER TABLE payments RENAME TO payments_broken');
  try {
    const st = await c.call('GET', '/api/payments/status?order=' + id); assert.ok([500, 502].includes(st.status)); assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 402);
    const evt = fake.webhook(paymentEvent('PAYMENT_SUCCESS_WEBHOOK', id, '55', '2026-11-03T10:00:00+05:30'));
    const send = () => fetch(`${u}/api/payments/webhook/cashfree`, { method: 'POST', headers: evt.headers, body: evt.body });
    assert.strictEqual((await send()).status, 500, '500 makes Cashfree retry later'); assert.strictEqual((await fetch(u + '/api/health')).status, 200, 'server still alive');
    a.db.exec('ALTER TABLE payments_broken RENAME TO payments');
    assert.strictEqual((await send()).status, 200); assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 200, 'the retry processed the payment');
  } finally { s.close(); }
});
