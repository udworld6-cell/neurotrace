// NeuroTrace — built-in self-test. Runs in the browser (Model page) and in Node
// (tests/selftest.test.mjs). Checks model parity, scoring rules and plan logic.

import { predict, softmax } from './model.js';
import * as S from './scoring.js';
import { generatePlan, planStats, taskKey } from './plan.js';

/**
 * @param {object} model  parsed model/model.json
 * @param {object} reference  parsed tests/fixtures/reference.json
 * @returns {{name: string, ok: boolean, detail: string}[]}
 */
export function runSelfTests(model, reference) {
  const results = [];
  const near = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;

  const check = (name, fn) => {
    try {
      const r = fn();
      if (typeof r === 'string') results.push({ name, ok: false, detail: r });
      else results.push({ name, ok: r === true, detail: r === true ? '' : 'check returned false' });
    } catch (err) {
      results.push({ name, ok: false, detail: String((err && err.message) || err) });
    }
  };

  check('softmax probabilities add up to 1', () => {
    const sum = softmax([1, 2, 3]).reduce((a, b) => a + b, 0);
    return near(sum, 1, 1e-12) || `sum was ${sum}`;
  });

  check('model.json features match the JavaScript feature list', () => {
    const a = model.features.join(',');
    const b = S.FEATURE_NAMES.join(',');
    return a === b || `model has ${a}, JS has ${b}`;
  });

  check('model.json classes match the JavaScript profile list', () => {
    const ok = model.classes.length === 3 && model.classes.join(',') === 'strong_short_term,steady_mixed,needs_repetition';
    return ok || `classes were ${model.classes.join(',')}`;
  });

  check(`JavaScript inference matches ${reference.cases.length} Python reference cases`, () => {
    const tol = reference.tolerance || 1e-9;
    let worst = 0;
    for (const [i, c] of reference.cases.entries()) {
      const out = predict(model, c.features);
      if (out.profile !== c.profile) return `case ${i}: profile ${out.profile} instead of ${c.profile}`;
      for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(out.proba[k] - c.proba[k]));
      worst = Math.max(worst, Math.abs(out.decayRatePerDay - c.decay_rate_per_day));
    }
    return worst < tol || `largest difference was ${worst}`;
  });

  check('prediction output has confidence and bounded decay', () => {
    const out = predict(model, {
      span: 5,
      stroop_interference_ms: 110,
      stroop_error_rate: 0.13,
      mean_stroop_rt_ms: 650,
      immediate_recall: 0.6,
      delayed_recall: 0.5,
      short_delay_drop: 0.1667,
    });
    const sum = out.proba.reduce((a, b) => a + b, 0);
    const [lo, hi] = model.decay_clip;
    const ok =
      near(sum, 1, 1e-12) &&
      out.confidence === Math.max(...out.proba) &&
      out.decayRatePerDay >= lo &&
      out.decayRatePerDay <= hi &&
      near(out.retention24h, Math.exp(-out.decayRatePerDay), 1e-12);
    return ok || 'inconsistent prediction output';
  });

  check('bad input features are rejected', () => {
    let threw = false;
    try {
      predict(model, { span: NaN });
    } catch (err) {
      threw = true;
    }
    return threw || 'predict accepted NaN input';
  });

  check('sequence comparison ignores spaces and punctuation', () => {
    return (
      S.sequencesMatch('4 7-2', '472') === true &&
      S.sequencesMatch('472', '473') === false &&
      S.normalizeSequence(' 4, 7; 2 ') === '472'
    ) || 'sequence comparison is wrong';
  });

  check('span session: failing twice at length 3 gives the floor span', () => {
    const s = S.createSpanSession();
    s.record(false);
    s.record(false);
    return (s.done && s.span() === S.SPAN_START - 1) || `got span ${s.span()}`;
  });

  check('span session: perfect run reaches the maximum span', () => {
    const s = S.createSpanSession();
    let guard = 0;
    while (!s.done && guard++ < 40) s.record(true);
    return (s.span() === S.SPAN_MAX && s.trials.length === 2 * (S.SPAN_MAX - S.SPAN_START + 1)) || `got span ${s.span()}`;
  });

  check('Stroop interference = mean incongruent RT − mean congruent RT', () => {
    const s = S.summarizeStroop([
      { congruent: true, correct: true, rtMs: 500 },
      { congruent: true, correct: true, rtMs: 600 },
      { congruent: false, correct: true, rtMs: 700 },
      { congruent: false, correct: true, rtMs: 800 },
      { congruent: false, correct: false, rtMs: 900 },
    ]);
    const ok = near(s.interferenceMs, 200, 1e-9) && s.meanRtCongruentMs === 550 && s.errorRateIncongruent === 1 / 3;
    return ok || `interference ${s.interferenceMs}, errors ${s.errorRateIncongruent}`;
  });

  check('Stroop falls back to training means when no valid trial exists', () => {
    const s = S.summarizeStroop([{ congruent: false, correct: false, rtMs: 400 }]);
    return (
      s.usedFallbackInterference && s.stroopInterferenceMs === S.FALLBACK_INTERFERENCE_MS && s.meanRtMs === S.FALLBACK_MEAN_RT_MS
    ) || 'fallback values are wrong';
  });

  check('word recall ignores order, case and punctuation', () => {
    const r = S.scoreRecall('CLOUD, apple; river apple banana');
    return (r.hits === 3 && r.intrusions.join(',') === 'banana' && r.total === 10) || JSON.stringify(r);
  });

  check('short-delay drop is 0.5 when half of the words are lost', () => {
    const ok = S.shortDelayDrop(0.6, 0.3) === 0.5 && S.shortDelayDrop(0, 0) === 0 && S.shortDelayDrop(0.5, 0) === 1;
    return ok || 'shortDelayDrop is wrong';
  });

  check('Ebbinghaus reference curve fits R = exp(−t / 1.84 h)', () => {
    const ok = near(S.ebbinghausReference(0), 1, 1e-12) && near(S.ebbinghausReference(1.84), Math.exp(-1), 1e-12);
    return ok || 'reference curve is wrong';
  });

  check('plan has 7 days and every review is after learning, within 7 days', () => {
    const plan = generatePlan({ profile: 'steady_mixed', decayRatePerDay: 0.3, span: 5, startDate: '2026-12-28' });
    const reviewsOk = plan.items.every((it) => it.reviewDays.every((d) => d > it.learnDay && d <= 7));
    const listed = plan.totalReviews === plan.items.reduce((s, it) => s + it.reviewDays.length, 0);
    return (plan.days.length === 7 && reviewsOk && listed && plan.totalNewItems === 12) || 'plan structure is wrong';
  });

  check('faster predicted forgetting gets tighter review gaps', () => {
    const strong = generatePlan({ profile: 'strong_short_term', decayRatePerDay: 0.1, span: 5, startDate: '2026-12-28' });
    const steady = generatePlan({ profile: 'steady_mixed', decayRatePerDay: 0.3, span: 5, startDate: '2026-12-28' });
    const needs = generatePlan({ profile: 'needs_repetition', decayRatePerDay: 0.5, span: 5, startDate: '2026-12-28' });
    const ok = strong.intervals[0] > steady.intervals[0] && steady.intervals[0] >= needs.intervals[0];
    return ok || `gaps: ${strong.intervals[0]}, ${steady.intervals[0]}, ${needs.intervals[0]}`;
  });

  check('progress tracking counts ticked tasks', () => {
    const plan = generatePlan({ profile: 'steady_mixed', decayRatePerDay: 0.3, span: 5, startDate: '2026-12-28' });
    const before = planStats(plan, {});
    const after = planStats(plan, { [taskKey(1, 'new', 1)]: true });
    const ok = before.done === 0 && before.percent === 0 && after.done === 1 && after.planned === plan.totalNewItems + plan.totalReviews;
    return ok || `before ${before.done}, after ${after.done}`;
  });

  return results;
}
