// Shared test helpers: tiny API client, quiz shortcuts, and a payment-environment setup that points at the FAKE Cashfree server.
const bank = require('../src/database/questionBank'), { order } = require('../src/utils/shuffle');
const client = (url) => {
  let token = null;
  const call = async (m, p, body, tk = token, extra = {}) => {
    const r = await fetch(url + p, { method: m, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(tk ? { 'x-session-token': tk } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, body: j };
  };
  return { call, get token() { return token; }, set token(v) { token = v; } };
};
async function newSession(c, extra = {}) { const r = await c.call('POST', '/api/session', { age: 25, lang: 'en', interests: ['Software & IT'], ...extra }, null); c.token = r.body.token; return r.body.token; }
async function finishQuiz(c) {   // answers every question correctly through the real API (needs MEMORY_DISPLAY_SCALE small)
  for (let n = 0; n < bank.length; n++) {
    const q = (await c.call('GET', '/api/assessment/next')).body;
    if (q.stage === 'memorize') { await new Promise(r => setTimeout(r, q.memory.displayMs + 400)); await c.call('POST', '/api/assessment/reveal'); }
    const choice = order(c.token, bank[n].id, bank[n].options.length).indexOf(bank[n].correct);
    await c.call('POST', '/api/assessment/answer', { questionId: bank[n].id, choice });
  }
}
// Fast path: mark a session as having finished the quiz (used where the quiz itself is not what is being tested).
function quickFinish(c, db) {
  const ins = db.prepare('INSERT INTO answers(session_token,question_id,choice,correct,elapsed_ms,timed_out) VALUES(?,?,?,?,?,?)');
  bank.forEach(q => ins.run(c.token, q.id, 0, 1, 5000, 0));
  db.prepare('UPDATE sessions SET completed=1 WHERE token=?').run(c.token);
}
function setPaymentEnv(extra = {}) {
  Object.assign(process.env, { NODE_ENV: 'test', LOG_SILENT: '1', MEMORY_DISPLAY_SCALE: '0.05', RATE_LIMIT: '9999', SESSION_LIMIT: '9999', PAY_CREATE_LIMIT: '9999',
    BASE_URL: 'https://mindscope.test', PAYMENT_GATEWAYS: 'cashfree', CASHFREE_ENV: 'sandbox', CASHFREE_SANDBOX_CLIENT_ID: 'test_id', CASHFREE_SANDBOX_CLIENT_SECRET: 'test_secret',
    CASHFREE_TIMEOUT_MS: '400', STATUS_THROTTLE_MS: '0', ADMIN_KEY: 'admin-key-for-tests-0123456789', ...extra });
  delete process.env.CASHFREE_PRODUCTION_CLIENT_ID; delete process.env.CASHFREE_PRODUCTION_CLIENT_SECRET; delete process.env.PAYMENT_MODE;
}
// Create an order, let the FAKE customer pay it, and let the server verify it with the (fake) gateway.
async function payFully(c, fake, phone = '9876543210') {
  const r = await c.call('POST', '/api/payments/create', { phone }); fake.pay(r.body.orderId);
  await c.call('GET', '/api/payments/status?order=' + r.body.orderId); return r.body.orderId;
}
module.exports = { client, newSession, finishQuiz, quickFinish, setPaymentEnv, payFully };
