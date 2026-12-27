// NeuroTrace — entry module: router, home, assessment intro, language toggle.
// The views live in small ES modules next to this file.

import { $, formatDate } from './ui.js';
import { saveState, state } from './state.js';
import { assessBody, clearTimers, initModel, newRun, rt } from './runtime.js';
import { runSpan } from './stages-memory.js';
import { renderResult } from './result.js';
import { renderPlan } from './planview.js';
import { renderModelPage } from './modelview.js';
import { WHY_HTML } from './why-content.js';
import { PROFILE_CONFIG } from './plan.js';

const VIEWS = ['home', 'assess', 'result', 'plan', 'why', 'model'];

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------
function currentRoute() {
  const h = location.hash.replace(/^#\/?/, '').split('?')[0];
  return VIEWS.includes(h) ? h : 'home';
}

function onRoute() {
  rt.runId++;
  clearTimers();
  showView(currentRoute());
}

function showView(view) {
  rt.view = view;
  for (const v of VIEWS) {
    const el = document.getElementById(`view-${v}`);
    if (el) el.hidden = v !== view;
  }
  document.querySelectorAll('[data-nav]').forEach((a) => {
    if (a.dataset.nav === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
  if (view === 'home') renderHome();
  if (view === 'assess') renderAssessIntro();
  if (view === 'result') renderResult();
  if (view === 'plan') renderPlan();
  if (view === 'model') renderModelPage();
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------
function renderHome() {
  const status = $('#home-status');
  const planBtn = $('#home-plan');
  if (state.results && state.results.prediction) {
    const title = PROFILE_CONFIG[state.results.prediction.profile]?.title || 'Learner';
    status.textContent = `Last check: ${formatDate(state.results.completedAt)} · ${title}. You can retake the tests any time.`;
  } else {
    status.textContent = '';
  }
  if (state.plan) {
    planBtn.hidden = false;
    planBtn.onclick = () => {
      location.hash = '#/plan';
    };
  } else {
    planBtn.hidden = true;
    planBtn.onclick = null;
  }
}

// ---------------------------------------------------------------------------
// Assessment: intro and start
// ---------------------------------------------------------------------------
function renderAssessIntro() {
  assessBody().innerHTML = `
    <div class="stage">
      <div class="stage-head">
        <span class="pill">Before you start</span>
        <span class="muted small">About 4 minutes · 3 tests</span>
      </div>
      <h2>Three short tests, then your revision plan</h2>
      <ul>
        <li><strong>1 · Sequence recall</strong> (~1 min): digits flash one by one. Type them back in order.</li>
        <li><strong>2 · Stroop colours</strong> (~1 min): a colour word appears in a different ink colour. Tap the <em>ink</em> colour.</li>
        <li><strong>3 · Word recall</strong> (~1.5 min): study 10 words, recall them, do a short maths distraction, recall again.</li>
      </ul>
      <p class="hint">
        <span class="en">Sit in a quiet place with the phone in front of you. There is nothing to pass or fail. Work at your normal speed.</span>
        <span class="hi">Shant jagah par baithein aur phone saamne rakhein. Yahan kuch pass ya fail nahi hota. Apni normal speed se kaam karein.</span>
      </p>
      <div class="disclaimer"><strong>Note:</strong> this is a study aid for revision planning. It is not a medical or psychological test and not a diagnosis.</div>
      <div class="btn-row">
        <button class="btn primary big" id="assess-start" type="button">Start test 1: sequence recall</button>
        ${state.results ? '<a class="btn ghost big" href="#/result">See my last result</a>' : ''}
      </div>
    </div>`;
  $('#assess-start').addEventListener('click', startAssessment);
}

function renderAssessError(message) {
  assessBody().innerHTML = `
    <div class="stage">
      <h2>Something went wrong</h2>
      <p>${String(message).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</p>
      <div class="btn-row">
        <button class="btn primary" id="assess-retry" type="button">Try again</button>
        <a class="btn ghost" href="#/home">Go home</a>
      </div>
    </div>`;
  $('#assess-retry').addEventListener('click', startAssessment);
}

async function startAssessment() {
  try {
    await initModel();
  } catch (err) {
    renderAssessError('The model file could not be loaded. Check your connection once, then reload.');
    return;
  }
  if (rt.view !== 'assess') return;
  Object.assign(rt.session, {
    span: null,
    stroop: null,
    immediate: null,
    delayed: null,
    delayMinutes: null,
  });
  const run = newRun();
  runSpan(run);
}

// ---------------------------------------------------------------------------
// Language toggle, service worker, startup
// ---------------------------------------------------------------------------
function applyLanguage() {
  const on = Boolean(state.settings.hinglish);
  document.body.classList.toggle('hinglish', on);
  const btn = $('#lang-toggle');
  if (btn) {
    btn.setAttribute('aria-pressed', String(on));
    btn.textContent = on ? 'Hinglish: on' : 'Hinglish: off';
  }
}

function init() {
  const whyEl = document.getElementById('view-why');
  if (whyEl && !whyEl.firstElementChild) whyEl.innerHTML = WHY_HTML;
  applyLanguage();
  const btn = $('#lang-toggle');
  if (btn) {
    btn.addEventListener('click', () => {
      state.settings.hinglish = !state.settings.hinglish;
      saveState();
      applyLanguage();
    });
  }
  window.addEventListener('hashchange', onRoute);
  initModel()
    .then(() => {
      if (rt.view === 'model') renderModelPage();
    })
    .catch(() => {});
  onRoute();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

init();
