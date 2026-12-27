// Model parity tests: pure-JS inference must match the Python export.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FEATURES, PROFILE_IDS, predict, softmax, toVector } from '../js/model.js';

const model = JSON.parse(readFileSync(new URL('../model/model.json', import.meta.url), 'utf8'));
const reference = JSON.parse(
  readFileSync(new URL('./fixtures/reference.json', import.meta.url), 'utf8')
);
const TOL = reference.tolerance;

const base = {
  span: 5,
  stroop_interference_ms: 110,
  stroop_error_rate: 0.13,
  mean_stroop_rt_ms: 650,
  immediate_recall: 0.6,
  delayed_recall: 0.5,
  short_delay_drop: 0.1667,
};

test('model.json metadata matches the JS feature list and classes', () => {
  assert.deepEqual(model.features, FEATURES);
  assert.deepEqual(model.classes, PROFILE_IDS);
  assert.equal(model.scaler.mean.length, FEATURES.length);
  assert.equal(model.scaler.scale.length, FEATURES.length);
  assert.equal(model.classifier.coef.length, 3);
  for (const row of model.classifier.coef) assert.equal(row.length, FEATURES.length);
  assert.equal(model.classifier.intercept.length, 3);
  assert.equal(model.regressor.coef.length, FEATURES.length);
  assert.equal(typeof model.regressor.intercept, 'number');
  assert.equal(model.trained_on.synthetic, true);
  assert.equal(model.decay_clip.length, 2);
  assert.ok(model.decay_clip[0] < model.decay_clip[1]);
});

test('softmax returns a normalised distribution', () => {
  const p = softmax([1, 2, 3]);
  assert.ok(Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  assert.ok(p[2] > p[1] && p[1] > p[0]);
  assert.ok(Math.abs(p[0] - 0.09003057317038046) < 1e-12);
});

test('JS predictions match the Python reference on all fixture cases', () => {
  assert.ok(reference.cases.length >= 30, 'expected at least 30 parity cases');
  for (const [i, c] of reference.cases.entries()) {
    const out = predict(model, c.features);
    for (let k = 0; k < 3; k++) {
      assert.ok(
        Math.abs(out.logits[k] - c.logits[k]) < TOL,
        `case ${i}: logit ${k} differs by ${Math.abs(out.logits[k] - c.logits[k])}`
      );
      assert.ok(
        Math.abs(out.proba[k] - c.proba[k]) < TOL,
        `case ${i}: proba ${k} differs by ${Math.abs(out.proba[k] - c.proba[k])}`
      );
    }
    assert.equal(out.profile, c.profile, `case ${i}: profile differs`);
    assert.ok(Math.abs(out.confidence - c.confidence) < TOL, `case ${i}: confidence differs`);
    assert.ok(
      Math.abs(out.decayRatePerDay - c.decay_rate_per_day) < TOL,
      `case ${i}: decay differs by ${Math.abs(out.decayRatePerDay - c.decay_rate_per_day)}`
    );
  }
});

test('object input and array input give the same prediction', () => {
  const a = predict(model, base);
  const b = predict(model, FEATURES.map((f) => base[f]));
  assert.ok(Math.abs(a.decayRatePerDay - b.decayRatePerDay) < 1e-12);
  assert.equal(a.profile, b.profile);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(a.proba[i] - b.proba[i]) < 1e-12);
});

test('prediction output is coherent', () => {
  const out = predict(model, base);
  const sum = out.proba.reduce((x, y) => x + y, 0);
  assert.ok(Math.abs(sum - 1) < 1e-12);
  assert.equal(out.proba.length, 3);
  assert.ok(out.confidence >= 1 / 3 && out.confidence <= 1);
  assert.equal(out.confidence, Math.max(...out.proba));
  assert.equal(out.profile, PROFILE_IDS[out.proba.indexOf(out.confidence)]);
  assert.ok(out.decayRatePerDay >= model.decay_clip[0] && out.decayRatePerDay <= model.decay_clip[1]);
  assert.ok(
    Math.abs(out.retention24h - Math.exp(-out.decayRatePerDay)) < 1e-12,
    'retention24h should be exp(-k)'
  );
  assert.ok(Math.abs(out.retention7d - Math.exp(-7 * out.decayRatePerDay)) < 1e-12);
  assert.ok(out.retention24h > out.retention7d);
  assert.equal(Object.keys(out.probabilities).length, 3);
  assert.ok(Math.abs(out.probabilities.steady_mixed - out.proba[1]) < 1e-15);
});

test('input validation rejects bad feature vectors', () => {
  assert.throws(() => predict(model, { ...base, span: NaN }));
  assert.throws(() => predict(model, { ...base, span: undefined }));
  assert.throws(() => predict(model, { ...base, stroop_error_rate: 'abc' }));
  assert.throws(() => predict(model, [1, 2, 3]));
  assert.throws(() => toVector(null));
});

test('better memory features predict slower decay (sanity direction)', () => {
  const strong = predict(model, {
    span: 8,
    stroop_interference_ms: 30,
    stroop_error_rate: 0.02,
    mean_stroop_rt_ms: 450,
    immediate_recall: 0.9,
    delayed_recall: 0.9,
    short_delay_drop: 0,
  });
  const weak = predict(model, {
    span: 3,
    stroop_interference_ms: 300,
    stroop_error_rate: 0.4,
    mean_stroop_rt_ms: 1100,
    immediate_recall: 0.2,
    delayed_recall: 0.1,
    short_delay_drop: 0.5,
  });
  assert.ok(strong.decayRatePerDay < weak.decayRatePerDay);
  assert.ok(strong.retention24h > weak.retention24h);
  assert.equal(strong.profile, 'strong_short_term');
  assert.equal(weak.profile, 'needs_repetition');
});
