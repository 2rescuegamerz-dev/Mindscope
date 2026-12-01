// A LOCAL stand-in for Cashfree's API, used only by automated tests. It follows Cashfree's documented request/response shapes
// (API version 2026-01-01) and rejects malformed requests, so it checks what MindScope sends. It does NOT prove how the real
// Cashfree behaves: that needs a real sandbox run (see scripts/cashfree-sandbox-check.js).
const http = require('http'), crypto = require('crypto');

function startFakeCashfree({ clientId = 'test_id', secret = 'test_secret' } = {}) {
  const orders = new Map(), seen = []; let n = 1000, paySeq = 5000;
  const mode = { delayMs: 0, down: false };
  const rupees = (x) => Number(x);
  const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

  const server = http.createServer((req, res) => {
    let raw = ''; req.on('data', d => raw += d); req.on('end', () => setTimeout(() => {
      let body = null; try { body = raw ? JSON.parse(raw) : null; } catch {}
      const path = req.url.split('?')[0]; seen.push({ method: req.method, path, headers: req.headers, body });
      if (mode.down) return send(res, 500, { message: 'internal error', code: 'server_error' });
      if (req.headers['x-client-id'] !== clientId || req.headers['x-client-secret'] !== secret) return send(res, 401, { message: 'authentication Failed', code: 'request_failed', type: 'authentication_error' });
      if (req.headers['x-api-version'] !== '2026-01-01') return send(res, 400, { message: 'unsupported api version', code: 'request_failed' });
      let m;
      if (req.method === 'POST' && path === '/orders') {
        const b = body || {}, cd = b.customer_details || {};
        const bad = !/^[A-Za-z0-9_-]{3,45}$/.test(b.order_id || '') ? 'order_id' : !(typeof b.order_amount === 'number' && b.order_amount >= 1) ? 'order_amount'
          : b.order_currency !== 'INR' ? 'order_currency' : !/^[A-Za-z0-9_-]{3,50}$/.test(cd.customer_id || '') ? 'customer_id' : !/^\d{10}$/.test(cd.customer_phone || '') ? 'customer_phone'
          : (b.order_meta && b.order_meta.notify_url && !/^https:\/\//.test(b.order_meta.notify_url)) ? 'notify_url' : null;
        if (bad) return send(res, 400, { message: `${bad} is invalid`, code: 'order_create_failed', type: 'invalid_request_error' });
        if (orders.has(b.order_id)) return send(res, 409, { message: 'order already exists', code: 'order_already_exists' });
        const o = { cf_order_id: ++n, order_id: b.order_id, order_amount: b.order_amount, order_currency: b.order_currency, order_status: 'ACTIVE', payment_session_id: 'session_' + b.order_id, payments: [], refunds: new Map() };
        orders.set(b.order_id, o); return send(res, 200, strip(o));
      }
      if ((m = path.match(/^\/orders\/([^/]+)$/)) && req.method === 'GET') { const o = orders.get(m[1]); return o ? send(res, 200, strip(o)) : send(res, 404, { message: 'order not found', code: 'order_not_found' }); }
      if ((m = path.match(/^\/orders\/([^/]+)\/payments$/)) && req.method === 'GET') { const o = orders.get(m[1]); return o ? send(res, 200, o.payments) : send(res, 404, { message: 'order not found', code: 'order_not_found' }); }
      if ((m = path.match(/^\/orders\/([^/]+)\/refunds$/)) && req.method === 'POST') {
        const o = orders.get(m[1]); if (!o) return send(res, 404, { message: 'order not found', code: 'order_not_found' });
        const b = body || {}, paid = o.payments.some(p => p.payment_status === 'SUCCESS'), done = [...o.refunds.values()].reduce((s, r) => s + r.refund_amount, 0);
        if (!paid) return send(res, 400, { message: 'order is not paid', code: 'refund_failed' });
        if (!b.refund_id || typeof b.refund_amount !== 'number' || b.refund_amount <= 0 || b.refund_amount + done > o.order_amount + 1e-9) return send(res, 400, { message: 'invalid refund amount', code: 'refund_failed' });
        if (o.refunds.has(b.refund_id)) return send(res, 409, { message: 'refund_id already exists', code: 'refund_already_exists' });
        const r = { cf_refund_id: 'cfr_' + (++n), refund_id: b.refund_id, order_id: o.order_id, refund_amount: b.refund_amount, refund_status: 'PENDING' };
        o.refunds.set(b.refund_id, r); return send(res, 200, r);
      }
      if ((m = path.match(/^\/orders\/([^/]+)\/refunds\/([^/]+)$/)) && req.method === 'GET') {
        const o = orders.get(m[1]), r = o && o.refunds.get(m[2]); return r ? send(res, 200, r) : send(res, 404, { message: 'refund not found', code: 'refund_not_found' });
      }
      send(res, 404, { message: 'not found', code: 'not_found' });
    }, mode.delayMs));
  });
  const strip = ({ payments, refunds, ...o }) => o;
  const get = (id) => { const o = orders.get(id); if (!o) throw new Error('fake: no such order ' + id); return o; };

  const api = {
    mode, seen, orders,
    ordersCreated: () => seen.filter(r => r.method === 'POST' && r.path === '/orders').length,
    // Customer pays. Override amount/currency to simulate a payment that does not match the order.
    pay(orderId, { amount, currency, paymentId } = {}) {
      const o = get(orderId), id = paymentId || String(++paySeq);
      o.payments.push({ cf_payment_id: id, payment_status: 'SUCCESS', payment_amount: amount ?? o.order_amount, payment_currency: currency ?? o.order_currency, payment_group: 'upi', payment_message: 'Transaction successful' });
      o.order_status = 'PAID'; return id;
    },
    fail(orderId, status = 'FAILED') { const o = get(orderId), id = String(++paySeq); o.payments.push({ cf_payment_id: id, payment_status: status, payment_amount: o.order_amount, payment_currency: o.order_currency, payment_group: 'upi', payment_message: 'failed' }); return id; },
    expire(orderId) { get(orderId).order_status = 'EXPIRED'; },
    tamper(orderId, fields) { Object.assign(get(orderId), fields); },          // e.g. { order_amount: 1 } or { order_currency: 'USD' }
    setRefundStatus(orderId, refundId, status) { get(orderId).refunds.get(refundId).refund_status = status; },
    refundsOf: (orderId) => [...get(orderId).refunds.values()],
    // Build a webhook exactly as Cashfree signs it: base64(HMAC-SHA256(secret, timestamp + rawBody)).
    webhook(payload, { signWith = secret, timestamp = String(Date.now()) } = {}) {
      const body = Buffer.from(JSON.stringify(payload)), sig = crypto.createHmac('sha256', signWith).update(Buffer.concat([Buffer.from(timestamp), body])).digest('base64');
      return { body, headers: { 'content-type': 'application/json', 'x-webhook-signature': sig, 'x-webhook-timestamp': timestamp, 'x-webhook-version': '2025-01-01' } };
    },
    close: () => server.close()
  };
  return new Promise(resolve => server.listen(0, () => { api.url = `http://localhost:${server.address().port}`; resolve(api); }));
}
const paymentEvent = (type, orderId, paymentId, eventTime = '2026-11-01T10:00:00+05:30') => ({ type, event_time: eventTime,
  data: { order: { order_id: orderId, order_amount: 49, order_currency: 'INR' }, payment: { cf_payment_id: paymentId, payment_status: type.includes('SUCCESS') ? 'SUCCESS' : 'FAILED' } } });
const refundEvent = (orderId, refundId, status, eventTime = '2026-11-01T11:00:00+05:30') => ({ type: 'REFUND_STATUS_WEBHOOK', event_time: eventTime, data: { refund: { order_id: orderId, refund_id: refundId, refund_status: status } } });
module.exports = { startFakeCashfree, paymentEvent, refundEvent };
