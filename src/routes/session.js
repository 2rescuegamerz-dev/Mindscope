const crypto = require('crypto'), express = require('express');
const cfg = require('../config'), gateways = require('../services/payments'), { paymentEnvironment } = require('../utils/environment');
module.exports = ({ db, mailer }) => {
  const r = express.Router();
  const ev = db.prepare('INSERT INTO events(name,source,created_at) VALUES(?,?,?)');
  r.post('/visit', (req, res) => { ev.run('visit', String((req.body || {}).utm_source || '').slice(0, 40), Date.now()); res.json({ ok: true }); });
  r.get('/config', (req, res) => res.json({ pricePaise: cfg.PRICE_PAISE, interests: Object.keys(cfg.INTERESTS), total: cfg.TOTAL_QUESTIONS, devTools: cfg.devToolsOn(), contact: cfg.contact(),
    payments: { open: gateways.enabled().length > 0, gateways: gateways.enabled().map(id => ({ id, label: gateways.get(id).label })), default: gateways.defaultGateway(), environment: paymentEnvironment() }, emailEnabled: !!(mailer && mailer.enabled) }));
  r.post('/session', (req, res) => {
    const b = req.body || {}, age = Number(b.age);
    // Age rules: 5-17 need guardian consent, 18-100 do not, anything else is invalid.
    if (b.age === undefined || b.age === null || b.age === '' || !Number.isInteger(age) || age < 5 || age > 100)
      return res.status(400).json({ error: 'Please enter a valid age between 5 and 100.' });
    if (age < 18 && b.consent !== true)
      return res.status(400).json({ error: 'A parent or guardian must approve before a person under 18 takes this. Please tick the approval box.' });
    const lang = b.lang === 'hi' ? 'hi' : 'en';
    const interests = (Array.isArray(b.interests) ? b.interests : []).filter(i => i in cfg.INTERESTS).slice(0, 30);
    const token = crypto.randomBytes(24).toString('hex');
    db.prepare('INSERT INTO sessions(token,age,lang,interests,consent,utm_source,utm_campaign,created_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(token, age, lang, JSON.stringify(interests), b.consent === true ? 1 : 0, String(b.utm_source || '').slice(0, 40), String(b.utm_campaign || '').slice(0, 60), Date.now());
    ev.run('start', String(b.utm_source || '').slice(0, 40), Date.now());
    res.json({ token });
  });
  return r;
};
