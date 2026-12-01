// Proves the Stage 2 database upgrade: automatic backup, nothing deleted, safe to run twice.
const h = require('./helpers'); h.setPaymentEnv();
const test = require('node:test'), assert = require('node:assert'), os = require('os'), path = require('path'), fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const { createApp } = require('../src/server'), { client } = require('./helpers');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ms-mig-'));
function makeV04Database(file) {   // exactly the tables the previous version created, with real-looking data in them
  const d = new DatabaseSync(file);
  d.exec(`CREATE TABLE sessions(token TEXT PRIMARY KEY, age INTEGER, lang TEXT, interests TEXT, consent INTEGER, utm_source TEXT, utm_campaign TEXT, created_at INTEGER, served_qid TEXT, served_at INTEGER, revealed_at INTEGER, completed INTEGER DEFAULT 0, email_count INTEGER DEFAULT 0);
    CREATE TABLE orders(merchant_order_id TEXT PRIMARY KEY, session_token TEXT, amount INTEGER, state TEXT, pg_order_id TEXT, redirect_url TEXT, created_at INTEGER, paid_at INTEGER);
    CREATE UNIQUE INDEX one_paid_per_session ON orders(session_token) WHERE state='PAID';
    CREATE TABLE answers(session_token TEXT, question_id TEXT, choice INTEGER, correct INTEGER, elapsed_ms INTEGER, timed_out INTEGER, PRIMARY KEY(session_token, question_id));
    CREATE TABLE events(name TEXT, source TEXT, created_at INTEGER);`);
  d.prepare("INSERT INTO sessions(token,age,lang,interests,consent,created_at,completed) VALUES('oldtoken',30,'hi','[\"Law & Policy\"]',0,1000,1)").run();
  const bank = require('../src/database/questionBank'), ins = d.prepare('INSERT INTO answers VALUES(?,?,?,?,?,?)'); bank.forEach(q => ins.run('oldtoken', q.id, 1, 1, 4000, 0));
  d.prepare("INSERT INTO orders VALUES('OLD_PAID','oldtoken',4900,'PAID',NULL,NULL,2000,2001)").run();       // e.g. an order from the removed mock gateway
  d.prepare("INSERT INTO orders VALUES('OLD_OPEN','oldtoken',4900,'CREATED','OMO1','https://pay',3000,NULL)").run();
  d.prepare("INSERT INTO events VALUES('visit','instagram',500)").run(); d.prepare("INSERT INTO events VALUES('paid','',2001)").run();
  d.close();
}
const counts = (d) => Object.fromEntries(['sessions', 'orders', 'answers', 'events'].map(t => [t, d.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n]));

test('upgrading a v0.4 database: backup first, nothing lost, new structures added, old paid orders do not unlock', async () => {
  const dir = tmp(), file = path.join(dir, 'mindscope.db'); makeV04Database(file);
  const app = createApp(file), s = app.listen(0), c = client(`http://localhost:${s.address().port}`); c.token = 'oldtoken';
  try {
    const backups = fs.readdirSync(path.join(dir, 'backups')); assert.strictEqual(backups.length, 1); assert.match(backups[0], /^pre-migration-v2-.*\.db$/);
    const bk = new DatabaseSync(path.join(dir, 'backups', backups[0])); assert.deepStrictEqual(counts(bk), { sessions: 1, orders: 2, answers: 20, events: 2 }, 'backup holds the pre-upgrade data');
    assert.strictEqual(bk.prepare("PRAGMA table_info(orders)").all().some(col => col.name === 'environment'), false, 'backup is the ORIGINAL structure'); bk.close();
    assert.deepStrictEqual(counts(app.db), { sessions: 1, orders: 2, answers: 20, events: 2 }, 'every row is still there after the upgrade');
    const cols = app.db.prepare('PRAGMA table_info(orders)').all().map(x => x.name);
    for (const k of ['gateway', 'environment', 'currency', 'transaction_id', 'gateway_order_id', 'session_ref', 'customer_phone', 'customer_email', 'failure_reason', 'updated_at']) assert.ok(cols.includes(k), k);
    for (const t of ['payments', 'refunds', 'payment_events']) assert.ok(app.db.prepare("SELECT 1 FROM sqlite_master WHERE name=?").get(t), t);
    assert.strictEqual(app.db.prepare('PRAGMA user_version').get().user_version, 2);
    assert.strictEqual(app.db.prepare("SELECT state FROM orders WHERE merchant_order_id='OLD_PAID'").get().state, 'PAID', 'the old record is untouched');
    const st = (await c.call('GET', '/api/assessment/state')).body; assert.deepStrictEqual([st.answered, st.completed, st.paid], [20, true, false], 'old customers can still use the site');
    assert.strictEqual((await c.call('GET', '/api/assessment/results')).status, 402, 'an old order with no payment environment never unlocks a report');
  } finally { s.close(); }
});
test('running the upgrade again is harmless: no second backup, no changes', () => {
  const dir = tmp(), file = path.join(dir, 'mindscope.db'); makeV04Database(file);
  const a1 = createApp(file); const before = JSON.stringify(counts(a1.db)); const n1 = fs.readdirSync(path.join(dir, 'backups')).length;
  const a2 = createApp(file); assert.strictEqual(fs.readdirSync(path.join(dir, 'backups')).length, n1); assert.strictEqual(JSON.stringify(counts(a2.db)), before);
});
test('a brand-new database needs no backup', () => {
  const dir = tmp(), file = path.join(dir, 'new.db'); const app = createApp(file);
  assert.strictEqual(fs.existsSync(path.join(dir, 'backups')), false); assert.strictEqual(app.db.prepare('PRAGMA user_version').get().user_version, 2);
});
