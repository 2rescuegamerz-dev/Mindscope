const express = require('express');
const cfg = require('../config'), bank = require('../database/questionBank');
const { order } = require('../utils/shuffle'), scoring = require('../engines/scoringEngine');
module.exports = ({ db, auth, isPaid }) => {
  const r = express.Router();
  const need = (req, res, next) => isPaid(req.token) ? next() : res.status(402).json({ error: 'Payment required.' });
  r.use(auth); // questions are free to take; only /results is behind payment
  const answered = (t) => db.prepare('SELECT COUNT(*) n FROM answers WHERE session_token=?').get(t).n;
  const label = (o, lang) => typeof o === 'string' ? o : o[lang];
  const shown = (q, token, lang) => order(token, q.id, q.options.length).map(i => label(q.options[i], lang));
  const limitOf = (q) => cfg.TIME_LIMIT_SEC[q.difficulty];
  const remaining = (q, s) => Math.max(0, Math.round(limitOf(q) - (Date.now() - s.revealed_at) / 1000));

  function payload(q, s, token, index) {
    const base = { index, total: bank.length, id: q.id, domain: q.domain, text: q.text[s.lang], limitSec: limitOf(q) };
    if (q.memory && !s.revealed_at) return { ...base, stage: 'memorize', memory: { sequence: q.memory.sequence, displayMs: Math.round(q.memory.displayMs * cfg.MEMORY_SCALE) } };
    return { ...base, stage: 'answer', options: shown(q, token, s.lang), remainingSec: remaining(q, s) };
  }
  const session = (t) => db.prepare('SELECT * FROM sessions WHERE token=?').get(t);

  r.get('/state', (req, res) => res.json({ paid: isPaid(req.token), answered: answered(req.token), total: bank.length, completed: !!session(req.token).completed }));

  r.get('/next', (req, res) => {
    const n = answered(req.token); if (n >= bank.length) return res.json({ done: true });
    const q = bank[n]; let s = session(req.token);
    if (s.served_qid !== q.id) { // first time this question is served: start the clock server-side
      const now = Date.now();
      db.prepare('UPDATE sessions SET served_qid=?, served_at=?, revealed_at=? WHERE token=?').run(q.id, now, q.memory ? null : now, req.token);
      s = session(req.token);
    }
    res.json(payload(q, s, req.token, n));
  });

  // Memory questions: options only appear after the sequence display time has really elapsed (server-checked).
  r.post('/reveal', (req, res) => {
    const n = answered(req.token); if (n >= bank.length) return res.status(400).json({ error: 'Assessment finished.' });
    const q = bank[n], s = session(req.token);
    if (!q.memory || s.served_qid !== q.id) return res.status(400).json({ error: 'Nothing to reveal.' });
    if (!s.revealed_at) {
      const need = Math.round(q.memory.displayMs * cfg.MEMORY_SCALE), tol = Math.min(300, need * 0.1);
      if (Date.now() - s.served_at < need - tol) return res.status(425).json({ error: 'Sequence still displaying.' });
      db.prepare('UPDATE sessions SET revealed_at=? WHERE token=?').run(Date.now(), req.token);
    }
    res.json(payload(q, session(req.token), req.token, n));
  });

  r.post('/answer', (req, res) => {
    const n = answered(req.token); if (n >= bank.length) return res.status(400).json({ error: 'Assessment finished.' });
    const q = bank[n], s = session(req.token), { questionId, choice } = req.body || {};
    if (questionId !== q.id || s.served_qid !== q.id || !s.revealed_at) return res.status(409).json({ error: 'Unexpected question.' });
    const skipped = choice === null || choice === undefined;
    if (!skipped && !(Number.isInteger(choice) && choice >= 0 && choice < q.options.length)) return res.status(400).json({ error: 'Invalid choice.' });
    const elapsed = Math.min(Date.now() - s.revealed_at, limitOf(q) * 2000);
    const timedOut = skipped || elapsed > limitOf(q) * 1000 + cfg.LATE_GRACE_MS;
    const orig = skipped ? -1 : order(req.token, q.id, q.options.length)[choice];
    const correct = !timedOut && orig === q.correct ? 1 : 0;
    db.prepare('INSERT INTO answers(session_token,question_id,choice,correct,elapsed_ms,timed_out) VALUES(?,?,?,?,?,?)')
      .run(req.token, q.id, skipped ? null : choice, correct, elapsed, timedOut ? 1 : 0);
    const done = n + 1 >= bank.length;
    if (done && !s.completed) { db.prepare('UPDATE sessions SET completed=1 WHERE token=?').run(req.token); db.prepare('INSERT INTO events(name,source,created_at) VALUES(?,?,?)').run('complete', s.utm_source || '', Date.now()); }
    res.json({ answered: n + 1, done });
  });

  r.get('/results', need, (req, res) => {
    const s = session(req.token);
    if (answered(req.token) < bank.length) return res.status(409).json({ error: 'Finish all questions first.' });
    const rows = db.prepare('SELECT * FROM answers WHERE session_token=?').all(req.token);
    const result = scoring.score(rows, bank);
    const byId = Object.fromEntries(bank.map(q => [q.id, q]));
    result.details = result.details.map(d => { const q = byId[d.id], a = rows.find(x => x.question_id === d.id);
      const ord = order(req.token, q.id, q.options.length);
      return { ...d, question: q.text[s.lang], yourAnswer: a.choice === null ? null : label(q.options[ord[a.choice]], s.lang),
        correctAnswer: label(q.options[q.correct], s.lang), explanation: q.explanation }; });
    res.json({ ...result, summary: scoring.summary(result), fields: scoring.fieldAlignment(result.domains, JSON.parse(s.interests || '[]')) });
  });
  return r;
};
