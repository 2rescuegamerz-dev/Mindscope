const fs = require('fs'), path = require('path');
const { DatabaseSync } = require('node:sqlite');

// Columns every table must have. If your existing database file was created by an older version
// and is missing some, they are ADDED automatically. No data is deleted.
const REQUIRED = {
  sessions: { token: 'TEXT', age: 'INTEGER', lang: 'TEXT', interests: 'TEXT', consent: 'INTEGER', utm_source: 'TEXT', utm_campaign: 'TEXT',
    created_at: 'INTEGER', served_qid: 'TEXT', served_at: 'INTEGER', revealed_at: 'INTEGER', completed: 'INTEGER DEFAULT 0' },
  orders: { merchant_order_id: 'TEXT', session_token: 'TEXT', amount: 'INTEGER', state: 'TEXT', pg_order_id: 'TEXT', redirect_url: 'TEXT',
    created_at: 'INTEGER', paid_at: 'INTEGER' },
  answers: { session_token: 'TEXT', question_id: 'TEXT', choice: 'INTEGER', correct: 'INTEGER', elapsed_ms: 'INTEGER', timed_out: 'INTEGER' },
  events: { name: 'TEXT', source: 'TEXT', created_at: 'INTEGER' }
};
const KEY = { sessions: 'token', orders: 'merchant_order_id' };

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, age INTEGER, lang TEXT, interests TEXT, consent INTEGER,
    utm_source TEXT, utm_campaign TEXT, created_at INTEGER, served_qid TEXT, served_at INTEGER, revealed_at INTEGER, completed INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS orders(merchant_order_id TEXT PRIMARY KEY, session_token TEXT, amount INTEGER, state TEXT,
    pg_order_id TEXT, redirect_url TEXT, created_at INTEGER, paid_at INTEGER);
  CREATE TABLE IF NOT EXISTS answers(session_token TEXT, question_id TEXT, choice INTEGER, correct INTEGER, elapsed_ms INTEGER,
    timed_out INTEGER, PRIMARY KEY(session_token, question_id));
  CREATE TABLE IF NOT EXISTS events(name TEXT, source TEXT, created_at INTEGER);`);

  // Upgrade an older database file in place (adds missing columns only).
  for (const [table, cols] of Object.entries(REQUIRED)) {
    const have = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name));
    if (KEY[table] && !have.has(KEY[table])) {
      throw new Error(`Your database file ${file} has an old "${table}" table that cannot be upgraded automatically. ` +
        `Close the server, rename data/mindscope.db to data/mindscope.old.db (keeps a backup), and start again.`);
    }
    for (const [name, type] of Object.entries(cols)) {
      if (!have.has(name)) { db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`); console.log(`Database upgraded: added ${table}.${name}`); }
    }
  }
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS one_paid_per_session ON orders(session_token) WHERE state='PAID'");
  return db;
}
module.exports = { openDb };
