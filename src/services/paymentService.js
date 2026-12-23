// Gateway-independent payment logic. Every gateway adapter plugs into this, so the safety rules live in ONE place:
//  * a report unlocks ONLY after the server has asked the gateway and the order, payment, amount and currency all check out
//  * every payment attempt is recorded; a second successful payment is kept (DUPLICATE_PAID) and can be refunded, never discarded
//  * orders remember their environment (sandbox/production); only the current environment's orders can unlock anything
const crypto = require('crypto');
const cfg = require('../config'), log = require('../utils/logger'), gateways = require('./payments');
const { paymentEnvironment } = require('../utils/environment'), { HttpError } = require('../utils/httpError'), { normalizePhone, validEmail } = require('../utils/validate');

const hex = (n) => crypto.randomBytes(n).toString('hex');
const customerIdFor = (token) => 'C' + crypto.createHash('sha256').update(token).digest('hex').slice(0, 24); // never send the real session token to a gateway
const OPEN_STATES = ['CREATED', 'EXPIRED'];                    // states we are still willing to re-verify with the gateway
const SIX_MONTHS = 180 * 24 * 3600 * 1000;                     // Cashfree only allows refunds within six months

module.exports = ({ db }) => {
  const inflight = new Set(), lastChecked = new Map();
  const now = () => Date.now();
  const getOrder = (id) => db.prepare('SELECT * FROM orders WHERE merchant_order_id=?').get(id);
  const tx = (fn) => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const gatewayFor = (order) => { const g = gateways.get(order.gateway); if (!g) throw new HttpError(500, 'Unknown gateway on order'); return g; };

  // Is this session entitled to see its report? Only a PAID order from the CURRENT payment environment counts.
  const isPaid = (token) => !!db.prepare("SELECT 1 FROM orders WHERE session_token=? AND state='PAID' AND environment=?").get(token, paymentEnvironment());

  function recordPayments(order, payments) {
    const up = db.prepare(`INSERT INTO payments(order_id,gateway,environment,gateway_payment_id,status,amount,currency,method,message,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(gateway,gateway_payment_id) DO UPDATE SET status=excluded.status, amount=excluded.amount, currency=excluded.currency, method=excluded.method, message=excluded.message, updated_at=excluded.updated_at`);
    for (const p of payments) up.run(order.merchant_order_id, order.gateway, order.environment, p.id, p.status, p.amountPaise, p.currency, p.method, (p.message || '').slice(0, 200), now(), now());
  }

  // Ask the gateway what really happened and update our records. Safe to call any number of times, in any order.
  async function syncOrder(order) {
    if (!OPEN_STATES.includes(order.state) || !order.session_ref) return order;
    if (order.environment !== paymentEnvironment()) { log.warn('order_wrong_environment', { orderId: order.merchant_order_id, orderEnv: order.environment }); return order; }
    const info = await gatewayFor(order).fetchOrder(order.merchant_order_id);
    recordPayments(order, info.payments);
    const success = info.payments.find(p => p.status === 'SUCCESS');
    if (info.orderStatus === 'PAID' || success) return settle(order, info, success);
    if (info.orderStatus === 'EXPIRED' || info.orderStatus === 'TERMINATED') {
      db.prepare("UPDATE orders SET state='EXPIRED', updated_at=? WHERE merchant_order_id=? AND state='CREATED'").run(now(), order.merchant_order_id);
    }
    return getOrder(order.merchant_order_id);
  }

  function settle(order, info, success) {
    const id = order.merchant_order_id;
    const good = info.orderStatus === 'PAID' && success && info.amountPaise === order.amount && info.currency === cfg.CURRENCY
      && success.amountPaise === order.amount && success.currency === cfg.CURRENCY;
    if (!good) {   // paid, but not for what we asked: never unlock, flag for a human
      db.prepare("UPDATE orders SET state='MISMATCH', failure_reason=?, updated_at=? WHERE merchant_order_id=? AND state IN ('CREATED','EXPIRED')")
        .run('verification_failed', now(), id);
      log.error('payment_verification_failed', { orderId: id, expectedPaise: order.amount, gatewayOrderPaise: info.amountPaise, gatewayCurrency: info.currency, orderStatus: info.orderStatus, paymentPaise: success && success.amountPaise, paymentCurrency: success && success.currency });
      return getOrder(id);
    }
    const result = tx(() => {
      const already = db.prepare("SELECT 1 FROM orders WHERE session_token=? AND environment=? AND state='PAID' AND merchant_order_id<>?").get(order.session_token, order.environment, id);
      const state = already ? 'DUPLICATE_PAID' : 'PAID';
      const r = db.prepare("UPDATE orders SET state=?, transaction_id=?, currency=?, paid_at=COALESCE(paid_at,?), updated_at=?, failure_reason=NULL WHERE merchant_order_id=? AND state IN ('CREATED','EXPIRED')")
        .run(state, success.id, info.currency, now(), now(), id);
      return { changed: r.changes === 1, state };
    });
    if (result.changed) {
      log.info('payment_confirmed', { orderId: id, state: result.state, transactionId: success.id, gateway: order.gateway, environment: order.environment });
      if (result.state === 'DUPLICATE_PAID') {
        log.warn('duplicate_payment', { orderId: id, note: 'Customer paid twice for one report. Refund this order.' });
        if (process.env.AUTO_REFUND_DUPLICATES === '1')
          refund({ orderId: id, reason: 'Duplicate payment', actor: 'system' }).catch(e => log.error('auto_refund_failed', { orderId: id, message: e.message }));
      }
    }
    return getOrder(id);
  }

  async function createPayment({ token, phone, email, gatewayName }) {
    if (inflight.has(token)) throw new HttpError(409, 'Your payment is already being set up. Please wait a few seconds.');
    inflight.add(token);
    try {
      const session = db.prepare('SELECT completed FROM sessions WHERE token=?').get(token);
      if (!session.completed) throw new HttpError(409, 'Please finish all questions first.');
      if (isPaid(token)) return { paid: true };
      const open = gateways.enabled();
      if (!open.length) throw new HttpError(503, 'Payments are not open yet. Please check back soon.');
      const name = (gatewayName || gateways.defaultGateway() || '').toLowerCase();
      if (!open.includes(name)) throw new HttpError(400, 'That payment method is not available.');
      const cleanPhone = normalizePhone(phone);
      if (!cleanPhone) throw new HttpError(400, 'Please enter a valid 10-digit Indian mobile number.');
      const cleanEmail = (email === undefined || email === null || email === '') ? null : String(email).trim();
      if (cleanEmail && !validEmail(cleanEmail)) throw new HttpError(400, 'Please enter a valid email address, or leave it empty.');
      const gw = gateways.get(name), env = paymentEnvironment();

      // An unfinished order: re-verify it first (the customer may have paid in another tab), then reuse it if still usable.
      const old = db.prepare("SELECT * FROM orders WHERE session_token=? AND state='CREATED' AND environment=? AND gateway=? AND session_ref IS NOT NULL AND created_at>? ORDER BY created_at DESC")
        .get(token, env, name, now() - cfg.ORDER_REUSE_MS);
      if (old) {
        let fresh; try { fresh = await syncOrder(old); } catch (e) { throw gatewayProblem(e, old.merchant_order_id); }
        if (isPaid(token)) return { paid: true };
        if (fresh.state === 'CREATED' && fresh.customer_phone === cleanPhone) return { orderId: fresh.merchant_order_id, gateway: name, environment: env, checkout: gw.checkoutFor(fresh) };
      }

      // The price ALWAYS comes from the server, never from the browser.
      const id = 'MS' + hex(8), base = (process.env.BASE_URL || '').replace(/\/$/, '');
      db.prepare('INSERT INTO orders(merchant_order_id,session_token,amount,state,gateway,environment,currency,customer_phone,customer_email,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
        .run(id, token, cfg.PRICE_PAISE, 'CREATED', name, env, cfg.CURRENCY, cleanPhone, cleanEmail, now(), now());
      try {
        const r = await gw.createOrder({ orderId: id, amountPaise: cfg.PRICE_PAISE, customerId: customerIdFor(token), phone: cleanPhone, email: cleanEmail,
          returnUrl: `${base}/?order=${id}`, notifyUrl: base.startsWith('https://') ? `${base}/api/payments/webhook/${name}` : null, note: 'MindScope assessment report' });
        db.prepare('UPDATE orders SET gateway_order_id=?, session_ref=?, updated_at=? WHERE merchant_order_id=?').run(r.gatewayOrderId, r.sessionRef, now(), id);
      } catch (e) {
        db.prepare("UPDATE orders SET state='FAILED_CREATE', failure_reason=?, updated_at=? WHERE merchant_order_id=?").run(String(e.code || 'error').slice(0, 60), now(), id);
        throw gatewayProblem(e, id);
      }
      log.info('order_created', { orderId: id, gateway: name, environment: env, amountPaise: cfg.PRICE_PAISE });
      return { orderId: id, gateway: name, environment: env, checkout: gw.checkoutFor(getOrder(id)) };
    } finally { inflight.delete(token); }
  }

  function gatewayProblem(e, orderId) {
    log.error('gateway_error', { orderId, message: e.message, code: e.code, status: e.status, requestId: e.requestId });
    return new HttpError(502, 'We could not reach the payment partner. Nothing was charged. Please try again in a moment.');
  }

  // What the customer's browser is allowed to know about its own order.
  async function statusFor(token, orderId) {
    let o = db.prepare('SELECT * FROM orders WHERE merchant_order_id=? AND session_token=?').get(String(orderId || ''), token);
    if (!o) throw new HttpError(404, 'Order not found.');
    if (o.state === 'CREATED' && now() - (lastChecked.get(o.merchant_order_id) || 0) > Number(process.env.STATUS_THROTTLE_MS ?? 1500)) {
      lastChecked.set(o.merchant_order_id, now());
      try { o = await syncOrder(o); } catch (e) { throw gatewayProblem(e, o.merchant_order_id); }
    }
    const latest = db.prepare('SELECT status FROM payments WHERE order_id=? ORDER BY updated_at DESC, id DESC LIMIT 1').get(o.merchant_order_id);
    const refund = db.prepare('SELECT state, amount FROM refunds WHERE order_id=? ORDER BY created_at DESC LIMIT 1').get(o.merchant_order_id);
    const attempt = !latest ? null : latest.status === 'PENDING' ? 'PENDING' : latest.status === 'USER_DROPPED' ? 'DROPPED' : ['FAILED', 'CANCELLED', 'VOID'].includes(latest.status) ? 'FAILED' : null;
    return { orderId: o.merchant_order_id, state: o.state, paid: isPaid(token), attempt, environment: o.environment, refund: refund ? { state: refund.state, amountPaise: refund.amount } : null };
  }

  // ---------- Webhooks ----------
  async function handleWebhook(gatewayName, rawBody, headers) {
    const gw = gateways.isEnabled(gatewayName) && gateways.get(gatewayName);
    if (!gw) return { status: 404 };
    const evt = gw.verifyWebhook(rawBody, headers);
    if (!evt) { log.warn('webhook_rejected', { gateway: gatewayName, reason: 'bad_or_missing_signature' }); return { status: 401 }; }
    db.prepare('INSERT OR IGNORE INTO payment_events(gateway,event_key,type,order_id,received_at) VALUES(?,?,?,?,?)').run(gatewayName, evt.key, evt.type, evt.orderId || null, now());
    const row = db.prepare('SELECT id, processed_at FROM payment_events WHERE gateway=? AND event_key=?').get(gatewayName, evt.key);
    if (row.processed_at) return { status: 200, duplicate: true };           // this exact notification was already handled
    try {
      const order = evt.orderId && getOrder(evt.orderId);
      if (!order) log.warn('webhook_unknown_order', { gateway: gatewayName, type: evt.type });
      else if (order.environment !== paymentEnvironment()) log.warn('webhook_wrong_environment', { orderId: order.merchant_order_id, orderEnv: order.environment });
      else if (evt.kind === 'payment') await syncOrder(order);               // the webhook body is only a hint: we re-check with the gateway
      else if (evt.kind === 'refund') await syncRefund(evt.refundId);
      db.prepare('UPDATE payment_events SET processed_at=? WHERE id=?').run(now(), row.id);
      return { status: 200 };
    } catch (e) { log.error('webhook_processing_failed', { gateway: gatewayName, type: evt.type, message: e.message }); return { status: 500 }; }  // 500 makes the gateway retry
  }

  // ---------- Refunds ----------
  const refundedSoFar = (orderId) => db.prepare("SELECT COALESCE(SUM(amount),0) n FROM refunds WHERE order_id=? AND state IN ('REQUESTED','PENDING','SUCCESS')").get(orderId).n;
  function applyRefundOutcome(refundId) {
    const rf = db.prepare('SELECT * FROM refunds WHERE refund_id=?').get(refundId);
    const o = getOrder(rf.order_id);
    const done = db.prepare("SELECT COALESCE(SUM(amount),0) n FROM refunds WHERE order_id=? AND state='SUCCESS'").get(rf.order_id).n;
    if (o.state === 'PAID' && done >= o.amount) db.prepare("UPDATE orders SET state='REFUNDED', updated_at=? WHERE merchant_order_id=? AND state='PAID'").run(now(), o.merchant_order_id);  // fully refunded: report access ends
  }
  async function refund({ orderId, amountPaise, reason, actor }) {
    const o = getOrder(String(orderId || ''));
    if (!o) throw new HttpError(404, 'Order not found.');
    if (!['PAID', 'DUPLICATE_PAID'].includes(o.state)) throw new HttpError(400, `Only paid orders can be refunded (this order is ${o.state}).`);
    if (o.environment !== paymentEnvironment()) throw new HttpError(400, `This is a ${o.environment} order; this server is in ${paymentEnvironment()} mode.`);
    if (now() - (o.paid_at || 0) > SIX_MONTHS) throw new HttpError(400, 'Cashfree only allows refunds within six months of payment.');
    const available = o.amount - refundedSoFar(o.merchant_order_id), amount = amountPaise === undefined ? available : Number(amountPaise);
    if (!Number.isInteger(amount) || amount < 100 || amount > available) throw new HttpError(400, `Refund must be a whole number of paise between 100 and ${available}.`);
    const refundId = 'RF' + hex(8);
    db.prepare("INSERT INTO refunds(refund_id,order_id,gateway,environment,amount,state,reason,actor,created_at,updated_at) VALUES(?,?,?,?,?,'REQUESTED',?,?,?,?)")
      .run(refundId, o.merchant_order_id, o.gateway, o.environment, amount, String(reason || '').slice(0, 200), actor || 'admin', now(), now());   // recorded BEFORE calling the gateway
    try {
      const r = await gatewayFor(o).createRefund({ orderId: o.merchant_order_id, refundId, amountPaise: amount, note: reason });
      db.prepare('UPDATE refunds SET state=?, gateway_refund_id=?, updated_at=? WHERE refund_id=?').run(r.state, r.gatewayRefundId, now(), refundId);
      applyRefundOutcome(refundId);
    } catch (e) {
      if (e.retryable) log.warn('refund_unconfirmed', { refundId, orderId: o.merchant_order_id, message: e.message });   // maybe created: stays REQUESTED, re-check with refund status
      else { db.prepare("UPDATE refunds SET state='FAILED', failure_reason=?, updated_at=? WHERE refund_id=?").run(String(e.message).slice(0, 200), now(), refundId); throw new HttpError(502, `Cashfree rejected the refund: ${e.message}`); }
    }
    log.info('refund_requested', { refundId, orderId: o.merchant_order_id, amountPaise: amount, actor: actor || 'admin' });
    return db.prepare('SELECT * FROM refunds WHERE refund_id=?').get(refundId);
  }
  async function syncRefund(refundId) {
    const rf = db.prepare('SELECT * FROM refunds WHERE refund_id=?').get(String(refundId || ''));
    if (!rf) throw new HttpError(404, 'Refund not found.');
    if (rf.state === 'SUCCESS' || rf.state === 'FAILED') return rf;
    try {
      const r = await gateways.get(rf.gateway).fetchRefund(rf.order_id, rf.refund_id);
      db.prepare('UPDATE refunds SET state=?, gateway_refund_id=COALESCE(NULLIF(?,\'\'),gateway_refund_id), updated_at=? WHERE refund_id=?').run(r.state, r.gatewayRefundId, now(), rf.refund_id);
      applyRefundOutcome(rf.refund_id);
    } catch (e) {
      if (e.status === 404 && rf.state === 'REQUESTED') db.prepare("UPDATE refunds SET state='FAILED', failure_reason='not found at gateway', updated_at=? WHERE refund_id=?").run(now(), rf.refund_id);  // the earlier request never arrived
      else throw e;
    }
    return db.prepare('SELECT * FROM refunds WHERE refund_id=?').get(refundId);
  }

  return { isPaid, createPayment, statusFor, syncOrder, handleWebhook, refund, syncRefund, getOrder };
};
