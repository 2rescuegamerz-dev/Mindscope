const test = require('node:test'), assert = require('node:assert');
const bank = require('../src/database/questionBank'), s = require('../src/engines/scoringEngine');
const mk = (f) => bank.map(q => f(q));

test('bank: 20 questions, 4 per domain, 5 per difficulty, valid keys', () => {
  assert.strictEqual(bank.length, 20);
  for (const d of ['logical','numerical','visual','memory','verbal']) assert.strictEqual(bank.filter(q => q.domain === d).length, 4);
  for (const k of [1,2,3,4]) assert.strictEqual(bank.filter(q => q.difficulty === k).length, 5);
  for (const q of bank) { assert.ok(q.correct >= 0 && q.correct < q.options.length, q.id); assert.ok(q.text.en && q.text.hi, q.id); }
});
test('perfect and fast = 20/20, 100%, time-weighted 100%', () => {
  const r = s.score(mk(q => ({ question_id: q.id, correct: 1, elapsed_ms: 3000, timed_out: 0 })), bank);
  assert.strictEqual(r.total, 20); assert.strictEqual(r.percent, 100); assert.strictEqual(r.timeWeightedPercent, 100);
  assert.strictEqual(r.strongest, null); // all equal -> balanced
});
test('slow correct answers keep accuracy but lower time-weighted score', () => {
  const r = s.score(mk(q => ({ question_id: q.id, correct: 1, elapsed_ms: 1000 * ({1:45,2:60,3:90,4:120}[q.difficulty]), timed_out: 0 })), bank);
  assert.strictEqual(r.percent, 100); assert.strictEqual(r.timeWeightedPercent, 50);
});
test('speed factor boundaries', () => {
  assert.strictEqual(s.speedFactor(0.2), 1); assert.strictEqual(s.speedFactor(0.5), 1);
  assert.strictEqual(s.speedFactor(1), 0.5); assert.strictEqual(s.speedFactor(3), 0.5);
});
test('wrong answers earn nothing; strongest/weakest found', () => {
  const r = s.score(mk(q => ({ question_id: q.id, correct: q.domain === 'numerical' ? 1 : q.domain === 'visual' ? 0 : (q.id.endsWith('1') ? 1 : 0), elapsed_ms: 10000, timed_out: 0 })), bank);
  assert.strictEqual(r.strongest.domain, 'numerical'); assert.strictEqual(r.weakest.domain, 'visual');
  assert.strictEqual(r.domains.find(d => d.domain === 'visual').percent, 0);
});

test('IQ range: bands are 10 wide, ordered by performance, speed matters a little', () => {
  const run = (f, ms) => s.score(mk(q => ({ question_id: q.id, correct: f(q), elapsed_ms: ms, timed_out: 0 })), bank).iq;
  const perfect = run(() => 1, 3000), slowPerfect = run(() => 1, 1e5), most = run(q => q.difficulty < 4 ? 1 : 0, 8000),
    some = run(q => q.difficulty < 3 ? 1 : 0, 8000), none = run(() => 0, 8000);
  assert.strictEqual(perfect.label, '130–140'); assert.strictEqual(none.label, 'Below 70');
  assert.ok(perfect.low > most.low && most.low > some.low && some.low > (none.low ?? 0));
  assert.ok(perfect.low >= slowPerfect.low, 'fast is never lower than slow');
  for (const r of [perfect, most, some]) assert.strictEqual(r.high - r.low, 10);
});
test('estimateIq edges', () => {
  assert.strictEqual(s.estimateIq(0).label, 'Below 70'); assert.strictEqual(s.estimateIq(1).label, '130–140');
  assert.strictEqual(s.estimateIq(0.5).label, '100–110');
});
