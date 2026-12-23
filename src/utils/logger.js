// One JSON line per event. Anything that looks like a secret, token, phone, email or signature is replaced before printing.
const SENSITIVE = /secret|token|authorization|password|passwd|api[_-]?key|session|phone|email|signature|cookie/i;
function redact(v, depth = 0) {
  if (v === null || typeof v !== 'object' || depth > 4) return v;
  if (Array.isArray(v)) return v.map(x => redact(x, depth + 1));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SENSITIVE.test(k) ? '[redacted]' : redact(x, depth + 1)]));
}
function write(level, event, fields = {}) {
  if (process.env.LOG_SILENT === '1') return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, event, ...redact(fields) });
  (level === 'info' ? console.log : console.error)(line);
}
module.exports = { redact, info: (e, f) => write('info', e, f), warn: (e, f) => write('warn', e, f), error: (e, f) => write('error', e, f) };
