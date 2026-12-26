// NeuroTrace — small dependency-free SVG charts (returned as HTML strings).

import { ebbinghausReference, retention } from './scoring.js';
import { itemRetentionNoReview, planStats } from './plan.js';

const W = 340;
const H = 220;
const PAD = { l: 42, r: 14, t: 16, b: 38 };
const PLOT_W = W - PAD.l - PAD.r;
const PLOT_H = H - PAD.t - PAD.b;

const r1 = (v) => Math.round(v * 10) / 10;

function axes(xTicks, xLabels, yLabel, xLabel) {
  let s = '';
  for (const yv of [0, 0.25, 0.5, 0.75, 1]) {
    const y = r1(PAD.t + PLOT_H * (1 - yv));
    s += `<line x1="${PAD.l}" y1="${y}" x2="${W - PAD.r}" y2="${y}" class="grid"/>`;
    s += `<text x="${PAD.l - 6}" y="${y + 3}" text-anchor="end" class="tick">${Math.round(yv * 100)}%</text>`;
  }
  for (let i = 0; i < xTicks.length; i++) {
    const x = r1(PAD.l + PLOT_W * xTicks[i]);
    s += `<line x1="${x}" y1="${PAD.t + PLOT_H}" x2="${x}" y2="${PAD.t + PLOT_H + 4}" class="axis"/>`;
    s += `<text x="${x}" y="${PAD.t + PLOT_H + 17}" text-anchor="middle" class="tick">${xLabels[i]}</text>`;
  }
  s += `<line x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${PAD.t + PLOT_H}" class="axis"/>`;
  s += `<line x1="${PAD.l}" y1="${PAD.t + PLOT_H}" x2="${W - PAD.r}" y2="${PAD.t + PLOT_H}" class="axis"/>`;
  s += `<text x="${PAD.l + PLOT_W / 2}" y="${H - 4}" text-anchor="middle" class="axis-label">${xLabel}</text>`;
  s += `<text x="11" y="${PAD.t + PLOT_H / 2}" text-anchor="middle" class="axis-label" transform="rotate(-90 11 ${PAD.t + PLOT_H / 2})">${yLabel}</text>`;
  return s;
}

function polyline(points, cls) {
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${r1(p[0])},${r1(p[1])}`).join(' ');
  return `<path d="${d}" class="${cls}"/>`;
}

function wrap(title, body) {
  return (
    `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}" class="chart">` +
    `<title>${title}</title>${body}</svg>`
  );
}

/**
 * Forgetting chart for the result page: 24-hour window.
 * Shows the Ebbinghaus reference curve, the user's model-predicted decay and
 * the two recall points actually measured in the test.
 */
export function forgettingChartSvg({ immediate, delayed, delayMinutes, decayRatePerDay }) {
  const xMap = (h) => PAD.l + PLOT_W * (h / 24);
  const yMap = (v) => PAD.t + PLOT_H * (1 - v);
  let body = axes(
    [0, 0.25, 0.5, 0.75, 1],
    ['0 h', '6 h', '12 h', '18 h', '24 h'],
    'Recall',
    'Time since learning'
  );

  const ref = [];
  const pred = [];
  for (let h = 0; h <= 24; h += 0.25) {
    ref.push([xMap(h), yMap(ebbinghausReference(h))]);
    pred.push([xMap(h), yMap(retention(h / 24, decayRatePerDay))]);
  }
  body += polyline(ref, 'line-ref');
  body += polyline(pred, 'line-pred');

  const dHours = Math.max(0, Number(delayMinutes) || 0) / 60;
  body += `<circle cx="${r1(xMap(0))}" cy="${r1(yMap(immediate))}" r="4.5" class="dot-user"/>`;
  body += `<circle cx="${r1(xMap(dHours))}" cy="${r1(yMap(delayed))}" r="4.5" class="dot-user"/>`;

  body += `<g class="legend">`;
  body += `<line x1="${PAD.l + 8}" y1="${PAD.t + 10}" x2="${PAD.l + 26}" y2="${PAD.t + 10}" class="line-pred"/>`;
  body += `<text x="${PAD.l + 31}" y="${PAD.t + 13}" class="tick">Your predicted curve</text>`;
  body += `<line x1="${PAD.l + 8}" y1="${PAD.t + 25}" x2="${PAD.l + 26}" y2="${PAD.t + 25}" class="line-ref"/>`;
  body += `<text x="${PAD.l + 31}" y="${PAD.t + 28}" class="tick">Ebbinghaus reference (1885)</text>`;
  body += `<circle cx="${PAD.l + 17}" cy="${PAD.t + 40}" r="3.5" class="dot-user"/>`;
  body += `<text x="${PAD.l + 31}" y="${PAD.t + 43}" class="tick">Your measured recall</text>`;
  body += `</g>`;
  return wrap('Forgetting curve: your measured recall and predicted decay over 24 hours', body);
}

/**
 * Plan chart: predicted retention of one item over the plan, with and without
 * the scheduled spaced reviews.
 */
export function planRetentionSvg({ decayRatePerDay, learnDay, reviewDays, days = 7 }) {
  const k = decayRatePerDay;
  const span = Math.max(1, days - learnDay);
  const xMap = (d) => PAD.l + PLOT_W * ((d - learnDay) / span);
  const yMap = (v) => PAD.t + PLOT_H * (1 - v);
  const xt = [];
  const xl = [];
  for (let d = learnDay; d <= days; d++) {
    xt.push((d - learnDay) / span);
    xl.push(`D${d}`);
  }
  let body = axes(xt, xl, 'Recall', 'Plan day');

  const noRev = [];
  const withRev = [];
  for (let d = learnDay; d <= days; d += 0.1) {
    const v1 = itemRetentionNoReview(learnDay, d, k);
    const v2 = (() => {
      let last = learnDay;
      for (const r of reviewDays) if (r <= d && r > last) last = r;
      return retention(d - last, k);
    })();
    noRev.push([xMap(d), yMap(v1)]);
    withRev.push([xMap(d), yMap(v2)]);
  }
  body += polyline(noRev, 'line-ref');
  body += polyline(withRev, 'line-pred');
  for (const r of reviewDays) {
    if (r < learnDay || r > days) continue;
    body += `<line x1="${r1(xMap(r))}" y1="${PAD.t}" x2="${r1(xMap(r))}" y2="${PAD.t + PLOT_H}" class="review-mark"/>`;
    body += `<circle cx="${r1(xMap(r))}" cy="${r1(yMap(1))}" r="4" class="dot-review"/>`;
  }
  body += `<g class="legend">`;
  body += `<line x1="${PAD.l + 8}" y1="${PAD.t + 10}" x2="${PAD.l + 26}" y2="${PAD.t + 10}" class="line-pred"/>`;
  body += `<text x="${PAD.l + 31}" y="${PAD.t + 13}" class="tick">With reviews</text>`;
  body += `<line x1="${PAD.l + 118}" y1="${PAD.t + 10}" x2="${PAD.l + 136}" y2="${PAD.t + 10}" class="line-ref"/>`;
  body += `<text x="${PAD.l + 141}" y="${PAD.t + 13}" class="tick">No review</text>`;
  body += `<circle cx="${PAD.l + 222}" cy="${PAD.t + 10}" r="4" class="dot-review"/>`;
  body += `<text x="${PAD.l + 231}" y="${PAD.t + 13}" class="tick">Review</text>`;
  body += `</g>`;
  return wrap('Predicted retention of an item with spaced reviews and without reviews', body);
}

/** Progress chart: planned tasks vs completed tasks per plan day. */
export function progressChartSvg(plan, completed = {}) {
  const stats = planStats(plan, completed);
  const maxPlanned = Math.max(1, ...stats.days.map((d) => d.planned));
  const baseY = PAD.t + PLOT_H;
  const slot = PLOT_W / stats.days.length;
  const barW = Math.min(26, slot * 0.55);
  const yMap = (v) => baseY - PLOT_H * (v / maxPlanned);

  let body = '';
  for (let v = 0; v <= maxPlanned; v++) {
    if (maxPlanned > 6 && v % 2 === 1) continue;
    const y = r1(yMap(v));
    body += `<line x1="${PAD.l}" y1="${y}" x2="${W - PAD.r}" y2="${y}" class="grid"/>`;
    body += `<text x="${PAD.l - 6}" y="${y + 3}" text-anchor="end" class="tick">${v}</text>`;
  }
  stats.days.forEach((d, i) => {
    const cx = PAD.l + slot * (i + 0.5);
    const x = cx - barW / 2;
    const yPlanned = r1(yMap(d.planned));
    const hPlanned = r1(baseY - yMap(d.planned));
    const hDone = r1(baseY - yMap(d.done));
    body += `<rect x="${r1(x)}" y="${yPlanned}" width="${r1(barW)}" height="${hPlanned}" rx="3" class="bar-plan"/>`;
    if (d.done > 0) {
      body += `<rect x="${r1(x)}" y="${r1(baseY - hDone)}" width="${r1(barW)}" height="${hDone}" rx="3" class="bar-done"/>`;
    }
    body += `<text x="${r1(cx)}" y="${baseY + 16}" text-anchor="middle" class="tick">D${d.day}</text>`;
  });
  body += `<line x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${baseY}" class="axis"/>`;
  body += `<line x1="${PAD.l}" y1="${baseY}" x2="${W - PAD.r}" y2="${baseY}" class="axis"/>`;
  body += `<text x="11" y="${PAD.t + PLOT_H / 2}" text-anchor="middle" class="axis-label" transform="rotate(-90 11 ${PAD.t + PLOT_H / 2})">Items</text>`;
  body += `<text x="${PAD.l + PLOT_W / 2}" y="${H - 6}" text-anchor="middle" class="axis-label">Plan day</text>`;
  body += `<g class="legend"><rect x="${PAD.l + 10}" y="${PAD.t + 2}" width="12" height="10" rx="2" class="bar-plan"/>`;
  body += `<text x="${PAD.l + 27}" y="${PAD.t + 11}" class="tick">Planned</text>`;
  body += `<rect x="${PAD.l + 84}" y="${PAD.t + 2}" width="12" height="10" rx="2" class="bar-done"/>`;
  body += `<text x="${PAD.l + 101}" y="${PAD.t + 11}" class="tick">Done</text></g>`;
  return wrap('Planned and completed plan items per day', body);
}
