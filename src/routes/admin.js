const crypto = require('crypto'), express = require('express');
const cfg = require('../config'), log = require('../utils/logger'), { paymentEnvironment } = require('../utils/environment'), { HttpError } = require('../utils/httpError');
// Owner-only tools, protected by the ADMIN_KEY environment variable (send it in the x-admin-key header).
module.exports = ({ db, pay }) => {
  const r = express.Router();
  r.use((req, res, next) => {
    const key = process.env.ADMIN_KEY, got = req.get('x-admin-key') || '';
    const ok = key && key.length >= 16 && got.length === key.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(key));
    if (!ok) return res.status(401).json({ error: 'Admin key required.' });
    next();
  });
  const wrap = (fn) => async (req, res) => {
    try { res.json(await fn(req)); } catch (e) {
      if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
      log.error('admin_route_error', { path: req.path, message: e.message }); res.status(500).json({ error: 'Server error.' });
    }
  };
  const c = (sql, ...a) => db.prepare(sql).get(...a).n;

  r.get('/stats', wrap(() => {
    const env = paymentEnvironment(), visits = c("SELECT COUNT(*) n FROM events WHERE name='visit'"), starts = c("SELECT COUNT(*) n FROM events WHERE name='start'"), completes = c("SELECT COUNT(*) n FROM events WHERE name='complete'");
    const paid = c("SELECT COUNT(*) n FROM orders WHERE state IN ('PAID','REFUNDED') AND environment=?", env);
    const gross = c("SELECT COALESCE(SUM(amount),0) n FROM orders WHERE state IN ('PAID','REFUNDED','DUPLICATE_PAID') AND environment=?", env);
    const refunded = c("SELECT COALESCE(SUM(amount),0) n FROM refunds WHERE state='SUCCESS' AND environment=?", env);
    return { environment: env, visits, starts, completes, paid, grossPaise: gross, refundedPaise: refunded, revenuePaise: gross - refunded,
      conversion: visits ? +(paid / visits * 100).toFixed(2) : 0,
      needsAttention: {
        duplicatesNeedingRefund: c("SELECT COUNT(*) n FROM orders o WHERE state='DUPLICATE_PAID' AND environment=? AND NOT EXISTS (SELECT 1 FROM refunds r WHERE r.order_id=o.merchant_order_id AND r.state IN ('REQUESTED','PENDING','SUCCESS'))", env),
        mismatches: c("SELECT COUNT(*) n FROM orders WHERE state='MISMATCH' AND environment=?", env),
        pendingRefunds: c("SELECT COUNT(*) n FROM refunds WHERE state IN ('REQUESTED','PENDING') AND environment=?", env) } };
  }));

  r.get('/orders', wrap(req => {   // phone numbers are masked even here
    const state = req.query.state ? String(req.query.state) : null, limit = Math.min(Number(req.query.limit) || 50, 200);
    const rows = db.prepare(`SELECT merchant_order_id id, state, amount, gateway, environment, transaction_id, customer_phone, created_at, paid_at,
      (SELECT COALESCE(SUM(amount),0) FROM refunds r WHERE r.order_id=o.merchant_order_id AND r.state IN ('REQUESTED','PENDING','SUCCESS')) refunded
      FROM orders o ${state ? 'WHERE state=?' : ''} ORDER BY created_at DESC LIMIT ${limit}`).all(...(state ? [state] : []));
    return { orders: rows.map(o => ({ ...o, customer_phone: o.customer_phone ? 'XXXXXX' + o.customer_phone.slice(-4) : null })) };
  }));
  r.post('/orders/:id/verify', wrap(async req => { const o = pay.getOrder(req.params.id); if (!o) throw new HttpError(404, 'Order not found.'); const n = await pay.syncOrder(o); return { id: n.merchant_order_id, state: n.state }; }));
  r.post('/refunds', wrap(req => pay.refund({ orderId: req.body.orderId, amountPaise: req.body.amountPaise, reason: req.body.reason, actor: 'admin' })));
  r.get('/refunds/:id', wrap(req => pay.syncRefund(req.params.id)));
  return r;
};
