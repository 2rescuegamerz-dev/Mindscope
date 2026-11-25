// Deterministic per-session option shuffle so answer keys are not always "A".
const crypto = require('crypto');
function rng(seed) { // mulberry32 seeded from a hash
  let a = crypto.createHash('sha256').update(seed).digest().readUInt32LE(0);
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Returns array where result[shownIndex] = originalIndex
function order(token, qid, n) {
  const r = rng(token + ':' + qid), idx = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx;
}
module.exports = { order };
