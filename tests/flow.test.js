const h = require('./helpers'); h.setPaymentEnv();
const test = require('node:test'), assert = require('node:assert');
const { createApp } = require('../src/server'), bank = require('../src/database/questionBank'), { order } = require('../src/utils/shuffle');
const { client, newSession, payFully } = h, { startFakeCashfree } = require('./fakeCashfree');
let fake, server, url, app, c;
test.before(async () => { fake = await startFakeCashfree(); process.env.CASHFREE_TEST_BASE_URL = fake.url; app = createApp(':memory:'); server = app.listen(0); url = `http://localhost:${server.address().port}`; c = client(url); });
test.after(() => { fake.close(); server.close(); });

test('questions are free, results are locked (402), sessions are required (401), payment needs a finished quiz (409)', async () => {
  await newSession(c, { lang: 'hi' });
  assert.strictEqual((await c.call('GET', '/api/assessment/state')).body.paid, false);
  assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 402);
  assert.strictEqual((await c.call('GET', '/api/assessment/next')).status, 200);
  assert.strictEqual((await c.call('GET', '/api/assessment/next', null, 'fake')).status, 401);
  assert.strictEqual((await c.call('POST', '/api/payments/create', { phone: '9876543210' })).status, 409);
});
test('full 20-question run BEFORE payment: no answer leaks, memory gating, wrong-question rejection', async () => {
  let n = 0;
  while (true) {
    const q = (await c.call('GET', '/api/assessment/next')).body; if (q.done) break;
    assert.ok(!('correct' in q) && !('explanation' in q)); const real = bank[n]; assert.strictEqual(q.id, real.id);
    if (q.stage === 'memorize') {
      assert.ok(!q.options, 'options hidden during memorize'); assert.strictEqual((await c.call('POST', '/api/assessment/reveal')).status, 425, 'too-early reveal blocked');
      await new Promise(r => setTimeout(r, q.memory.displayMs + 400)); assert.ok((await c.call('POST', '/api/assessment/reveal')).body.options);
    }
    if (n === 0) assert.strictEqual((await c.call('POST', '/api/assessment/answer', { questionId: 'L02', choice: 0 })).status, 409);
    const shownIdx = order(c.token, real.id, real.options.length).indexOf(real.correct), pick = n < 2 ? (shownIdx + 1) % real.options.length : shownIdx;   // first two wrong on purpose
    const ans = await c.call('POST', '/api/assessment/answer', { questionId: q.id, choice: pick }); assert.strictEqual(ans.status, 200); assert.ok(!('correct' in ans.body)); n++;
  }
  assert.strictEqual(n, 20);
  assert.strictEqual((await c.call('POST', '/api/assessment/answer', { questionId: 'L01', choice: 0 })).status, 400, 'cannot answer after finishing');
  assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 402, 'finished but unpaid: results still locked');
});
test('after a verified payment: IQ range, fields and Hindi text are returned', async () => {
  await payFully(c, fake);
  const r = (await c.call('GET', '/api/assessment/results')).body;
  assert.strictEqual(r.total, 18); assert.strictEqual(r.details.length, 20); assert.match(r.iq.label, /^(Below 70|\d{2,3}–\d{2,3}|140\+)$/);
  assert.strictEqual(r.fields.topOverall.length, 5); assert.ok(r.details.some(d => /[\u0900-\u097F]/.test(d.question)), 'Hindi served'); assert.ok(!('notice' in r));
});
test('a skipped (timed-out) answer is incorrect; owner statistics reflect paid orders', async () => {
  const t2 = client(url); await newSession(t2); await t2.call('GET', '/api/assessment/next'); await t2.call('POST', '/api/assessment/answer', { questionId: 'L01', choice: null });
  const s = await client(url).call('GET', '/api/admin/stats', null, null, { 'x-admin-key': process.env.ADMIN_KEY });
  assert.strictEqual(s.body.paid, 1); assert.strictEqual(s.body.revenuePaise, 4900); assert.strictEqual(s.body.completes, 1);
  assert.strictEqual((await client(url).call('GET', '/api/admin/stats', null, null)).status, 401);
});
