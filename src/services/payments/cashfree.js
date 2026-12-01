// Cashfree Payment Gateway adapter. Written against Cashfree's official API reference (API version 2026-01-01).
//   Create order  POST /orders            Fetch order   GET /orders/{id}      Order payments GET /orders/{id}/payments
//   Refund        POST /orders/{id}/refunds   GET /orders/{id}/refunds/{refund_id}
//   Webhook signature = base64( HMAC-SHA256( client_secret, x-webhook-timestamp + rawBody ) )
// Amounts: Cashfree uses RUPEES as decimals (49.00). MindScope stores integer PAISE (4900) and converts only at this boundary.
const crypto = require('crypto');
const cfg = require('../../config');
const { paymentEnvironment } = require('../../utils/environment');

const URLS = { sandbox: 'https://sandbox.cashfree.com/pg', production: 'https://api.cashfree.com/pg' };
const apiVersion = () => process.env.CASHFREE_API_VERSION || '2026-01-01';
// CASHFREE_TEST_BASE_URL only works when NODE_ENV=test, so it can never redirect real payments anywhere.
const baseUrl = () => (process.env.NODE_ENV === 'test' && process.env.CASHFREE_TEST_BASE_URL) || URLS[paymentEnvironment()];
// Sandbox and production use DIFFERENT variable names, and only the active environment's pair is ever read.
const creds = () => { const E = paymentEnvironment().toUpperCase(); return { id: process.env[`CASHFREE_${E}_CLIENT_ID`], secret: process.env[`CASHFREE_${E}_CLIENT_SECRET`] }; };
const rupees = (paise) => Number((paise / 100).toFixed(2));
const toPaise = (r) => Math.round(Number(r) * 100);

class GatewayError extends Error {
  constructor(message, { status = null, code = null, retryable = false, requestId = null } = {}) { super(message); Object.assign(this, { status, code, retryable, requestId }); }
}

async function call(method, path, body) {
  const { id, secret } = creds();
  if (!id || !secret) throw new GatewayError('Cashfree credentials are not configured', { code: 'no_credentials' });
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), Number(process.env.CASHFREE_TIMEOUT_MS || 10000));
  try {
    const res = await fetch(baseUrl() + path, { method, signal: ctrl.signal, body: body ? JSON.stringify(body) : undefined,
      headers: { 'x-client-id': id, 'x-client-secret': secret, 'x-api-version': apiVersion(), 'Content-Type': 'application/json', Accept: 'application/json' } });
    const text = await res.text(); let json = {}; try { json = text ? JSON.parse(text) : {}; } catch { /* non-JSON error page */ }
    if (!res.ok) throw new GatewayError(json.message || `Cashfree HTTP ${res.status}`, { status: res.status, code: json.code, retryable: res.status >= 500 || res.status === 429, requestId: res.headers.get('x-request-id') });
    return json;
  } catch (e) {
    if (e instanceof GatewayError) throw e;
    throw new GatewayError(e.name === 'AbortError' ? 'Cashfree request timed out' : 'Cashfree request failed', { retryable: true, code: e.name === 'AbortError' ? 'timeout' : 'network' });
  } finally { clearTimeout(timer); }
}

async function createOrder({ orderId, amountPaise, customerId, phone, email, returnUrl, notifyUrl, note }) {
  const j = await call('POST', '/orders', {
    order_id: orderId, order_amount: rupees(amountPaise), order_currency: cfg.CURRENCY, order_note: note,
    customer_details: { customer_id: customerId, customer_phone: phone, ...(email ? { customer_email: email } : {}) },
    order_meta: { return_url: returnUrl, ...(notifyUrl ? { notify_url: notifyUrl } : {}) },   // Cashfree requires notify_url to be https
    order_expiry_time: new Date(Date.now() + cfg.ORDER_EXPIRY_MIN * 60000).toISOString()
  });
  if (!j.payment_session_id || j.order_id !== orderId) throw new GatewayError('Unexpected response from Cashfree', { code: 'bad_response' });
  return { gatewayOrderId: String(j.cf_order_id || ''), sessionRef: j.payment_session_id };
}

// The authoritative truth about an order: Cashfree's own record of the order and of every payment attempt on it.
async function fetchOrder(orderId) {
  const id = encodeURIComponent(orderId);
  const o = await call('GET', `/orders/${id}`);
  if (o.order_id !== orderId) throw new GatewayError('Cashfree returned a different order', { code: 'bad_response' });
  let list = [];
  try { const r = await call('GET', `/orders/${id}/payments`); list = Array.isArray(r) ? r : []; } catch (e) { if (e.status !== 404) throw e; }
  return {
    orderStatus: String(o.order_status || ''), amountPaise: toPaise(o.order_amount), currency: o.order_currency,
    payments: list.map(p => ({ id: String(p.cf_payment_id), status: String(p.payment_status || ''), amountPaise: toPaise(p.payment_amount), currency: p.payment_currency,
      method: p.payment_group || null, message: p.payment_message || null }))
  };
}

const refundState = (s) => ({ SUCCESS: 'SUCCESS', PENDING: 'PENDING', ONHOLD: 'PENDING', CANCELLED: 'FAILED', FAILED: 'FAILED' }[String(s).toUpperCase()] || 'PENDING');
async function createRefund({ orderId, refundId, amountPaise, note }) {
  const j = await call('POST', `/orders/${encodeURIComponent(orderId)}/refunds`, { refund_id: refundId, refund_amount: rupees(amountPaise), refund_note: (note || 'Refund').slice(0, 100), refund_speed: 'STANDARD' });
  return { state: refundState(j.refund_status), gatewayRefundId: String(j.cf_refund_id || '') };
}
async function fetchRefund(orderId, refundId) {
  const j = await call('GET', `/orders/${encodeURIComponent(orderId)}/refunds/${encodeURIComponent(refundId)}`);
  return { state: refundState(j.refund_status), amountPaise: toPaise(j.refund_amount), gatewayRefundId: String(j.cf_refund_id || '') };
}

// Returns a normalised event, or null when the signature is missing/invalid. Never trust anything before this passes.
function verifyWebhook(rawBody, headers) {
  const sig = headers['x-webhook-signature'], ts = headers['x-webhook-timestamp'], { secret } = creds();
  if (!sig || !ts || !secret || !Buffer.isBuffer(rawBody)) return null;
  const expected = crypto.createHmac('sha256', secret).update(Buffer.concat([Buffer.from(String(ts)), rawBody])).digest('base64');
  const a = Buffer.from(String(sig)), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let j; try { j = JSON.parse(rawBody.toString('utf8')); } catch { return null; }
  const type = String(j.type || ''), d = j.data || {};
  if (/^PAYMENT/.test(type) && d.order?.order_id)
    return { kind: 'payment', type, orderId: String(d.order.order_id), key: `${type}:${d.order.order_id}:${d.payment?.cf_payment_id}:${j.event_time}` };
  if (/^REFUND/.test(type) && (d.refund?.order_id || d.order?.order_id) && d.refund?.refund_id)
    return { kind: 'refund', type, orderId: String(d.refund.order_id || d.order.order_id), refundId: String(d.refund.refund_id), key: `${type}:${d.refund.refund_id}:${d.refund.refund_status}:${j.event_time}` };
  return { kind: 'other', type, key: `${type}:${j.event_time}:${crypto.createHash('sha256').update(rawBody).digest('hex').slice(0, 16)}` };
}

const checkoutFor = (order) => ({ type: 'cashfree_js', sessionId: order.session_ref, mode: order.environment });
const isConfigured = () => { const c = creds(); return !!(c.id && c.secret); };
module.exports = { id: 'cashfree', label: 'Cashfree', createOrder, fetchOrder, createRefund, fetchRefund, verifyWebhook, checkoutFor, isConfigured, GatewayError, creds };
