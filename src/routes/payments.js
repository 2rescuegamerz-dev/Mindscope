const express = require('express'), rateLimit = require('../utils/rateLimit'), log = require('../utils/logger');
const { HttpError } = require('../utils/httpError');
// Customer-facing payment routes. All the real logic is in services/paymentService.js (shared by every gateway).
module.exports = ({ auth, pay }) => {
  const r = express.Router();
  const wrap = (fn) => async (req, res) => {
    try { res.json(await fn(req)); }
    catch (e) {
      if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
      log.error('payment_route_error', { path: req.path, message: e.message }); res.status(500).json({ error: 'Something went wrong. Please try again.' });
    }
  };
  // The price is never read from the request: only phone, email and (if more than one is enabled) the gateway choice.
  r.post('/create', rateLimit(Number(process.env.PAY_CREATE_LIMIT || 10), 60_000), auth, wrap(req => pay.createPayment({ token: req.token, phone: req.body.phone, email: req.body.email, gatewayName: req.body.gateway })));
  r.get('/status', auth, wrap(req => pay.statusFor(req.token, req.query.order)));
  return r;
};
