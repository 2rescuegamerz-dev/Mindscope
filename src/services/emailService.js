// Sends the results email. Nothing about the recipient is stored: the address is used once and discarded.
const nodemailer = require('nodemailer');
const FOOTER = 'MindScope shows an estimated IQ range for self-discovery. It is not a clinical IQ test.';
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function buildEmail(r) {
  const fields = (r.fields.chosen.length ? r.fields.chosen : r.fields.topOverall);
  const text = [`Your MindScope results`, ``, `Estimated IQ range: ${r.iq.label}`, `Score: ${r.total}/${r.outOf} (${r.percent}% accuracy)`, `Average time per question: ${r.avgTimeSec}s`, ``,
    r.summary, ``, `By area:`, ...r.domains.map(d => `- ${d.label}: ${d.correct}/${d.total} (${d.percent}%)`), ``, `Career fields to explore:`,
    ...fields.map(f => `- ${f.field} (${f.alignment}%)`), ``, FOOTER].join('\n');
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#0f172a">
    <h2 style="color:#1d4ed8">Your MindScope results</h2>
    <div style="border:1px solid #e2e8f0;border-radius:12px;padding:16px;text-align:center"><div style="color:#475569">Estimated IQ range</div>
      <div style="font-size:40px;font-weight:700;color:#1d4ed8">${esc(r.iq.label)}</div></div>
    <p>Score <b>${r.total}/${r.outOf}</b> · Accuracy <b>${r.percent}%</b> · Avg time <b>${r.avgTimeSec}s</b></p><p>${esc(r.summary)}</p>
    <h3>By area</h3><ul>${r.domains.map(d => `<li>${esc(d.label)}: ${d.correct}/${d.total} (${d.percent}%)</li>`).join('')}</ul>
    <h3>Career fields to explore</h3><ul>${fields.map(f => `<li>${esc(f.field)} (${f.alignment}%)</li>`).join('')}</ul>
    <p style="font-size:11px;color:#64748b">${esc(FOOTER)}</p></div>`;
  return { subject: 'Your MindScope results', text, html };
}

function createMailer() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;
  const from = MAIL_FROM || 'MindScope <no-reply@localhost>';
  if (SMTP_HOST) {
    const t = nodemailer.createTransport({ host: SMTP_HOST, port: Number(SMTP_PORT || 587), secure: Number(SMTP_PORT) === 465, auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined });
    return { enabled: true, send: (to, m) => t.sendMail({ from, to, ...m }) };
  }
  if (process.env.NODE_ENV !== 'production' && process.env.MAIL_MODE !== 'off')   // local testing: print instead of sending
    return { enabled: true, send: async (to, m) => console.log(`\n--- EMAIL (local test, NOT really sent) to ${to}\nSubject: ${m.subject}\n${m.text}\n---\n`) };
  return { enabled: false, send: async () => { throw new Error('Email not configured'); } };
}
module.exports = { buildEmail, createMailer };
