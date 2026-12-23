const h = require('./helpers'); h.setPaymentEnv();
const test = require('node:test'), assert = require('node:assert'), fs = require('fs');
const { createApp } = require('../src/server'), { client } = h;
let server, url;
test.before(() => { server = createApp(':memory:').listen(0); url = `http://localhost:${server.address().port}`; });
test.after(() => server.close());
const contact = async () => (await client(url).call('GET', '/api/config', null, null)).body.contact;

test('contact details default to the owner name, email and support phone', async () => {
  delete process.env.SUPPORT_PHONE;
  assert.deepStrictEqual(await contact(), { name: 'Tanishk Singh Solanki', email: 'tanishksinghsolanki86@gmail.com', phone: '+91 79764 60960' });
});
test('phone can be overridden from settings; unsafe or malformed values fall back to the default', async () => {
  process.env.SUPPORT_PHONE = '+91 11111 22222'; assert.strictEqual((await contact()).phone, '+91 11111 22222');
  for (const bad of ['abc', '<script>alert(1)</script>', '123', '+91 98765 43210; rm -rf /']) { process.env.SUPPORT_PHONE = bad; assert.strictEqual((await contact()).phone, '+91 79764 60960', bad); }
  delete process.env.SUPPORT_PHONE;
});
test('details can be changed from settings without touching code', async () => {
  process.env.CONTACT_EMAIL = 'support@example.com'; process.env.CONTACT_NAME = 'Support Team';
  try { const c = await contact(); assert.deepStrictEqual([c.name, c.email], ['Support Team', 'support@example.com']); } finally { delete process.env.CONTACT_EMAIL; delete process.env.CONTACT_NAME; }
});
test('the legal pages use the real support email instead of a placeholder', () => {
  for (const f of ['privacy', 'terms', 'refund']) { const s = fs.readFileSync(`public/${f}.html`, 'utf8'); assert.ok(s.includes('tanishksinghsolanki86@gmail.com'), f); assert.ok(!s.includes('[YOUR SUPPORT EMAIL]'), f); }
});
