// Scoring logic tests: sequence span, Stroop summary, word recall, curve helpers.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EBBINGHAUS_S_HOURS,
  FALLBACK_INTERFERENCE_MS,
  FALLBACK_MEAN_RT_MS,
  SPAN_MAX,
  SPAN_START,
  STROOP_COLORS,
  WORD_LIST,
  buildFeatures,
  computeSpan,
  createSpanSession,
  createStroopTrials,
  ebbinghausReference,
  generateSequence,
  measuredDecayK,
  mulberry32,
  normalizeSequence,
  parseRecallInput,
  retention,
  scoreRecall,
  sequencesMatch,
  shortDelayDrop,
  shuffle,
  summarizeStroop,
} from '../js/scoring.js';
import { FEATURE_NAMES } from '../js/scoring.js';

test('mulberry32 and shuffle are deterministic for a fixed seed', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  const seqA = [a(), a(), a()];
  const seqB = [b(), b(), b()];
  assert.deepEqual(seqA, seqB);
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
  const list = [1, 2, 3, 4, 5, 6, 7, 8];
  assert.deepEqual(shuffle(list, mulberry32(9)), shuffle(list, mulberry32(9)));
  assert.deepEqual(list, [1, 2, 3, 4, 5, 6, 7, 8], 'shuffle must not mutate the input');
});

test('generateSequence makes digit strings of the right length without repeats', () => {
  const rng = mulberry32(123);
  for (let len = 3; len <= 9; len++) {
    for (let i = 0; i < 20; i++) {
      const s = generateSequence(len, rng);
      assert.equal(s.length, len);
      assert.match(s, /^[2-9]+$/);
      for (let j = 1; j < s.length; j++) assert.notEqual(s[j], s[j - 1], 'no back-to-back repeats');
    }
  }
  assert.equal(generateSequence(5, mulberry32(7)), generateSequence(5, mulberry32(7)));
});

test('sequence comparison ignores spaces and punctuation', () => {
  assert.equal(normalizeSequence(' 4 7-2 '), '472');
  assert.ok(sequencesMatch('4 7 2', '472'));
  assert.ok(sequencesMatch('472', '472'));
  assert.ok(!sequencesMatch('472', '473'));
  assert.ok(!sequencesMatch('47', '472'));
  assert.ok(!sequencesMatch('', '4'));
});

test('span session: perfect run reaches SPAN_MAX and stops', () => {
  const s = createSpanSession();
  assert.equal(s.length, SPAN_START);
  let steps = 0;
  while (!s.done) {
    s.record(true);
    steps++;
    assert.ok(steps < 50, 'session must terminate');
  }
  assert.equal(steps, 2 * (SPAN_MAX - SPAN_START + 1));
  assert.equal(s.span(), SPAN_MAX);
  assert.throws(() => s.record(true), /finished/);
});

test('span session: one hit per level, then two misses', () => {
  const s = createSpanSession();
  // level 3: correct then wrong -> move up
  s.record(true);
  assert.equal(s.length, SPAN_START);
  assert.equal(s.trialNumber, 2);
  s.record(false);
  assert.equal(s.length, 4);
  assert.equal(s.trialNumber, 1);
  // level 4: wrong then correct -> move up
  s.record(false);
  s.record(true);
  assert.equal(s.length, 5);
  // level 5: both correct -> move up
  s.record(true);
  s.record(true);
  assert.equal(s.length, 6);
  // level 6: both wrong -> done
  s.record(false);
  assert.equal(s.done, false);
  s.record(false);
  assert.equal(s.done, true);
  assert.equal(s.span(), 5);
  assert.equal(s.trials.length, 8);
});

test('span session: failing both trials at the start gives the floor span', () => {
  const s = createSpanSession();
  s.record(false);
  assert.equal(s.done, false);
  s.record(false);
  assert.equal(s.done, true);
  assert.equal(s.span(), SPAN_START - 1);
  assert.equal(computeSpan([]), SPAN_START - 1);
  assert.equal(computeSpan([{ length: 3, correct: true }, { length: 4, correct: false }]), 3);
  assert.equal(
    computeSpan([
      { length: 3, correct: true },
      { length: 4, correct: false },
      { length: 4, correct: true },
      { length: 5, correct: false },
    ]),
    4
  );
});

test('Stroop trial list has the right mix and an inconsistent ink for incongruent trials', () => {
  const rng = mulberry32(2024);
  const trials = createStroopTrials({ rng });
  assert.equal(trials.length, 24);
  const cong = trials.filter((t) => t.congruent);
  const inc = trials.filter((t) => !t.congruent);
  assert.equal(cong.length, 8);
  assert.equal(inc.length, 16);
  const keys = new Set(STROOP_COLORS.map((c) => c.key));
  assert.equal(keys.size, 4);
  for (const t of cong) {
    assert.equal(t.word, t.ink);
    assert.ok(keys.has(t.word));
  }
  for (const t of inc) {
    assert.notEqual(t.word, t.ink);
    assert.ok(keys.has(t.word) && keys.has(t.ink));
  }
  assert.deepEqual(createStroopTrials({ rng: mulberry32(5) }), createStroopTrials({ rng: mulberry32(5) }));
});

test('summarizeStroop computes interference, error rates and filters bad RTs', () => {
  const records = [
    { congruent: true, correct: true, rtMs: 500 },
    { congruent: true, correct: true, rtMs: 600 },
    { congruent: true, correct: false, rtMs: 900 }, // error, ignored for RT
    { congruent: false, correct: true, rtMs: 700 },
    { congruent: false, correct: true, rtMs: 800 },
    { congruent: false, correct: true, rtMs: 60 }, // too fast, ignored for RT
    { congruent: false, correct: true, rtMs: 6000 }, // too slow, ignored for RT
    { congruent: false, correct: false, rtMs: 1000 }, // error
  ];
  const s = summarizeStroop(records);
  assert.equal(s.nTrials, 8);
  assert.equal(s.nCorrect, 6);
  assert.equal(s.nValidRts, 4);
  assert.equal(s.meanRtCongruentMs, 550);
  assert.equal(s.meanRtIncongruentMs, 750);
  assert.equal(s.interferenceMs, 200);
  assert.equal(s.stroopInterferenceMs, 200);
  assert.equal(s.usedFallbackInterference, false);
  assert.equal(s.errorRateIncongruent, 0.2); // 1 of 5 incongruent trials wrong
  assert.equal(s.meanRtMs, (500 + 600 + 700 + 800) / 4);
  assert.equal(s.usedFallbackMeanRt, false);
});

test('summarizeStroop falls back to training means when no valid trial exists', () => {
  const s = summarizeStroop([
    { congruent: false, correct: false, rtMs: 400 },
    { congruent: false, correct: false, rtMs: 400 },
  ]);
  assert.equal(s.interferenceMs, null);
  assert.equal(s.usedFallbackInterference, true);
  assert.equal(s.stroopInterferenceMs, FALLBACK_INTERFERENCE_MS);
  assert.equal(s.meanRtMs, FALLBACK_MEAN_RT_MS);
  assert.equal(s.usedFallbackMeanRt, true);
  assert.equal(s.errorRateIncongruent, 1);
  assert.equal(s.meanRtCongruentMs, null);

  const empty = summarizeStroop([]);
  assert.equal(empty.usedFallbackInterference, true);
  assert.equal(empty.usedFallbackErrorRate, true);
  assert.equal(empty.overallErrorRate, 0);
});

test('scoreRecall counts exact words, ignores order, case, punctuation and repeats', () => {
  const r = scoreRecall("Cloud, APPLE! apple river... bread candle shoe lamp tiger boat chair");
  assert.equal(WORD_LIST.length, 10);
  assert.equal(r.hits, 10);
  assert.equal(r.total, 10);
  assert.equal(r.fraction, 1);
  assert.deepEqual(r.missed, []);
  assert.deepEqual(r.intrusions, []);

  const partial = scoreRecall('apple river banana banana mountain chair');
  assert.equal(partial.hits, 3);
  assert.ok(Math.abs(partial.fraction - 0.3) < 1e-12);
  assert.deepEqual(partial.matched, ['apple', 'river', 'chair']);
  assert.equal(partial.missed.length, 7);
  assert.deepEqual(partial.intrusions.sort(), ['banana', 'mountain']);

  assert.equal(scoreRecall('').hits, 0);
  assert.equal(scoreRecall(null).fraction, 0);
  assert.equal(scoreRecall('   ').fraction, 0);
});

test('parseRecallInput tokenises on non-letters', () => {
  assert.deepEqual(parseRecallInput('Apple, river; boat\nlamp'), ['apple', 'river', 'boat', 'lamp']);
  assert.deepEqual(parseRecallInput(''), []);
});

test('shortDelayDrop handles edge cases and clamps to 0..1', () => {
  assert.equal(shortDelayDrop(0.6, 0.3), 0.5);
  assert.equal(shortDelayDrop(0.7, 0.7), 0);
  assert.equal(shortDelayDrop(0, 0), 0);
  assert.equal(shortDelayDrop(0, 0.5), 0);
  assert.equal(shortDelayDrop(0.2, 0.4), 0, 'delayed above immediate clamps to 0');
  assert.equal(shortDelayDrop(0.5, 0), 1);
});

test('forgetting curve helpers behave as specified', () => {
  assert.equal(retention(0, 0.4), 1);
  assert.ok(Math.abs(retention(1, 0.5) - Math.exp(-0.5)) < 1e-12);
  assert.ok(retention(7, 0.5) < retention(1, 0.5));
  assert.equal(EBBINGHAUS_S_HOURS, 1.84);
  assert.equal(ebbinghausReference(0), 1);
  assert.ok(Math.abs(ebbinghausReference(1.84) - Math.exp(-1)) < 1e-12);
  assert.ok(Math.abs(ebbinghausReference(24) - Math.exp(-24 / 1.84)) < 1e-12);
  // measured per-day rate from a 30-second delay
  const k = measuredDecayK(0.6, 0.54, 30 / 86400);
  assert.ok(Math.abs(k - (-Math.log(0.9) / (30 / 86400))) < 1e-9);
  assert.equal(measuredDecayK(0, 0, 1), null);
  assert.equal(measuredDecayK(0.5, 0, 1), null);
  assert.equal(measuredDecayK(0.5, 0.5, 0), null);
});

test('buildFeatures returns the seven model features in the right shape', () => {
  const stroop = summarizeStroop([
    { congruent: true, correct: true, rtMs: 500 },
    { congruent: false, correct: true, rtMs: 650 },
    { congruent: false, correct: true, rtMs: 700 },
  ]);
  const f = buildFeatures({ span: 6, stroop, immediateRecall: 0.7, delayedRecall: 0.6 });
  assert.deepEqual(Object.keys(f).sort(), [...FEATURE_NAMES].sort());
  assert.equal(f.span, 6);
  assert.equal(f.stroop_interference_ms, 175);
  assert.ok(Math.abs(f.stroop_error_rate) < 1e-12);
  assert.equal(f.mean_stroop_rt_ms, (500 + 650 + 700) / 3);
  assert.equal(f.immediate_recall, 0.7);
  assert.equal(f.delayed_recall, 0.6);
  assert.ok(Math.abs(f.short_delay_drop - (1 - 0.6 / 0.7)) < 1e-12);
});
