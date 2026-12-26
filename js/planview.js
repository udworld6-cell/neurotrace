// NeuroTrace — "My plan" view: create the 7-day plan, tick tasks, show progress.

import {
  PLAN_DAYS,
  PROFILE_CONFIG,
  allTaskKeys,
  generatePlan,
  planStats,
  setTaskDone,
  taskKey,
} from './plan.js';
import { planRetentionSvg, progressChartSvg } from './chart.js';
import { $, esc, formatDay, pct, toast, todayISO } from './ui.js';
import { saveState, state } from './state.js';

/** Create the plan from the saved result if needed. Returns null without a result. */
export function ensurePlan(force = false) {
  const r = state.results;
  if (!r || !r.prediction) return null;
  if (force || !state.plan) {
    const plan = generatePlan({
      profile: r.prediction.profile,
      decayRatePerDay: r.prediction.decayRatePerDay,
      span: r.span,
      startDate: todayISO(),
    });
    state.plan = plan;
    const valid = new Set(allTaskKeys(plan));
    const cleaned = {};
    for (const k of Object.keys(state.completed || {})) {
      if (state.completed[k] && valid.has(k)) cleaned[k] = true;
    }
    state.completed = cleaned;
    saveState();
  }
  return state.plan;
}

export function renderPlan() {
  const body = document.getElementById('plan-body');
  if (!state.results || !state.results.prediction) {
    body.innerHTML = `
      <div class="stage empty">
        <h2>Your plan starts with a 4-minute check</h2>
        <p class="muted">Take the three tests first. The model then chooses your study gaps and builds a 7-day plan that is saved on this device.</p>
        <a class="btn primary big" href="#/assess">Start the tests</a>
      </div>`;
    return;
  }
  const plan = ensurePlan();
  const stats = planStats(plan, state.completed);
  const today = todayISO();
  const firstItem = plan.items[0];

  const daysHtml = plan.days
    .map((d) => {
      const isToday = d.date === today;
      const tasks = [];
      for (const id of d.newItems) {
        const key = taskKey(d.day, 'new', id);
        const done = Boolean(state.completed[key]);
        tasks.push(
          `<label class="task new ${done ? 'done' : ''}"><input type="checkbox" data-key="${esc(key)}" ${
            done ? 'checked' : ''
          }><span>Learn Item ${id}</span></label>`
        );
      }
      for (const id of d.reviewItems) {
        const key = taskKey(d.day, 'review', id);
        const done = Boolean(state.completed[key]);
        tasks.push(
          `<label class="task review ${done ? 'done' : ''}"><input type="checkbox" data-key="${esc(key)}" ${
            done ? 'checked' : ''
          }><span>Review Item ${id}</span></label>`
        );
      }
      const meta = d.isRestDay
        ? 'Rest day'
        : `${d.totalItems} task${d.totalItems === 1 ? '' : 's'} · about ${d.estMinutes} min`;
      return `
        <article class="card day-card ${isToday ? 'today' : ''} ${d.isRestDay ? 'rest' : ''}">
          <div class="day-head">
            <h3>Day ${d.day} · ${esc(formatDay(d.date))} ${isToday ? '<span class="pill">Today</span>' : ''}</h3>
            <span class="day-meta">${meta}</span>
          </div>
          ${
            d.isRestDay
              ? '<p class="muted small" style="margin:0">Nothing scheduled. Let your memory rest.</p>'
              : `<div class="task-list">${tasks.join('')}</div>`
          }
        </article>`;
    })
    .join('');

  const intervalText = plan.intervals.map((n) => `${n} day${n === 1 ? '' : 's'}`).join(', ');

  body.innerHTML = `
    <p class="eyebrow">7-day spaced revision plan</p>
    <h1>${esc(plan.profileTitle)}</h1>
    <p class="lead">New items on day${plan.newDays.length > 1 ? 's' : ''} ${plan.newDays.join(', ')}. Each item comes back after ${esc(intervalText)}. Tick a task when you finish it — your progress is saved in this browser.</p>
    <p class="hint">
      <span class="en">“Item 1”, “Item 2” are placeholders. Map each one to a small topic from your own syllabus and write that topic on paper next to the number.</span>
      <span class="hi">“Item 1”, “Item 2” sirf placeholder hain. Har number ke saath apne syllabus ka ek chhota topic likh lein.</span>
    </p>

    <div class="summary-strip">
      <div class="stat"><div class="num">${plan.totalNewItems}</div><div class="lbl">New items</div></div>
      <div class="stat"><div class="num">${plan.totalReviews}</div><div class="lbl">Planned reviews</div></div>
      <div class="stat"><div class="num">${plan.totalMinutes}<span style="font-size:0.8rem"> min</span></div><div class="lbl">Total study time</div></div>
      <div class="stat"><div class="num">${pct(plan.retention24h)}</div><div class="lbl">Predicted 24 h recall</div></div>
    </div>

    <div class="card">
      <div class="big-progress">
        <div class="ring" style="--p:${stats.percent}"><span>${stats.percent}%</span></div>
        <div>
          <h3 style="margin-bottom:0.15rem">Progress across sessions</h3>
          <p class="muted small" style="margin:0">${stats.done} of ${stats.planned} tasks done since ${esc(formatDay(plan.startDate))}. Bars show planned tasks in grey and finished tasks in teal.</p>
        </div>
      </div>
      ${progressChartSvg(plan, state.completed)}
    </div>

    <div class="card chart-card">
      <h3>Why the gaps are spaced like this</h3>
      <p class="muted small">Predicted recall of one new item (learned on day ${firstItem.learnDay}) over the week. The dashed line shows what happens with no review. Each teal dot is a scheduled review, where recall is assumed to return to full strength. Reviews assume perfect recall — real life is messier.</p>
      ${planRetentionSvg({
        decayRatePerDay: plan.decayRatePerDay,
        learnDay: firstItem.learnDay,
        reviewDays: firstItem.reviewDays,
        days: PLAN_DAYS,
      })}
    </div>

    ${daysHtml}

    <div class="card">
      <h3>Study tips for your profile</h3>
      <ul style="margin:0.4rem 0 0; padding-left:1.2rem">
        ${PROFILE_CONFIG[plan.profile].tips.map((t) => `<li>${esc(t)}</li>`).join('')}
      </ul>
      <p class="muted small" style="margin:0.6rem 0 0">${esc(PROFILE_CONFIG[plan.profile].confidenceNote)}</p>
    </div>

    <div class="disclaimer">The plan is a study suggestion based on a synthetic-data model, not a prescription. If a day feels too heavy, do fewer items and keep the review days.</div>

    <div class="btn-row">
      <a class="btn ghost" href="#/result">Back to my result</a>
      <button class="btn ghost" id="plan-restart" type="button">Restart plan from today</button>
      <a class="btn ghost" href="#/assess">Retake the tests</a>
    </div>`;

  body.querySelectorAll('input[data-key]').forEach((cb) => {
    cb.addEventListener('change', () => {
      state.completed = setTaskDone(state.completed, cb.dataset.key, cb.checked);
      saveState();
      const y = window.scrollY;
      renderPlan();
      window.scrollTo(0, y);
    });
  });
  const restart = $('#plan-restart');
  if (restart) {
    restart.addEventListener('click', () => {
      if (confirm('Start a new 7-day plan from today? This clears your ticked tasks.')) {
        state.completed = {};
        ensurePlan(true);
        renderPlan();
        toast('New 7-day plan started from today.');
      }
    });
  }
}
