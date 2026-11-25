const crypto = require('crypto'), express = require('express');
const cfg = require('../config'), pp = require('../services/phonepeService');
module.exports = ({ db, auth }) => {
  const r = express.Router();
  const mock = () => process.env.PAYMENT_MODE !== 'phonepe';
  const base = () => process.env.BASE_URL || 'http://localhost:3000';
  const isPaid = (token) => !!db.prepare("SELECT 1 FROM orders WHERE session_token=? AND state='PAID'").get(token);

  // Idempotent: a second call (webhook + status check) cannot double-unlock.
  function markPaid(orderId) {
    const res = db.prepare("UPDATE orders SET state='PAID', paid_at=? WHERE merchant_order_id=? AND state!='PAID'").run(Date.now(), orderId);
    if (res.changes) db.prepare('INSERT INTO events(name,source,created_at) VALUES(?,?,?)').run('paid', '', Date.now());
  }

  r.post('/create', auth, async (req, res) => {
    try {
      if (isPaid(req.token)) return res.json({ paid: true });
      if (!db.prepare('SELECT completed FROM sessions WHERE token=?').get(req.token).completed)
        return res.status(409).json({ error: 'Please finish all questions first.' });
      const old = db.prepare("SELECT * FROM orders WHERE session_token=? AND state='CREATED' AND created_at>? ORDER BY created_at DESC").get(req.token, Date.now() - cfg.ORDER_REUSE_MS);
      if (old) return res.json({ orderId: old.merchant_order_id, redirectUrl: old.redirect_url });
      const id = 'MS' + crypto.randomBytes(8).toString('hex');
      let redirectUrl, pgOrderId = null;
      if (mock()) redirectUrl = `/api/payments/mock-pay?order=${id}`;
      else ({ redirectUrl, pgOrderId } = await pp.createPayment({ merchantOrderId: id, amountPaise: cfg.PRICE_PAISE, redirectUrl: `${base()}/?order=${id}` }));
      db.prepare("INSERT INTO orders(merchant_order_id,session_token,amount,state,pg_order_id,redirect_url,created_at) VALUES(?,?,?,?,?,?,?)")
        .run(id, req.token, cfg.PRICE_PAISE, 'CREATED', pgOrderId, redirectUrl, Date.now());
      res.json({ orderId: id, redirectUrl });
    } catch (e) { console.error(e.message); res.status(502).json({ error: 'Could not start payment. Please try again.' }); }
  });

  // The browser returning from the payment page proves nothing. We ask PhonePe (or the DB in mock mode).
  r.get('/status', auth, async (req, res) => {
    try {
      const o = db.prepare('SELECT * FROM orders WHERE merchant_order_id=? AND session_token=?').get(String(req.query.order || ''), req.token);
      if (!o) return res.status(404).json({ error: 'Order not found.' });
      if (o.state === 'CREATED' && !mock()) {
        const s = await pp.getStatus(o.merchant_order_id);
        if (s.state === 'PAID' && s.amount === o.amount) markPaid(o.merchant_order_id);
        else if (s.state === 'FAILED') db.prepare("UPDATE orders SET state='FAILED' WHERE merchant_order_id=? AND state='CREATED'").run(o.merchant_order_id);
      }
      res.json({ state: db.prepare('SELECT state FROM orders WHERE merchant_order_id=?').get(o.merchant_order_id).state });
    } catch (e) { console.error(e.message); res.status(502).json({ error: 'Could not check payment yet.' }); }
  });

  // Webhook: verify Authorization header, then still confirm with the Order Status API (never trust the body).
  r.post('/webhook', async (req, res) => {
    if (!pp.webhookAuthOk(req.get('authorization'))) return res.status(401).end();
    try {
      const id = req.body?.payload?.merchantOrderId || req.body?.merchantOrderId;
      const o = id && db.prepare('SELECT * FROM orders WHERE merchant_order_id=?').get(String(id));
      if (o) { const s = await pp.getStatus(o.merchant_order_id);
        if (s.state === 'PAID' && s.amount === o.amount) markPaid(o.merchant_order_id);
        else if (s.state === 'FAILED') db.prepare("UPDATE orders SET state='FAILED' WHERE merchant_order_id=? AND state='CREATED'").run(o.merchant_order_id); }
      res.json({ ok: true });
    } catch (e) { console.error(e.message); res.status(500).end(); }
  });

  // DEVELOPMENT ONLY fake payment page. Disabled in production and whenever PAYMENT_MODE=phonepe.
  if (process.env.NODE_ENV !== 'production') {
    r.get('/mock-pay', (req, res) => {
      if (!mock()) return res.status(404).end();
      const o = encodeURIComponent(String(req.query.order || ''));
      res.type('html').send(`<h2>TEST payment page (not real money)</h2><p>Order ${o} · ₹49</p>
        <a href="/api/payments/mock-complete?order=${o}&result=success">Simulate SUCCESS</a> | <a href="/api/payments/mock-complete?order=${o}&result=fail">Simulate FAILURE</a>`);
    });
    r.get('/mock-complete', (req, res) => {
      if (!mock()) return res.status(404).end();
      const id = String(req.query.order || '');
      if (req.query.result === 'success') markPaid(id);
      else db.prepare("UPDATE orders SET state='FAILED' WHERE merchant_order_id=? AND state='CREATED'").run(id);
      res.redirect(`/?order=${encodeURIComponent(id)}`);
    });
  }
  r.isPaid = isPaid;
  return r;
};
