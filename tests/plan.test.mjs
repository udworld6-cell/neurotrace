// Plan generation, progress tracking and chart smoke tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAN_DAYS,
  PROFILE_CONFIG,
  allTaskKeys,
  dateForDay,
  generatePlan,
  itemRetention,
  itemRetentionNoReview,
  newItemsPerDay,
  planStats,
  setTaskDone,
  taskKey,
  toISODate,
} from '../js/plan.js';
import { progressChartSvg, planRetentionSvg, forgettingChartSvg } from '../js/chart.js';

const START = '2026-12-28';
const profiles = Object.keys(PROFILE_CONFIG);

test('all three profiles generate a complete seven-day plan', () => {
  assert.deepEqual(profiles.sort(), ['needs_repetition', 'steady_mixed', 'strong_short_term']);
  for (const profile of profiles) {
    for (const span of [3, 5, 7, 9]) {
      const plan = generatePlan({ profile, decayRatePerDay: 0.3, span, startDate: START });
      assert.equal(plan.days.length, PLAN_DAYS);
      assert.equal(plan.profile, profile);
      assert.equal(plan.startDate, START);
      assert.equal(plan.items.length, plan.totalNewItems);
      assert.deepEqual(
        plan.days.map((d) => d.day),
        [1, 2, 3, 4, 5, 6, 7]
      );
      // dates are consecutive days
      for (let i = 0; i < PLAN_DAYS; i++) {
        assert.equal(plan.days[i].date, dateForDay(START, i + 1));
      }
      // item ids are unique and sequential
      plan.items.forEach((it, i) => assert.equal(it.id, i + 1));
      // each new item is scheduled once, on its learn day
      const nNew = plan.days.reduce((s, d) => s + d.newItems.length, 0);
      assert.equal(nNew, plan.items.length);
      for (const d of plan.days) {
        for (const id of d.newItems) {
          const it = plan.items.find((x) => x.id === id);
          assert.equal(it.learnDay, d.day);
        }
      }
      // reviews only happen after learning and inside the 7 days
      let reviewCount = 0;
      for (const d of plan.days) {
        for (const id of d.reviewItems) {
          const it = plan.items.find((x) => x.id === id);
          assert.ok(d.day > it.learnDay, 'review must be after learning');
          assert.ok(it.reviewDays.includes(d.day), 'review day must be listed on the item');
          assert.ok(d.day <= PLAN_DAYS);
          reviewCount++;
        }
      }
      assert.equal(reviewCount, plan.totalReviews);
      assert.equal(
        plan.totalReviews,
        plan.items.reduce((s, it) => s + it.reviewDays.length, 0)
      );
      // minutes: positive when there is work, 0 on rest days
      for (const d of plan.days) {
        if (d.totalItems === 0) {
          assert.equal(d.estMinutes, 0);
          assert.equal(d.isRestDay, true);
        } else {
          assert.ok(d.estMinutes >= 3);
          assert.equal(d.isRestDay, false);
          if (d.newItems.length > 0) assert.ok(d.estMinutes >= 3 * d.newItems.length);
        }
      }
      assert.equal(plan.totalMinutes, plan.days.reduce((s, d) => s + d.estMinutes, 0));
    }
  }
});

test('new items per session follow the span and the profile limits', () => {
  assert.equal(newItemsPerDay('strong_short_term', 9), 5);
  assert.equal(newItemsPerDay('strong_short_term', 3), 3);
  assert.equal(newItemsPerDay('steady_mixed', 5), 4);
  assert.equal(newItemsPerDay('steady_mixed', 3), 2);
  assert.equal(newItemsPerDay('needs_repetition', 8), 3);
  assert.equal(newItemsPerDay('needs_repetition', 3), 2);
  for (const profile of profiles) {
    for (const span of [1, 4, 6.2, 12]) {
      const n = newItemsPerDay(profile, span);
      const [lo, hi] = PROFILE_CONFIG[profile].schedule.newPerDay;
      assert.ok(n >= lo && n <= hi, `${profile} span ${span} -> ${n}`);
    }
  }
});

test('schedule rules match the profile table', () => {
  // needs_repetition: learn on days 1 and 3, reviews at +1, +2, +4
  const needs = generatePlan({ profile: 'needs_repetition', decayRatePerDay: 0.5, span: 5, startDate: START });
  assert.equal(needs.newPerSession, 3);
  const first = needs.items[0];
  assert.equal(first.learnDay, 1);
  assert.deepEqual(first.reviewDays, [2, 3, 5]);
  const day3Item = needs.items.find((it) => it.learnDay === 3);
  assert.deepEqual(day3Item.reviewDays, [4, 5, 7]);
  assert.equal(needs.days[6].newItems.length, 0);
  assert.ok(needs.days[6].reviewItems.length > 0, 'day 7 should still have reviews');

  // steady_mixed: learn on days 1-3, reviews at +1, +3, +6 (clipped at day 7)
  const steady = generatePlan({ profile: 'steady_mixed', decayRatePerDay: 0.3, span: 5, startDate: START });
  assert.equal(steady.newPerSession, 4);
  assert.equal(steady.totalNewItems, 12);
  assert.deepEqual(steady.items[0].reviewDays, [2, 4, 7]);
  const d2 = steady.items.find((it) => it.learnDay === 2);
  assert.deepEqual(d2.reviewDays, [3, 5]);

  // strong_short_term: learn on days 1-3, reviews at +2, +5 (clipped at day 7)
  const strong = generatePlan({ profile: 'strong_short_term', decayRatePerDay: 0.12, span: 7, startDate: START });
  assert.equal(strong.newPerSession, 5);
  assert.equal(strong.totalNewItems, 15);
  assert.deepEqual(strong.items[0].reviewDays, [3, 6]);
  assert.deepEqual(strong.items.find((it) => it.learnDay === 2).reviewDays, [4, 7]);
  assert.deepEqual(strong.items.find((it) => it.learnDay === 3).reviewDays, [5]);
});

test('strong memory gets wider gaps, faster forgetting gets tighter gaps', () => {
  const s = PROFILE_CONFIG.strong_short_term.schedule.intervals;
  const m = PROFILE_CONFIG.steady_mixed.schedule.intervals;
  const n = PROFILE_CONFIG.needs_repetition.schedule.intervals;
  assert.ok(s[0] > m[0] && m[0] >= n[0]);
  assert.ok(s[1] > m[1] && m[1] > n[1]);
  assert.ok(s[2] === undefined || s[2] > m[2]);
});

test('plan is deterministic and needs a known profile', () => {
  const a = generatePlan({ profile: 'steady_mixed', decayRatePerDay: 0.33, span: 5, startDate: START });
  const b = generatePlan({ profile: 'steady_mixed', decayRatePerDay: 0.33, span: 5, startDate: START });
  assert.deepEqual(a, b);
  assert.throws(() => generatePlan({ profile: 'unknown', decayRatePerDay: 0.3, span: 5, startDate: START }));
  assert.throws(() => toISODate('not a date'));
  assert.equal(toISODate('2026-12-28T10:00:00Z'), '2026-12-28');
  // month and year rollover
  assert.equal(dateForDay('2026-12-28', 5), '2027-01-01');
  assert.equal(dateForDay('2027-02-27', 2), '2027-02-28');
  assert.equal(dateForDay('2028-02-28', 2), '2028-02-29');
});

test('item retention drops between reviews and resets on a review day', () => {
  const k = 0.4;
  assert.equal(itemRetention(1, [3, 6], 0, k), null);
  assert.equal(itemRetentionNoReview(1, 0, k), null);
  assert.equal(itemRetention(1, [3, 6], 1, k), 1);
  assert.ok(Math.abs(itemRetention(1, [3, 6], 2, k) - Math.exp(-k)) < 1e-12);
  assert.ok(Math.abs(itemRetention(1, [3, 6], 3, k) - 1) < 1e-12);
  assert.ok(Math.abs(itemRetention(1, [3, 6], 4, k) - Math.exp(-k)) < 1e-12);
  assert.ok(Math.abs(itemRetention(1, [3, 6], 6, k) - 1) < 1e-12);
  assert.ok(Math.abs(itemRetention(1, [3, 6], 7, k) - Math.exp(-k)) < 1e-12);
  assert.ok(Math.abs(itemRetentionNoReview(1, 4, k) - Math.exp(-3 * k)) < 1e-12);
  // reviews never reduce retention
  for (let day = 1; day <= 7; day++) {
    assert.ok(itemRetention(1, [3, 6], day, k) >= itemRetentionNoReview(1, day, k) - 1e-12);
  }
});

test('progress tracking counts planned and completed tasks per day', () => {
  const plan = generatePlan({ profile: 'steady_mixed', decayRatePerDay: 0.3, span: 5, startDate: START });
  const stats0 = planStats(plan, {});
  assert.equal(stats0.done, 0);
  assert.equal(stats0.percent, 0);
  assert.equal(stats0.planned, plan.totalNewItems + plan.totalReviews);
  assert.equal(stats0.days.length, 7);

  const keys = allTaskKeys(plan);
  assert.equal(keys.length, stats0.planned);
  assert.equal(new Set(keys).size, keys.length, 'task keys are unique');

  let completed = {};
  // complete day 1 and day 2 fully
  for (const d of plan.days.slice(0, 2)) {
    for (const id of d.newItems) completed = setTaskDone(completed, taskKey(d.day, 'new', id), true);
    for (const id of d.reviewItems) completed = setTaskDone(completed, taskKey(d.day, 'review', id), true);
  }
  const stats2 = planStats(plan, completed);
  assert.equal(stats2.days[0].done, stats2.days[0].planned);
  assert.equal(stats2.days[1].done, stats2.days[1].planned);
  assert.equal(stats2.days[2].done, 0);
  assert.equal(stats2.done, stats2.days[0].planned + stats2.days[1].planned);
  assert.equal(stats2.percent, Math.round((stats2.done / stats2.planned) * 100));
  assert.ok(stats2.percent > 0 && stats2.percent < 100);

  const undone = setTaskDone(completed, keys[0], false);
  assert.equal(undone[keys[0]], undefined);
  assert.ok(completed[keys[0]] === true, 'setTaskDone must not mutate the input');
  assert.equal(planStats(plan, undone).done, stats2.done - 1);
});

test('charts render valid SVG strings', () => {
  const plan = generatePlan({ profile: 'steady_mixed', decayRatePerDay: 0.3, span: 5, startDate: START });
  const progress = progressChartSvg(plan, {});
  const item = plan.items[0];
  const retentionChart = planRetentionSvg({
    decayRatePerDay: 0.3,
    learnDay: item.learnDay,
    reviewDays: item.reviewDays,
  });
  const forgetting = forgettingChartSvg({
    immediate: 0.7,
    delayed: 0.6,
    delayMinutes: 1,
    decayRatePerDay: 0.3,
  });
  for (const svg of [progress, retentionChart, forgetting]) {
    assert.ok(svg.startsWith('<svg'));
    assert.ok(svg.endsWith('</svg>'));
    assert.ok(svg.includes('viewBox="0 0 340 220"'));
    assert.ok(!svg.includes('NaN'), 'chart must not contain NaN');
    assert.ok(!svg.includes('undefined'));
  }
  const done = { [taskKey(1, 'new', plan.days[0].newItems[0])]: true };
  assert.ok(progressChartSvg(plan, done).includes('bar-done'));
  assert.ok(forgetting.includes('dot-user'));
});
