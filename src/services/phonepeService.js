// PhonePe PG V2 Standard Checkout. Endpoints for /checkout/v2/pay and /checkout/v2/order/{id}/status and the
// webhook rule (Authorization = SHA256(user:pass)) were checked against PhonePe docs.
// The OAuth token endpoints (sandbox + production) were re-checked against PhonePe's Authorization doc.
const crypto = require('crypto');
const BASES = { sandbox: 'https://api-preprod.phonepe.com/apis/pg-sandbox', production: 'https://api.phonepe.com/apis/pg' };
const TOKEN_URL = { sandbox: BASES.sandbox + '/v1/oauth/token', production: 'https://api.phonepe.com/apis/identity-manager/v1/oauth/token' };
const override = () => (process.env.NODE_ENV !== 'production' && process.env.PHONEPE_BASE_URL) || null; // used only by automated tests
const base = () => override() || BASES[process.env.PHONEPE_ENV === 'production' ? 'production' : 'sandbox'];
let tok = { value: null, exp: 0 };

async function token() {
  if (tok.value && Date.now() < tok.exp - 60000) return tok.value;
  const { PHONEPE_CLIENT_ID: id, PHONEPE_CLIENT_SECRET: secret, PHONEPE_CLIENT_VERSION: ver } = process.env;
  if (!id || !secret) throw new Error('PhonePe credentials missing in .env');
  const r = await fetch(override() ? override() + '/v1/oauth/token' : TOKEN_URL[process.env.PHONEPE_ENV === 'production' ? 'production' : 'sandbox'], {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_version: ver || '1', client_secret: secret, grant_type: 'client_credentials' }) });
  const j = await r.json();
  if (!r.ok || !j.access_token) throw new Error('PhonePe auth failed');
  tok = { value: j.access_token, exp: (j.expires_at || (Date.now() / 1000 + 600)) * 1000 };
  return tok.value;
}
const headers = async () => ({ 'Content-Type': 'application/json', Authorization: `O-Bearer ${await token()}` });

async function createPayment({ merchantOrderId, amountPaise, redirectUrl }) {
  const r = await fetch(`${base()}/checkout/v2/pay`, { method: 'POST', headers: await headers(), body: JSON.stringify({
    merchantOrderId, amount: amountPaise, expireAfter: 900,
    paymentFlow: { type: 'PG_CHECKOUT', message: 'MindScope assessment', merchantUrls: { redirectUrl } } }) });
  const j = await r.json();
  if (!r.ok || !j.redirectUrl) throw new Error('PhonePe create payment failed');
  return { pgOrderId: j.orderId, redirectUrl: j.redirectUrl };
}
// Returns { state: 'PAID'|'FAILED'|'PENDING', amount }
async function getStatus(merchantOrderId) {
  const r = await fetch(`${base()}/checkout/v2/order/${encodeURIComponent(merchantOrderId)}/status`, { headers: await headers() });
  const j = await r.json();
  if (!r.ok) throw new Error('PhonePe status check failed');
  const state = j.state === 'COMPLETED' ? 'PAID' : j.state === 'FAILED' ? 'FAILED' : 'PENDING';
  return { state, amount: j.amount };
}
function webhookAuthOk(header) {
  const { PHONEPE_WEBHOOK_USER: u, PHONEPE_WEBHOOK_PASS: p } = process.env;
  if (!u || !p || !header) return false;
  const want = crypto.createHash('sha256').update(`${u}:${p}`).digest('hex');
  const got = String(header).replace(/^SHA256\(?/i, '').replace(/\)$/, '').trim().toLowerCase();
  return got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
module.exports = { createPayment, getStatus, webhookAuthOk };
