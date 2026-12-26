// NeuroTrace — finish the assessment (features -> model -> saved result) and
// render the result view.

import { PROFILE_IDS, predict } from './model.js';
import { buildFeatures } from './scoring.js';
import { profileConfig } from './plan.js';
import { forgettingChartSvg } from './chart.js';
import { $, esc, formatDate, pct } from './ui.js';
import { saveState, state } from './state.js';
import { PROFILE_LABELS, assessBody, restartAssess, rt } from './runtime.js';
import { ensurePlan } from './planview.js';

export function finishAssessment() {
  const m = rt.session;
  if (!rt.model || !m.span || !m.stroop || !m.immediate || !m.delayed) {
    assessBody().innerHTML = `
      <div class="stage">
        <h2>Something went wrong</h2>
        <p>The model or the test data was not ready. Please run the tests again.</p>
        <div class="btn-row"><button class="btn primary" id="assess-retry2" type="button">Try again</button></div>
      </div>`;
    $('#assess-retry2').addEventListener('click', restartAssess);
    return;
  }
  const features = buildFeatures({
    span: m.span,
    stroop: m.stroop,
    immediateRecall: m.immediate.fraction,
    delayedRecall: m.delayed.fraction,
  });
  const prediction = predict(rt.model, features);
  state.results = {
    completedAt: new Date().toISOString(),
    span: m.span,
    features,
    prediction,
    stroop: {
      nTrials: m.stroop.nTrials,
      nCorrect: m.stroop.nCorrect,
      meanRtCongruentMs: m.stroop.meanRtCongruentMs,
      meanRtIncongruentMs: m.stroop.meanRtIncongruentMs,
      interferenceMs: m.stroop.interferenceMs,
      usedFallbackInterference: m.stroop.usedFallbackInterference,
      errorRateIncongruent: m.stroop.errorRateIncongruent,
      meanRtMs: m.stroop.meanRtMs,
      usedFallbackMeanRt: m.stroop.usedFallbackMeanRt,
    },
    immediate: {
      hits: m.immediate.hits,
      total: m.immediate.total,
      fraction: m.immediate.fraction,
      matched: m.immediate.matched,
      missed: m.immediate.missed,
    },
    delayed: {
      hits: m.delayed.hits,
      total: m.delayed.total,
      fraction: m.delayed.fraction,
      matched: m.delayed.matched,
      missed: m.delayed.missed,
    },
    delayMinutes: Math.round(m.delayMinutes * 10) / 10,
  };
  // New results make the old plan stale.
  state.plan = null;
  state.completed = {};
  saveState();
  location.hash = '#/result';
}

export function renderResult() {
  const body = document.getElementById('result-body');
  const r = state.results;
  if (!r || !r.prediction || !r.features) {
    body.innerHTML = `
      <div class="stage empty">
        <h2>No result yet</h2>
        <p class="muted">Take the three short tests to see your learner profile and build a plan.</p>
        <a class="btn primary big" href="#/assess">Start the tests</a>
      </div>`;
    return;
  }
  const p = r.prediction;
  const f = r.features;
  const cfg = profileConfig(p.profile);
  const confidence = Math.round(p.confidence * 100);
  const stroop = r.stroop || {};

  const probRows = PROFILE_IDS.map((id, i) => {
    const value = p.proba[i];
    const dim = id !== p.profile ? 'dim' : '';
    return `<li class="${dim}"><span>${PROFILE_LABELS[id]}</span><span>${pct(value)}</span>
      <span class="bar"><span style="width:${Math.max(2, Math.round(value * 100))}%"></span></span></li>`;
  }).join('');

  const interferenceText =
    stroop.interferenceMs === null || stroop.interferenceMs === undefined
      ? 'Not enough correct trials. The model used the average value instead.'
      : `${Math.round(stroop.interferenceMs)} ms ${stroop.interferenceMs >= 0 ? 'slower' : 'faster'} on disagreeing trials`;

  body.innerHTML = `
    <p class="eyebrow">Your result · ${esc(formatDate(r.completedAt))}</p>
    <div class="card profile-card">
      <div class="profile-title">
        <h2 style="margin:0">${esc(cfg.title)}</h2>
        <span class="confidence-badge">${confidence}% confidence</span>
      </div>
      <p style="margin-top:0.5rem">${esc(cfg.tagline)}</p>
      <p class="muted small" style="margin-bottom:0.2rem">Model probabilities for the three learner profiles:</p>
      <ul class="prob-list">${probRows}</ul>
      <p class="small" style="margin-bottom:0">Predicted forgetting: about <strong>${pct(p.retention24h)}</strong> remembered after 1 day and <strong>${pct(p.retention7d)}</strong> after 7 days without review (decay rate k = ${p.decayRatePerDay.toFixed(2)} per day).</p>
    </div>

    <div class="card chart-card">
      <h3>Your forgetting curve</h3>
      <p class="muted small">Orange dots are the two recall scores you actually did today, ${Number(r.delayMinutes).toFixed(1)} minutes apart. The green line is the model's guess for the next 24 hours. The dashed line is Ebbinghaus's classic reference curve (R = e<sup>−t/1.84 h</sup>).</p>
      ${forgettingChartSvg({
        immediate: f.immediate_recall,
        delayed: f.delayed_recall,
        delayMinutes: r.delayMinutes,
        decayRatePerDay: p.decayRatePerDay,
      })}
      <p class="muted small" style="margin-bottom:0">A 4-minute test cannot measure tomorrow's memory. The 24-hour line is a prediction from synthetic training data, shown so you can see the idea.</p>
    </div>

    <div class="card">
      <h3>What the tests measured</h3>
      <div class="stat-grid">
        <div class="stat"><div class="num">${r.span}</div><div class="lbl">Memory span (digits)</div></div>
        <div class="stat"><div class="num">${Math.round(stroop.interferenceMs ?? f.stroop_interference_ms)}<span style="font-size:0.8rem"> ms</span></div><div class="lbl">Stroop interference</div></div>
        <div class="stat"><div class="num">${pct(stroop.errorRateIncongruent ?? f.stroop_error_rate)}</div><div class="lbl">Errors on hard trials</div></div>
        <div class="stat"><div class="num">${r.immediate.hits}/${r.immediate.total} → ${r.delayed.hits}/${r.delayed.total}</div><div class="lbl">Recall now → after delay</div></div>
      </div>
      <table class="kv" style="margin-top:0.7rem">
        <tbody>
          <tr><th>Sequence recall span</th><td>${r.span} digits (typical adult range is about 4 to 7; Cowan 2001 suggests about 4 chunks without rehearsal)</td></tr>
          <tr><th>Stroop: agreeing trials</th><td>${stroop.meanRtCongruentMs !== null && stroop.meanRtCongruentMs !== undefined ? Math.round(stroop.meanRtCongruentMs) + ' ms average' : 'no valid trials'}</td></tr>
          <tr><th>Stroop: disagreeing trials</th><td>${stroop.meanRtIncongruentMs !== null && stroop.meanRtIncongruentMs !== undefined ? Math.round(stroop.meanRtIncongruentMs) + ' ms average' : 'no valid trials'}</td></tr>
          <tr><th>Stroop interference</th><td>${esc(interferenceText)}</td></tr>
          <tr><th>Stroop errors on disagreeing trials</th><td>${pct(f.stroop_error_rate)}</td></tr>
          <tr><th>Words recalled right away</th><td>${r.immediate.hits} of ${r.immediate.total}</td></tr>
          <tr><th>Words recalled after the delay</th><td>${r.delayed.hits} of ${r.delayed.total} (delay was ${Number(r.delayMinutes).toFixed(1)} min)</td></tr>
          <tr><th>Short-delay drop</th><td>${pct(f.short_delay_drop)} of the words you first recalled were lost during the delay</td></tr>
        </tbody>
      </table>
    </div>

    <div class="disclaimer">
      <strong>Not a diagnosis.</strong> NeuroTrace is a study aid. This profile is a statistical guess from three short
      tests and a model trained on synthetic data. It says nothing about intelligence, learning disability or health.
      Sleep, stress, device speed and distractions can change your scores. If you are worried about learning or attention,
      talk to a parent, teacher or doctor.
    </div>

    <div class="btn-row">
      <button class="btn primary big" id="build-plan" type="button">Build my 7-day plan</button>
      <a class="btn ghost big" href="#/assess">Retake the tests</a>
    </div>`;

  $('#build-plan').addEventListener('click', () => {
    ensurePlan();
    location.hash = '#/plan';
  });
}
