process.env.RATE_LIMIT = '5000';
const test = require('node:test'), assert = require('node:assert'), os = require('os'), path = require('path'), fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const { createApp } = require('../src/server');

const start = (file = ':memory:') => { const s = createApp(file).listen(0); return { s, url: `http://localhost:${s.address().port}` }; };
const post = async (url, body, raw) => { const r = await fetch(url + '/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw ?? JSON.stringify(body) });
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {} return { status: r.status, json: j, isJson: (r.headers.get('content-type') || '').includes('json') }; };

test('age rules: 5-17 need consent, 18-100 do not, others rejected', async () => {
  const { s, url } = start();
  try {
    const cases = [[18, undefined, 200], [25, undefined, 200], [100, undefined, 200], [17, undefined, 400], [17, false, 400], [17, true, 200], [5, true, 200], [5, false, 400],
      [4, true, 400], [101, true, 400], [0, true, 400], [-3, true, 400], [17.5, true, 400], ['abc', true, 400], ['', true, 400], [null, true, 400]];
    for (const [age, consent, want] of cases) {
      const r = await post(url, { age, consent, lang: 'en', interests: [] });
      assert.strictEqual(r.status, want, `age=${JSON.stringify(age)} consent=${consent}`);
      if (want === 200) assert.match(r.json.token, /^[0-9a-f]{48}$/); else assert.ok(r.json.error && r.isJson, 'meaningful JSON error');
    }
    assert.match((await post(url, { age: 17 })).json.error, /parent or guardian/);
    assert.match((await post(url, { age: 4 })).json.error, /between 5 and 100/);
    assert.strictEqual((await post(url, null, '{}')).status, 400);          // empty body: 400, not 500
    assert.strictEqual((await post(url, null, '{bad json')).status, 400);   // broken JSON: 400 JSON, not HTML
  } finally { s.close(); }
});

test('unknown API route returns JSON 404, not an HTML page', async () => {
  const { s, url } = start();
  try { const r = await fetch(url + '/api/nope'); assert.strictEqual(r.status, 404); assert.match(r.headers.get('content-type'), /json/); } finally { s.close(); }
});

test('an older database file is upgraded in place and old data is kept', async () => {
  const f = path.join(os.tmpdir(), `ms-old-${Date.now()}.db`);
  const old = new DatabaseSync(f);
  old.exec("CREATE TABLE sessions(token TEXT PRIMARY KEY, age INTEGER, lang TEXT, created_at INTEGER); INSERT INTO sessions VALUES('oldtoken',30,'en',1);");
  old.close();
  const { s, url } = start(f);
  try {
    const r = await post(url, { age: 25, lang: 'en', interests: ['Engineering'] });
    assert.strictEqual(r.status, 200); assert.ok(r.json.token);
    const chk = new DatabaseSync(f); assert.strictEqual(chk.prepare("SELECT age FROM sessions WHERE token='oldtoken'").get().age, 30); chk.close();
  } finally { s.close(); fs.rmSync(f, { force: true }); }
});

test('an unusable old schema fails loudly at startup with instructions', () => {
  const f = path.join(os.tmpdir(), `ms-bad-${Date.now()}.db`);
  const bad = new DatabaseSync(f); bad.exec('CREATE TABLE sessions(id INTEGER, age INTEGER)'); bad.close();
  assert.throws(() => createApp(f), /rename data\/mindscope\.db/); fs.rmSync(f, { force: true });
});
