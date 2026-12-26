// NeuroTrace — pure-JavaScript inference for model/model.json.
// No dependencies, no network calls at prediction time (the loader fetches a
// local static file). Must match ml/train.py's export_predict() to < 1e-9.

export const FEATURES = [
  'span',
  'stroop_interference_ms',
  'stroop_error_rate',
  'mean_stroop_rt_ms',
  'immediate_recall',
  'delayed_recall',
  'short_delay_drop',
];

export const PROFILE_IDS = ['strong_short_term', 'steady_mixed', 'needs_repetition'];

export function softmax(logits) {
  const m = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - m));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((v) => v / sum);
}

/**
 * Turn an object keyed by FEATURES or an array in FEATURES order into an array.
 * Throws on missing or non-finite values so bad input never reaches the model.
 */
export function toVector(input) {
  const vec = Array.isArray(input)
    ? input.slice()
    : FEATURES.map((name) => (input ? input[name] : undefined));
  if (vec.length !== FEATURES.length) {
    throw new Error(`Expected ${FEATURES.length} features, got ${vec.length}`);
  }
  return vec.map((v, i) => {
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
    if (typeof n !== 'number' || !Number.isFinite(n)) {
      throw new Error(`Feature ${FEATURES[i]} is not a finite number`);
    }
    return n;
  });
}

/**
 * Run the exported model on one sample.
 * Returns class probabilities, the predicted profile, confidence and the
 * predicted decay rate k (per day) with retention at 24 h and 7 days.
 */
export function predict(model, input) {
  const x = toVector(input);
  const mean = model.scaler.mean;
  const scale = model.scaler.scale;
  if (mean.length !== FEATURES.length || scale.length !== FEATURES.length) {
    throw new Error('Model scaler does not match the feature list');
  }
  const xs = x.map((v, i) => (v - mean[i]) / scale[i]);

  const coef = model.classifier.coef;
  const intercept = model.classifier.intercept;
  const logits = coef.map(
    (row, c) => row.reduce((s, w, i) => s + w * xs[i], 0) + intercept[c]
  );
  const proba = softmax(logits);
  let best = 0;
  for (let c = 1; c < proba.length; c++) {
    if (proba[c] > proba[best]) best = c;
  }
  const classes = model.classes;

  const rcoef = model.regressor.coef;
  const rint = model.regressor.intercept;
  let decay = rcoef.reduce((s, w, i) => s + w * xs[i], 0) + rint;
  const [lo, hi] = model.decay_clip;
  decay = Math.min(hi, Math.max(lo, decay));

  return {
    features: x,
    logits,
    proba,
    probabilities: Object.fromEntries(classes.map((c, i) => [c, proba[i]])),
    profile: classes[best],
    confidence: proba[best],
    decayRatePerDay: decay,
    retention24h: Math.exp(-decay),
    retention7d: Math.exp(-decay * 7),
  };
}

/** Load model/model.json from a URL (default: relative to the site root). */
export async function loadModel(url = 'model/model.json') {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Could not load model (${res.status})`);
  return res.json();
}
