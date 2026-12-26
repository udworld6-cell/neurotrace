// NeuroTrace — test tasks, scoring and forgetting-curve helpers.
// Pure functions with no DOM access, so they can be unit-tested in Node.

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, rng = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

export function mean(values) {
  if (!values.length) return null;
  let s = 0;
  for (const v of values) s += v;
  return s / values.length;
}

// ---------------------------------------------------------------------------
// 1. Sequence recall (working-memory span)
// ---------------------------------------------------------------------------
export const SPAN_START = 3;
export const SPAN_MAX = 9;
export const TRIALS_PER_LENGTH = 2;
const SPAN_DIGITS = [2, 3, 4, 5, 6, 7, 8, 9];

/** Make a random digit string. No digit repeats within the last two places. */
export function generateSequence(length, rng = Math.random) {
  const out = [];
  for (let i = 0; i < length; i++) {
    let d = 0;
    for (let guard = 0; guard < 60; guard++) {
      d = SPAN_DIGITS[Math.floor(rng() * SPAN_DIGITS.length)];
      if (i >= 1 && d === out[i - 1]) continue;
      if (i >= 2 && d === out[i - 1] && out[i - 1] === out[i - 2]) continue;
      break;
    }
    out.push(d);
  }
  return out.join('');
}

export function normalizeSequence(text) {
  return String(text == null ? '' : text).replace(/[^0-9a-zA-Z]/g, '');
}

export function sequencesMatch(input, target) {
  return normalizeSequence(input) === normalizeSequence(target);
}

/**
 * Adaptive span session: two trials per length, start at 3.
 * Move up one length when at least one of the two trials is correct.
 * Stop when both trials at a length are wrong, or at SPAN_MAX.
 */
export function createSpanSession() {
  const trials = [];
  let length = SPAN_START;
  let trialInLevel = 0;
  let passedThisLevel = false;
  let done = false;

  return {
    get done() {
      return done;
    },
    get length() {
      return length;
    },
    get trialNumber() {
      return trialInLevel + 1;
    },
    get trials() {
      return trials.slice();
    },
    record(correct) {
      if (done) throw new Error('Span session already finished');
      const ok = Boolean(correct);
      trials.push({ length, correct: ok });
      if (ok) passedThisLevel = true;
      trialInLevel++;
      if (trialInLevel >= TRIALS_PER_LENGTH) {
        if (passedThisLevel && length < SPAN_MAX) {
          length++;
          trialInLevel = 0;
          passedThisLevel = false;
        } else {
          done = true;
        }
      }
      return done;
    },
    span() {
      return computeSpan(trials);
    },
  };
}

/**
 * Span = longest sequence length with at least one correct recall.
 * If the user misses both trials at the first length, span = SPAN_START - 1.
 */
export function computeSpan(trials) {
  let best = 0;
  for (const t of trials) {
    if (t.correct && t.length > best) best = t.length;
  }
  return best > 0 ? best : SPAN_START - 1;
}

// ---------------------------------------------------------------------------
// 2. Stroop task
// ---------------------------------------------------------------------------
// Ink colours are dark enough to read on a white background.
export const STROOP_COLORS = [
  { key: 'red', name: 'RED', hex: '#d7263d' },
  { key: 'green', name: 'GREEN', hex: '#0f8a4a' },
  { key: 'blue', name: 'BLUE', hex: '#1d4ed8' },
  { key: 'yellow', name: 'YELLOW', hex: '#a86b00' },
];

export const STROOP_CONGRUENT_TRIALS = 8;
export const STROOP_INCONGRUENT_TRIALS = 16;
export const MIN_VALID_RT_MS = 150;
export const MAX_VALID_RT_MS = 5000;

// Fallbacks for the model when a user has no valid trials of a kind.
// Values are the training-set means in data/synthetic_dataset.csv.
export const FALLBACK_INTERFERENCE_MS = 108;
export const FALLBACK_ERROR_RATE = 0.18;
export const FALLBACK_MEAN_RT_MS = 656;

/** Build a shuffled trial list: congruent and incongruent trials. */
export function createStroopTrials({
  congruent = STROOP_CONGRUENT_TRIALS,
  incongruent = STROOP_INCONGRUENT_TRIALS,
  rng = Math.random,
} = {}) {
  const trials = [];
  const n = STROOP_COLORS.length;
  for (let i = 0; i < congruent; i++) {
    const c = STROOP_COLORS[i % n];
    trials.push({ word: c.key, ink: c.key, congruent: true });
  }
  for (let i = 0; i < incongruent; i++) {
    const w = Math.floor(rng() * n);
    let k = Math.floor(rng() * (n - 1));
    if (k >= w) k++;
    trials.push({ word: STROOP_COLORS[w].key, ink: STROOP_COLORS[k].key, congruent: false });
  }
  return shuffle(trials, rng);
}

/**
 * Summarise Stroop responses.
 * records: [{congruent:boolean, correct:boolean, rtMs:number}]
 * RT means use correct trials with MIN_VALID_RT_MS <= rt <= MAX_VALID_RT_MS only.
 */
export function summarizeStroop(records) {
  const valid = records.filter(
    (r) => r.correct && Number.isFinite(r.rtMs) && r.rtMs >= MIN_VALID_RT_MS && r.rtMs <= MAX_VALID_RT_MS
  );
  const congRts = valid.filter((r) => r.congruent).map((r) => r.rtMs);
  const incRts = valid.filter((r) => !r.congruent).map((r) => r.rtMs);
  const meanCong = mean(congRts);
  const meanInc = mean(incRts);
  const meanRt = mean(valid.map((r) => r.rtMs));

  const incTrials = records.filter((r) => !r.congruent);
  const incErrors = incTrials.filter((r) => !r.correct).length;
  const allErrors = records.filter((r) => !r.correct).length;

  const hasInterference = meanCong !== null && meanInc !== null;
  const interference = hasInterference ? meanInc - meanCong : null;

  return {
    nTrials: records.length,
    nCorrect: records.filter((r) => r.correct).length,
    nValidRts: valid.length,
    meanRtCongruentMs: meanCong,
    meanRtIncongruentMs: meanInc,
    interferenceMs: interference,
    usedFallbackInterference: !hasInterference,
    stroopInterferenceMs: hasInterference ? interference : FALLBACK_INTERFERENCE_MS,
    errorRateIncongruent: incTrials.length ? incErrors / incTrials.length : 1,
    usedFallbackErrorRate: incTrials.length === 0,
    overallErrorRate: records.length ? allErrors / records.length : 0,
    meanRtMs: meanRt !== null ? meanRt : FALLBACK_MEAN_RT_MS,
    usedFallbackMeanRt: meanRt === null,
  };
}

// ---------------------------------------------------------------------------
// 3. Word recall and forgetting
// ---------------------------------------------------------------------------
export const WORD_LIST = ['apple', 'river', 'chair', 'cloud', 'bread', 'shoe', 'lamp', 'tiger', 'boat', 'candle'];
export const STUDY_SECONDS = 15;
export const RECALL_SECONDS = 30;
export const DELAY_SECONDS = 30;

/** Split free-recall text into lowercase word tokens. */
export function parseRecallInput(text) {
  return String(text == null ? '' : text)
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
}

/** Score free recall: exact word matches, order does not matter. */
export function scoreRecall(input, words = WORD_LIST) {
  const target = words.map((w) => w.toLowerCase());
  const targetSet = new Set(target);
  const tokens = parseRecallInput(input);
  const said = new Set(tokens.filter((t) => targetSet.has(t)));
  const matched = target.filter((w) => said.has(w));
  const missed = target.filter((w) => !said.has(w));
  const intrusions = [...new Set(tokens.filter((t) => !targetSet.has(t)))];
  return {
    hits: matched.length,
    total: target.length,
    fraction: matched.length / target.length,
    matched,
    missed,
    intrusions,
  };
}

/** Drop in recall from immediate to delayed test (0..1). 0 if nothing was recalled at first. */
export function shortDelayDrop(immediateFraction, delayedFraction) {
  if (!(immediateFraction > 0)) return 0;
  return clamp(1 - delayedFraction / immediateFraction, 0, 1);
}

// ---------------------------------------------------------------------------
// 4. Forgetting curve helpers
// ---------------------------------------------------------------------------
/** Ebbinghaus reference parameter S (hours) from Murre & Dros (2015) fit: R = exp(-t/S). */
export const EBBINGHAUS_S_HOURS = 1.84;

/** Retention after t days with daily decay rate k: R = exp(-k * t). */
export function retention(tDays, k) {
  return Math.exp(-k * tDays);
}

/** Ebbinghaus reference curve: retention after tHours. */
export function ebbinghausReference(tHours) {
  return Math.exp(-tHours / EBBINGHAUS_S_HOURS);
}

/**
 * Rough per-day decay rate implied by two recalls separated by delayDays.
 * Returns null when it cannot be computed (no immediate recall or no delayed recall).
 * This is shown in the UI for information only; the model does not use it.
 */
export function measuredDecayK(immediateFraction, delayedFraction, delayDays) {
  if (!(immediateFraction > 0) || !(delayedFraction > 0) || !(delayDays > 0)) return null;
  const k = -Math.log(delayedFraction / immediateFraction) / delayDays;
  return Number.isFinite(k) ? k : null;
}

// ---------------------------------------------------------------------------
// 5. Feature vector for the model
// ---------------------------------------------------------------------------
export const FEATURE_NAMES = [
  'span',
  'stroop_interference_ms',
  'stroop_error_rate',
  'mean_stroop_rt_ms',
  'immediate_recall',
  'delayed_recall',
  'short_delay_drop',
];

/**
 * Build the model input (object keyed by FEATURE_NAMES) from raw test results.
 * summary: {span, stroop, immediateRecall (0..1), delayedRecall (0..1)}
 */
export function buildFeatures({ span, stroop, immediateRecall, delayedRecall }) {
  return {
    span,
    stroop_interference_ms: stroop.stroopInterferenceMs,
    stroop_error_rate: stroop.errorRateIncongruent,
    mean_stroop_rt_ms: stroop.meanRtMs,
    immediate_recall: immediateRecall,
    delayed_recall: delayedRecall,
    short_delay_drop: shortDelayDrop(immediateRecall, delayedRecall),
  };
}
