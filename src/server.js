const path = require('path'), express = require('express');
const { openDb } = require('./database/db'), rateLimit = require('./utils/rateLimit');

function createApp(dbFile = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'mindscope.db')) {
  const app = express(), db = openDb(dbFile);
  app.disable('x-powered-by'); app.set('trust proxy', 1);
  app.use(express.json({ limit: '10kb' }));
  app.use((req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' }); next(); });
  app.use('/api', rateLimit(Number(process.env.RATE_LIMIT || 120), 60_000));

  const auth = (req, res, next) => {            // identifies the session from the secret token header
    const t = req.get('x-session-token');
    if (!t || !db.prepare('SELECT 1 FROM sessions WHERE token=?').get(t)) return res.status(401).json({ error: 'Session not found. Please start again.' });
    req.token = t; next();
  };
  const payments = require('./routes/payments')({ db, auth });
  app.use('/api', require('./routes/session')({ db }));
  app.use('/api/payments', payments);
  app.use('/api/assessment', require('./routes/assessment')({ db, auth, isPaid: payments.isPaid }));
  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.get('/api/admin/stats', (req, res) => {  // simple funnel numbers; protected by ADMIN_KEY
    if (!process.env.ADMIN_KEY || req.get('x-admin-key') !== process.env.ADMIN_KEY) return res.status(401).end();
    const c = (n) => db.prepare('SELECT COUNT(*) n FROM events WHERE name=?').get(n).n;
    const visits = c('visit'), starts = c('start'), paid = c('paid'), completes = c('complete');
    res.json({ visits, starts, paid, completes, revenuePaise: paid * require('./config').PRICE_PAISE, conversion: visits ? +(paid / visits * 100).toFixed(2) : 0 });
  });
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
  const port = process.env.PORT || 3000;
  createApp().listen(port, () => console.log(`MindScope running at http://localhost:${port}  (payment mode: ${process.env.PAYMENT_MODE || 'mock'})`));
}
module.exports = { createApp };
