const fs = require('fs'), path = require('path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA_VERSION = 2;   // 1 = original (v0.4), 2 = Stage 2 payment tables/columns

// Columns every table must have. Older database files get any missing column ADDED. Nothing is ever dropped or rewritten.
const REQUIRED = {
  sessions: { token: 'TEXT', age: 'INTEGER', lang: 'TEXT', interests: 'TEXT', consent: 'INTEGER', utm_source: 'TEXT', utm_campaign: 'TEXT',
    created_at: 'INTEGER', served_qid: 'TEXT', served_at: 'INTEGER', revealed_at: 'INTEGER', completed: 'INTEGER DEFAULT 0', email_count: 'INTEGER DEFAULT 0' },
  orders: { merchant_order_id: 'TEXT', session_token: 'TEXT', amount: 'INTEGER', state: 'TEXT', pg_order_id: 'TEXT', redirect_url: 'TEXT', created_at: 'INTEGER', paid_at: 'INTEGER',
    gateway: 'TEXT', environment: 'TEXT', currency: 'TEXT', transaction_id: 'TEXT', gateway_order_id: 'TEXT', session_ref: 'TEXT',
    customer_phone: 'TEXT', customer_email: 'TEXT', failure_reason: 'TEXT', updated_at: 'INTEGER' },
  answers: { session_token: 'TEXT', question_id: 'TEXT', choice: 'INTEGER', correct: 'INTEGER', elapsed_ms: 'INTEGER', timed_out: 'INTEGER' },
  events: { name: 'TEXT', source: 'TEXT', created_at: 'INTEGER' }
};
const KEY = { sessions: 'token', orders: 'merchant_order_id' };

// Consistent copy of the whole database (safe even while the server is running).
function backupTo(db, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
  return dest;
}
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

function openDb(file) {
  const onDisk = file !== ':memory:';
  const existed = onDisk && fs.existsSync(file) && fs.statSync(file).size > 0;
  if (onDisk) fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  const version = db.prepare('PRAGMA user_version').get().user_version;
  const hasData = db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get().n > 0;

  // 1. Automatic backup BEFORE the first migration of an existing database.
  if (existed && hasData && version < SCHEMA_VERSION) {
    const dest = backupTo(db, path.join(path.dirname(file), 'backups', `pre-migration-v${SCHEMA_VERSION}-${stamp()}.db`));
    console.log(`Database backup created before upgrading: ${dest}`);
  }

  // 2. Create anything that does not exist yet (existing tables and rows are untouched).
  db.exec(`
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, age INTEGER, lang TEXT, interests TEXT, consent INTEGER,
    utm_source TEXT, utm_campaign TEXT, created_at INTEGER, served_qid TEXT, served_at INTEGER, revealed_at INTEGER, completed INTEGER DEFAULT 0, email_count INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS orders(merchant_order_id TEXT PRIMARY KEY, session_token TEXT, amount INTEGER, state TEXT,
    pg_order_id TEXT, redirect_url TEXT, created_at INTEGER, paid_at INTEGER);
  CREATE TABLE IF NOT EXISTS answers(session_token TEXT, question_id TEXT, choice INTEGER, correct INTEGER, elapsed_ms INTEGER,
    timed_out INTEGER, PRIMARY KEY(session_token, question_id));
  CREATE TABLE IF NOT EXISTS events(name TEXT, source TEXT, created_at INTEGER);
  -- Every payment attempt the gateway reports for an order (successful or not).
  CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT, gateway TEXT, environment TEXT, gateway_payment_id TEXT,
    status TEXT, amount INTEGER, currency TEXT, method TEXT, message TEXT, created_at INTEGER, updated_at INTEGER);
  CREATE TABLE IF NOT EXISTS refunds(refund_id TEXT PRIMARY KEY, order_id TEXT, gateway TEXT, environment TEXT, gateway_refund_id TEXT,
    amount INTEGER, state TEXT, reason TEXT, actor TEXT, failure_reason TEXT, created_at INTEGER, updated_at INTEGER);
  -- Audit log of webhooks received; also makes repeated deliveries of the same webhook harmless.
  CREATE TABLE IF NOT EXISTS payment_events(id INTEGER PRIMARY KEY AUTOINCREMENT, gateway TEXT, event_key TEXT, type TEXT, order_id TEXT, received_at INTEGER, processed_at INTEGER);`);

  // 3. Add missing columns to older tables.
  for (const [table, cols] of Object.entries(REQUIRED)) {
    const have = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name));
    if (KEY[table] && !have.has(KEY[table])) {
      throw new Error(`Your database file ${file} has an old "${table}" table that cannot be upgraded automatically. ` +
        `Close the server, rename data/mindscope.db to data/mindscope.old.db (keeps a backup), and start again.`);
    }
    for (const [name, type] of Object.entries(cols)) {
      if (!have.has(name)) { db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`); if (existed) console.log(`Database upgraded: added ${table}.${name}`); }
    }
  }

  // 4. Indexes. "One PAID order per session" is now per payment environment, so sandbox tests can never block (or unlock) real orders.
  db.exec(`
  DROP INDEX IF EXISTS one_paid_per_session;
  CREATE UNIQUE INDEX IF NOT EXISTS one_paid_per_session_env ON orders(session_token, environment) WHERE state='PAID';
  CREATE UNIQUE INDEX IF NOT EXISTS payments_gateway_id ON payments(gateway, gateway_payment_id);
  CREATE UNIQUE INDEX IF NOT EXISTS events_key ON payment_events(gateway, event_key);
  CREATE INDEX IF NOT EXISTS orders_session ON orders(session_token);
  CREATE INDEX IF NOT EXISTS refunds_order ON refunds(order_id);`);

  if (version < SCHEMA_VERSION) db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  return db;
}
module.exports = { openDb, backupTo, stamp, SCHEMA_VERSION };
