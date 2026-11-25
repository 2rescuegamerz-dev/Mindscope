// Pure scoring logic. Also returns an ESTIMATED IQ range (heuristic, see config.IQ_MODEL).
// (original note follows)
// Pure scoring logic. Accuracy follows the spec (1 point each). Time is reported separately as a
// time-weighted indicator. NO IQ conversion: that needs norms and validation we do not have yet.
const cfg = require('../config');
const DOMAIN_LABEL = { logical: 'Logical reasoning', numerical: 'Numerical reasoning', visual: 'Visual-spatial reasoning', memory: 'Working memory', verbal: 'Verbal reasoning' };
const r1 = (x) => Math.round(x * 10) / 10;

// ratio = time used / time limit. 1.0 until half the limit, falling to minFactor at the limit.
function speedFactor(ratio) {
  const { fullCreditUntil, minFactor } = cfg.SPEED;
  const f = 1 - (ratio - fullCreditUntil) * ((1 - minFactor) / (1 - fullCreditUntil));
  return Math.max(minFactor, Math.min(1, f));
}

// answers: [{question_id, correct, elapsed_ms, timed_out}], bank: question objects
function score(answers, bank) {
  const byId = Object.fromEntries(bank.map(q => [q.id, q]));
  const domains = {}, details = [];
  let correctTotal = 0, weighted = 0, timeSum = 0, comp = 0, wsum = 0;
  const M = cfg.IQ_MODEL;
  for (const a of answers) {
    const q = byId[a.question_id]; if (!q) continue;
    const limit = cfg.TIME_LIMIT_SEC[q.difficulty], used = a.elapsed_ms / 1000;
    const factor = a.correct ? speedFactor(used / limit) : 0;
    const d = domains[q.domain] ||= { domain: q.domain, label: DOMAIN_LABEL[q.domain], correct: 0, total: 0, weighted: 0, time: 0 };
    d.total++; d.time += used; d.weighted += factor; if (a.correct) d.correct++;
    const w = M.diffWeight[q.difficulty]; wsum += w; comp += a.correct ? w * (1 - M.speedWeight + M.speedWeight * factor) : 0;
    correctTotal += a.correct ? 1 : 0; weighted += factor; timeSum += used;
    details.push({ id: q.id, domain: q.domain, difficulty: q.difficulty, correct: !!a.correct, timedOut: !!a.timed_out,
      timeSec: r1(used), limitSec: limit, speedFactor: r1(factor * 100) / 100 });
  }
  const n = answers.length || 1;
  const list = Object.values(domains).map(d => ({ ...d, percent: r1(d.correct / d.total * 100),
    timeWeightedPercent: r1(d.weighted / d.total * 100), avgTimeSec: r1(d.time / d.total) }));
  const rank = (a, b) => b.percent - a.percent || b.timeWeightedPercent - a.timeWeightedPercent;
  const sorted = [...list].sort(rank);
  const balanced = sorted.length > 1 && sorted[0].percent === sorted[sorted.length - 1].percent
    && sorted[0].timeWeightedPercent === sorted[sorted.length - 1].timeWeightedPercent;
  return {
    total: correctTotal, outOf: answers.length, percent: r1(correctTotal / n * 100),
    timeWeightedPercent: r1(weighted / n * 100), avgTimeSec: r1(timeSum / n),
    ability: wsum ? Math.round(comp / wsum * 1000) / 1000 : 0, iq: estimateIq(wsum ? comp / wsum : 0),
    domains: list, strongest: balanced ? null : sorted[0], weakest: balanced ? null : sorted[sorted.length - 1], details
  };
}

function estimateIq(composite) {
  const M = cfg.IQ_MODEL, iq = Math.max(M.min, Math.min(M.max, 100 + 15 * (composite - M.mean) / M.sd));
  if (iq < 70) return { label: 'Below 70', low: null, high: 70 };
  if (iq >= 140) return { label: '140+', low: 140, high: null };
  const low = Math.floor(iq / 10) * 10; return { label: `${low}–${low + 10}`, low, high: low + 10 };
}

// Rule-based field alignment from the user's chosen interests and domain performance. Not a prediction.
function fieldAlignment(domains, interests) {
  const pct = Object.fromEntries(domains.map(d => [d.domain, d.timeWeightedPercent]));
  const all = Object.entries(cfg.INTERESTS).map(([field, ds]) => ({
    field, alignment: r1(ds.reduce((s, k) => s + (pct[k] ?? 0), 0) / ds.length), chosen: interests.includes(field), basedOn: ds.map(k => DOMAIN_LABEL[k]) }));
  all.sort((a, b) => b.alignment - a.alignment);
  return { chosen: all.filter(f => f.chosen), topOverall: all.slice(0, 5) };
}

function summary(s) {
  if (!s.strongest) return `You answered ${s.total} of ${s.outOf} correctly with similar performance across all five areas in this assessment.`;
  return `Your strongest performance was in ${s.strongest.label.toLowerCase()} (${s.strongest.correct}/${s.strongest.total}). `
    + `${s.weakest.label} had the most room for improvement (${s.weakest.correct}/${s.weakest.total}).`;
}
module.exports = { estimateIq, score, speedFactor, fieldAlignment, summary, DOMAIN_LABEL };
