// NeuroTrace — 7-day spaced revision plan generator.
// Pure functions: input = learner profile, predicted decay rate, span, start date.

import { clamp, retention } from './scoring.js';

export const PLAN_DAYS = 7;

/**
 * Schedule rules per profile.
 *   newDays:    days on which new items are introduced (1-based)
 *   newPerDay:  [min, max] new items per session (before the span adjustment)
 *   spanOffset: added to the user's span to get new items per session
 *   intervals:  days after learning on which an item is reviewed
 */
export const PROFILE_CONFIG = {
  strong_short_term: {
    title: 'Strong short-term memory',
    tagline: 'You hold several items in mind and forget slowly. Wider gaps and more new material suit you.',
    schedule: { newDays: [1, 2, 3], newPerDay: [3, 5], spanOffset: 0, intervals: [2, 5] },
    tips: [
      'Study in bigger chunks: your working memory holds more at once.',
      'Keep gaps wide (2 and 5 days). Do not re-read on the same day.',
      'Use practice questions instead of re-reading to check what stayed.',
    ],
    confidenceNote: 'Your predicted 24-hour retention is high. You still need review, but less often.',
  },
  steady_mixed: {
    title: 'Steady mixed learner',
    tagline: 'Your memory is typical. Regular spaced reviews at 1, 3 and 6 days keep material alive.',
    schedule: { newDays: [1, 2, 3], newPerDay: [2, 4], spanOffset: -1, intervals: [1, 3, 6] },
    tips: [
      'Keep study chunks a little smaller than your maximum span.',
      'Review after 1 day, then 3 days, then 6 days.',
      'Mix topics in one session: it feels harder but sticks better.',
    ],
    confidenceNote: 'Your predicted decay is moderate. Consistent short reviews matter more than long sessions.',
  },
  needs_repetition: {
    title: 'Needs more repetition',
    tagline: 'Memory fades faster for you right now. Short, frequent reviews on days 1, 2 and 4 help most.',
    schedule: { newDays: [1, 3], newPerDay: [2, 3], spanOffset: -1, intervals: [1, 2, 4] },
    tips: [
      'Learn fewer new items per day and review them sooner.',
      'Review after 1 day, 2 days and 4 days. Short and often beats long and rare.',
      'Recall from memory before you look at your notes (active recall).',
      'Protect your attention during study: phone away, one task at a time.',
    ],
    confidenceNote: 'Your predicted decay is faster. The plan gives you more reviews in the first days.',
  },
};

export function profileConfig(profile) {
  const cfg = PROFILE_CONFIG[profile];
  if (!cfg) throw new Error(`Unknown profile: ${profile}`);
  return cfg;
}

/** Number of new items introduced per new-material session. */
export function newItemsPerDay(profile, span) {
  const { newPerDay, spanOffset } = profileConfig(profile).schedule;
  const s = Number.isFinite(span) ? span : 5;
  return clamp(Math.round(s + spanOffset), newPerDay[0], newPerDay[1]);
}

/** Format a Date or 'YYYY-MM-DD' as 'YYYY-MM-DD' in UTC. */
export function toISODate(value) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) throw new Error('Invalid start date');
  return d.toISOString().slice(0, 10);
}

/** Date string for a 1-based plan day. */
export function dateForDay(startDate, day) {
  const base = new Date(`${toISODate(startDate)}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + (day - 1));
  return base.toISOString().slice(0, 10);
}

/**
 * Generate the 7-day plan.
 *   profile: 'strong_short_term' | 'steady_mixed' | 'needs_repetition'
 *   decayRatePerDay: predicted k from the model (per day)
 *   span: working-memory span from the sequence task
 *   startDate: 'YYYY-MM-DD' or Date (day 1 = startDate)
 */
export function generatePlan({ profile, decayRatePerDay, span, startDate }) {
  const cfg = profileConfig(profile);
  const k = Number.isFinite(decayRatePerDay) ? decayRatePerDay : 0.3;
  if (startDate === undefined || startDate === null) {
    startDate = new Date().toISOString().slice(0, 10);
  }
  const start = toISODate(startDate);
  const perDay = newItemsPerDay(profile, span);
  const { newDays, intervals } = cfg.schedule;

  const items = [];
  const newItems = {};
  const reviewItems = {};
  for (let d = 1; d <= PLAN_DAYS; d++) {
    newItems[d] = [];
    reviewItems[d] = [];
  }

  let nextId = 1;
  for (const learnDay of newDays) {
    if (learnDay > PLAN_DAYS) continue;
    for (let i = 0; i < perDay; i++) {
      const id = nextId++;
      const reviewDays = intervals
        .map((gap) => learnDay + gap)
        .filter((d) => d > learnDay && d <= PLAN_DAYS);
      items.push({ id, label: `Item ${id}`, learnDay, reviewDays });
      newItems[learnDay].push(id);
      for (const rd of reviewDays) reviewItems[rd].push(id);
    }
  }

  const days = [];
  for (let d = 1; d <= PLAN_DAYS; d++) {
    const nNew = newItems[d].length;
    const nRev = reviewItems[d].length;
    const estMinutes = nNew + nRev === 0 ? 0 : Math.max(3, Math.round(nNew * 3 + nRev * 1.5));
    days.push({
      day: d,
      date: dateForDay(start, d),
      newItems: newItems[d],
      reviewItems: reviewItems[d],
      totalItems: nNew + nRev,
      estMinutes,
      isRestDay: nNew + nRev === 0,
    });
  }

  return {
    version: 1,
    profile,
    profileTitle: cfg.title,
    decayRatePerDay: k,
    retention24h: retention(1, k),
    span,
    startDate: start,
    daysPerWeek: PLAN_DAYS,
    newPerSession: perDay,
    intervals,
    newDays: newDays.slice(),
    items,
    days,
    totalNewItems: items.length,
    totalReviews: items.reduce((s, it) => s + it.reviewDays.length, 0),
    totalMinutes: days.reduce((s, d) => s + d.estMinutes, 0),
  };
}

/** Retention of one item on a given day, with reviews resetting memory to full strength. */
export function itemRetention(learnDay, reviewDays, day, k) {
  if (day < learnDay) return null;
  let last = learnDay;
  for (const r of reviewDays) {
    if (r <= day && r > last) last = r;
  }
  return retention(day - last, k);
}

/** Retention without any review: R(day - learnDay). */
export function itemRetentionNoReview(learnDay, day, k) {
  if (day < learnDay) return null;
  return retention(day - learnDay, k);
}

// ---------------------------------------------------------------------------
// Progress tracking
// ---------------------------------------------------------------------------
export function taskKey(day, type, itemId) {
  return `${day}:${type}:${itemId}`;
}

export function setTaskDone(completed, key, done) {
  const next = { ...(completed || {}) };
  if (done) next[key] = true;
  else delete next[key];
  return next;
}

/** Per-day planned vs completed counts, plus totals. */
export function planStats(plan, completed = {}) {
  const days = [];
  let planned = 0;
  let done = 0;
  for (const d of plan.days) {
    const keys = [
      ...d.newItems.map((id) => taskKey(d.day, 'new', id)),
      ...d.reviewItems.map((id) => taskKey(d.day, 'review', id)),
    ];
    const dayDone = keys.filter((k) => completed[k]).length;
    days.push({ day: d.day, planned: keys.length, done: dayDone });
    planned += keys.length;
    done += dayDone;
  }
  return {
    days,
    planned,
    done,
    percent: planned ? Math.round((done / planned) * 100) : 0,
  };
}

/** Keys of all tasks in the plan (used to prune stale progress entries). */
export function allTaskKeys(plan) {
  const keys = [];
  for (const d of plan.days) {
    for (const id of d.newItems) keys.push(taskKey(d.day, 'new', id));
    for (const id of d.reviewItems) keys.push(taskKey(d.day, 'review', id));
  }
  return keys;
}
