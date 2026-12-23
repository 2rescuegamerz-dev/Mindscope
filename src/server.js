const path = require('path'), express = require('express');
const { openDb } = require('./database/db'), rateLimit = require('./utils/rateLimit'), cfg = require('./config');
const { createMailer } = require('./services/emailService'), checkEnv = require('./utils/checkEnv'), log = require('./utils/logger');

function createApp(dbFile = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'mindscope.db'), opts = {}) {
  const app = express(), db = openDb(dbFile), mailer = opts.mailer || createMailer();
  app.disable('x-powered-by'); app.set('trust proxy', 1);
  const pay = require('./services/paymentService')({ db });
  // Gateway webhooks are signed over the RAW request body, so this route is registered BEFORE the JSON parser.
  app.post('/api/payments/webhook/:gateway', rateLimit(600, 60_000), express.raw({ type: () => true, limit: '200kb' }), async (req, res) => {
    const out = await pay.handleWebhook(String(req.params.gateway), Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), req.headers);
    res.status(out.status).json({ ok: out.status === 200 });
  });
  app.use(express.json({ limit: '10kb' }));
  app.use((req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
    if (process.env.NODE_ENV === 'production') res.set('Strict-Transport-Security', 'max-age=15552000');
    next(); });
  app.use('/api', rateLimit(Number(process.env.RATE_LIMIT || 120), 60_000));

  const auth = (req, res, next) => {            // identifies the session from the secret token header
    const t = req.get('x-session-token');
    if (!t || !db.prepare('SELECT 1 FROM sessions WHERE token=?').get(t)) return res.status(401).json({ error: 'Session not found. Please start again.' });
    req.token = t; next();
  };
  app.post('/api/session', rateLimit(Number(process.env.SESSION_LIMIT || 30), 60_000));   // stricter limit on creating sessions
  app.use('/api', require('./routes/session')({ db, mailer }));
  app.use('/api/payments', require('./routes/payments')({ auth, pay }));
  app.use('/api/admin', require('./routes/admin')({ db, pay }));
  app.use('/api/assessment', require('./routes/assessment')({ db, auth, isPaid: pay.isPaid, mailer }));
  // Developer reset: deletes ONLY this browser's test session. Disabled in production.
  app.post('/api/dev/reset', auth, (req, res) => {
    if (!cfg.devToolsOn()) return res.status(404).json({ error: 'Not available.' });
    for (const [t, c] of [['answers', 'session_token'], ['orders', 'session_token'], ['sessions', 'token']]) db.prepare(`DELETE FROM ${t} WHERE ${c}=?`).run(req.token);
    res.json({ ok: true });
  });
  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Unknown API route.' }));
  app.use(express.static(path.join(__dirname, '..', 'public')));
  // Last-resort error handler: always JSON, real error logged in the terminal.
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request data.' });
    console.error(`ERROR ${req.method} ${req.originalUrl}:`, err);
    const body = { error: 'Server error. Please try again.' };
    if (process.env.NODE_ENV !== 'production') body.detail = err.message; // helpful while developing
    res.status(500).json(body);
  });
  app.db = db; return app;
}
if (require.main === module) {
  const problems = checkEnv();
  if (problems.length) { console.error('\nMindScope cannot start. Fix these settings in your .env / hosting dashboard:\n - ' + problems.join('\n - ') + '\n'); process.exit(1); }
  const port = process.env.PORT || 3000;
  createApp().listen(port, () => console.log(`MindScope running at http://localhost:${port}  (payments: ${require('./services/payments').enabled().join(', ') || 'closed'}, environment: ${require('./utils/environment').paymentEnvironment()})`));
}
module.exports = { createApp };
