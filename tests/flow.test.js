process.env.PAYMENT_MODE = 'mock'; process.env.MEMORY_DISPLAY_SCALE = '0.05'; process.env.ADMIN_KEY = 'k'; process.env.RATE_LIMIT = '5000';
const test = require('node:test'), assert = require('node:assert');
const { createApp } = require('../src/server'), bank = require('../src/database/questionBank'), { order } = require('../src/utils/shuffle');
let server, url, token;
const call = async (m, p, body, tk = token, extra = {}) => { const r = await fetch(url + p, { method: m, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(tk ? { 'x-session-token': tk } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, body: j }; };
test.before(async () => { server = createApp(':memory:').listen(0); url = `http://localhost:${server.address().port}`; });
test.after(() => server.close());

test('session validation: minors need consent, bad age rejected', async () => {
  assert.strictEqual((await call('POST', '/api/session', { age: 'x' }, null)).status, 400);
  assert.strictEqual((await call('POST', '/api/session', { age: 15 }, null)).status, 400);
  const ok = await call('POST', '/api/session', { age: 25, lang: 'hi', interests: ['Mechanical & Civil Engineering', 'Bogus'], utm_source: 'instagram' }, null);
  assert.strictEqual(ok.status, 200); token = ok.body.token;
});
test('questions work without payment, but results are locked (402) and sessions are required (401)', async () => {
  assert.strictEqual((await call('GET', '/api/assessment/state')).body.paid, false);
  assert.strictEqual((await call('GET', '/api/assessment/results')).status, 402);
  assert.strictEqual((await call('GET', '/api/assessment/next')).status, 200);
  assert.strictEqual((await call('GET', '/api/assessment/next', null, 'fake')).status, 401);
});
let orderId;
test('cannot pay before finishing all questions', async () => {
  assert.strictEqual((await call('POST', '/api/payments/create')).status, 409);
});
test('full 20-question run BEFORE payment: no answer leaks, memory gating, wrong-question rejection', async () => {
  let n = 0;
  while (true) {
    const q = (await call('GET', '/api/assessment/next')).body; if (q.done) break;
    assert.ok(!('correct' in q) && !('explanation' in q));
    const real = bank[n]; assert.strictEqual(q.id, real.id);
    let cur = q;
    if (q.stage === 'memorize') {
      assert.ok(!q.options, 'options hidden during memorize');
      assert.strictEqual((await call('POST', '/api/assessment/reveal')).status, 425, 'too-early reveal blocked');
      await new Promise(r => setTimeout(r, q.memory.displayMs + 400));
      cur = (await call('POST', '/api/assessment/reveal')).body; assert.ok(cur.options);
    }
    if (n === 0) assert.strictEqual((await call('POST', '/api/assessment/answer', { questionId: 'L02', choice: 0 })).status, 409);
    const shownIdx = order(token, real.id, real.options.length).indexOf(real.correct);
    const pick = n < 2 ? (shownIdx + 1) % real.options.length : shownIdx; // first two wrong on purpose
    const ans = await call('POST', '/api/assessment/answer', { questionId: q.id, choice: pick });
    assert.strictEqual(ans.status, 200); assert.ok(!('correct' in ans.body), 'answer response does not reveal correctness');
    n++;
  }
  assert.strictEqual(n, 20);
  assert.strictEqual((await call('POST', '/api/assessment/answer', { questionId: 'L01', choice: 0 })).status, 400, 'cannot answer after finishing');
  assert.strictEqual((await call('GET', '/api/assessment/state')).body.completed, true);
  assert.strictEqual((await call('GET', '/api/assessment/results')).status, 402, 'finished but unpaid: results still locked');
});
test('failed payment keeps results locked; retry + duplicate callbacks unlock exactly once', async () => {
  const c = await call('POST', '/api/payments/create'); orderId = c.body.orderId; assert.ok(orderId);
  assert.strictEqual((await call('POST', '/api/payments/create')).body.orderId, orderId, 'reuses pending order');
  assert.strictEqual((await call('GET', '/api/payments/status?order=' + orderId)).body.state, 'CREATED');
  assert.strictEqual((await call('GET', '/api/assessment/results')).status, 402);
  await fetch(`${url}/api/payments/mock-complete?order=${orderId}&result=fail`, { redirect: 'manual' });
  assert.strictEqual((await call('GET', '/api/payments/status?order=' + orderId)).body.state, 'FAILED');
  assert.strictEqual((await call('GET', '/api/assessment/results')).status, 402);
  orderId = (await call('POST', '/api/payments/create')).body.orderId;
  await fetch(`${url}/api/payments/mock-complete?order=${orderId}&result=success`, { redirect: 'manual' });
  await fetch(`${url}/api/payments/mock-complete?order=${orderId}&result=success`, { redirect: 'manual' });
  assert.strictEqual((await call('GET', '/api/payments/status?order=' + orderId)).body.state, 'PAID');
  assert.strictEqual((await call('POST', '/api/payments/create')).body.paid, true, 'no second order once paid');
});
test('another session cannot read this order; webhook without valid auth is rejected', async () => {
  const other = (await call('POST', '/api/session', { age: 30 }, null)).body.token;
  assert.strictEqual((await call('GET', '/api/payments/status?order=' + orderId, null, other)).status, 404);
  assert.strictEqual((await call('GET', '/api/assessment/results', null, other)).status, 402, 'someone else cannot see paid results');
  assert.strictEqual((await call('POST', '/api/payments/webhook', { payload: { merchantOrderId: orderId } }, null)).status, 401);
});
test('after payment: results include an IQ range, fields, Hindi text, no clinical-notice field', async () => {
  const r = (await call('GET', '/api/assessment/results')).body;
  assert.strictEqual(r.total, 18); assert.strictEqual(r.outOf, 20); assert.strictEqual(r.details.length, 20);
  assert.match(r.iq.label, /^(Below 70|\d{2,3}–\d{2,3}|140\+)$/);
  assert.ok(r.fields.chosen.some(f => f.field === 'Mechanical & Civil Engineering'));
  assert.strictEqual(r.fields.topOverall.length, 5);
  assert.ok(r.details.some(d => /[\u0900-\u097F]/.test(d.question)), 'Hindi served');
  assert.ok(!('notice' in r));
});
test('timeout: a skipped answer is incorrect; funnel stats work', async () => {
  const t2 = (await call('POST', '/api/session', { age: 22 }, null)).body.token;
  await call('GET', '/api/assessment/next', null, t2);
  await call('POST', '/api/assessment/answer', { questionId: 'L01', choice: null }, t2);
  const stats = await call('GET', '/api/admin/stats', null, null, { 'x-admin-key': 'k' });
  assert.strictEqual(stats.body.paid, 1); assert.strictEqual(stats.body.revenuePaise, 4900); assert.strictEqual(stats.body.completes, 1);
  assert.strictEqual((await call('GET', '/api/admin/stats', null, null)).status, 401);
});
