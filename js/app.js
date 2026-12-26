// NeuroTrace — UI controller: assessment flow, result, plan, model page.
// Plain ES modules, no framework, no build step.

import { loadModel, predict, PROFILE_IDS } from './model.js';
import {
  DELAY_SECONDS,
  RECALL_SECONDS,
  SPAN_MAX,
  SPAN_START,
  STROOP_COLORS,
  STUDY_SECONDS,
  TRIALS_PER_LENGTH,
  WORD_LIST,
  buildFeatures,
  createSpanSession,
  createStroopTrials,
  generateSequence,
  scoreRecall,
  sequencesMatch,
  summarizeStroop,
} from './scoring.js';
import {
  PLAN_DAYS,
  PROFILE_CONFIG,
  allTaskKeys,
  generatePlan,
  planStats,
  profileConfig,
  setTaskDone,
  taskKey,
} from './plan.js';
import { forgettingChartSvg, planRetentionSvg, progressChartSvg } from './chart.js';
import { runSelfTests } from './selftest.js';

// ---------------------------------------------------------------------------
// State and storage
// ---------------------------------------------------------------------------
const STORAGE_KEY = 'neurotrace.v1';
const VIEWS = ['home', 'assess', 'result', 'plan', 'why', 'model'];
const PROFILE_LABELS = {
  strong_short_term: 'Strong short-term',
  steady_mixed: 'Steady mixed',
  needs_repetition: 'Needs repetition',
};

function defaultState() {
  return { results: null, plan: null, completed: {}, settings: { hinglish: false } };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    const base = defaultState();
    return {
      ...base,
      ...parsed,
      completed: parsed.completed && typeof parsed.completed === 'object' ? parsed.completed : {},
      settings: { ...base.settings, ...(parsed.settings || {}) },
    };
  } catch (err) {
    return defaultState();
  }
}

let state = loadState();
function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    toast('Could not save on this device (storage blocked).');
  }
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (v) => `${Math.round(v * 100)}%`;

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDay(iso) {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${iso}T00:00:00Z`));
  } catch (err) {
    return iso;
  }
}

function formatDate(isoDateTime) {
  try {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(
      new Date(isoDateTime)
    );
  } catch (err) {
    return '';
  }
}

let toastTimer = null;
function toast(message) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 2600);
}

// ---------------------------------------------------------------------------
// Model loading
// ---------------------------------------------------------------------------
let model = null;
let modelError = null;
let modelPromise = null;

function initModel() {
  if (!modelPromise) {
    modelPromise = loadModel('./model/model.json')
      .then((m) => {
        model = m;
        modelError = null;
        if (currentView === 'model') renderModelPage();
        return m;
      })
      .catch((err) => {
        modelError = err;
        if (currentView === 'model') renderModelPage();
        throw err;
      });
  }
  return modelPromise;
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------
let currentView = 'home';

function currentRoute() {
  const h = location.hash.replace(/^#\/?/, '').split('?')[0];
  return VIEWS.includes(h) ? h : 'home';
}

function onRoute() {
  runId++;
  clearTimers();
  showView(currentRoute());
}

function showView(view) {
  currentView = view;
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
  if (view === 'why') renderWhy();
  if (view === 'model') renderModelPage();
}

function renderWhy() {
  // Static content lives in index.html; nothing to redraw.
}

// ---------------------------------------------------------------------------
// Timers for the assessment flow
// ---------------------------------------------------------------------------
let timers = [];
let runId = 0;
const session = {};

function wait(ms) {
  return new Promise((resolve) => {
    const id = setTimeout(resolve, ms);
    timers.push(id);
  });
}

function clearTimers() {
  for (const id of timers) clearTimeout(id);
  timers = [];
}

function newRun() {
  runId++;
  clearTimers();
  return runId;
}

function alive(run) {
  return run === runId && currentView === 'assess';
}

function assessBody() {
  return document.getElementById('assess-body');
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
// Assessment: intro and flow control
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
      <p>${esc(message)}</p>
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
  if (currentView !== 'assess') return;
  Object.assign(session, {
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
// Test 1: sequence recall
// ---------------------------------------------------------------------------
async function runSpan(run) {
  const s = createSpanSession();
  while (!s.done) {
    if (!alive(run)) return;
    const target = generateSequence(s.length);
    const lvlPct = Math.round(((s.length - SPAN_START) / (SPAN_MAX - SPAN_START + 1)) * 100);
    assessBody().innerHTML = `
      <div class="stage">
        <div class="stage-head">
          <span class="pill">Test 1 of 3 · Sequence recall</span>
          <span class="muted small">Length ${s.length} · try ${s.trialNumber} of ${TRIALS_PER_LENGTH}</span>
        </div>
        <div class="progress-line"><span style="width:${lvlPct}%"></span></div>
        <p class="stage-instruction">Watch the digits. Then type them back in the same order.</p>
        <div class="seq-display" id="seq-display" aria-live="polite">Ready…</div>
        <div id="seq-answer"></div>
      </div>`;
    const disp = $('#seq-display');
    await wait(750);
    if (!alive(run)) return;
    for (const ch of target) {
      disp.textContent = ch;
      disp.classList.remove('pop');
      void disp.offsetWidth;
      disp.classList.add('pop');
      await wait(760);
      if (!alive(run)) return;
      disp.textContent = '';
      await wait(220);
      if (!alive(run)) return;
    }
    disp.textContent = '?';
    const ans = $('#seq-answer');
    ans.innerHTML = `
      <form id="seq-form" autocomplete="off">
        <input id="seq-input" class="seq-input" type="text" inputmode="numeric" maxlength="12"
               aria-label="Type the digits you saw" placeholder="${target.length} digits">
        <button class="btn primary" type="submit">Check</button>
      </form>`;
    const input = $('#seq-input');
    input.focus();
    const typed = await new Promise((resolve) => {
      $('#seq-form').addEventListener('submit', (e) => {
        e.preventDefault();
        resolve(input.value);
      });
    });
    if (!alive(run)) return;
    const ok = sequencesMatch(typed, target);
    s.record(ok);
    disp.textContent = ok ? '✓' : target.split('').join(' ');
    disp.classList.remove('pop');
    disp.classList.add(ok ? 'good' : 'bad');
    ans.innerHTML = `<p class="feedback ${ok ? 'good' : 'bad'}">${
      ok ? 'Correct.' : `Not quite. The digits were ${target.split('').join(' ')}.`
    }</p>`;
    await wait(ok ? 750 : 1400);
  }
  if (!alive(run)) return;
  session.span = s.span();
  renderStroopIntro();
}

// ---------------------------------------------------------------------------
// Test 2: Stroop
// ---------------------------------------------------------------------------
function renderStroopIntro() {
  assessBody().innerHTML = `
    <div class="stage">
      <div class="stage-head">
        <span class="pill amber">Test 2 of 3 · Stroop colours</span>
        <span class="muted small">24 trials</span>
      </div>
      <h2>Name the ink colour, not the word</h2>
      <p>A colour word such as <strong>BLUE</strong> may be printed in red ink. In that case the right answer is <strong>Red</strong>.</p>
      <p>Tap the colour button that matches the <u>ink colour</u> as fast and as accurately as you can. The word and the ink agree on some trials and disagree on others.</p>
      <p class="hint">
        <span class="en">Keep your eyes on the word box. Answer with one thumb on the buttons.</span>
        <span class="hi">Aankhein word box par rakhein. Buttons ko ek thumb se dabayein.</span>
      </p>
      <div class="btn-row">
        <button class="btn primary big" id="stroop-start" type="button">Start test 2</button>
      </div>
    </div>`;
  $('#stroop-start').addEventListener('click', () => {
    const run = newRun();
    runStroop(run);
  });
}

async function runStroop(run) {
  const trials = createStroopTrials();
  const records = [];
  const colorLabel = (key) => STROOP_COLORS.find((c) => c.key === key).name;

  for (let i = 0; i < trials.length; i++) {
    if (!alive(run)) return;
    const t = trials[i];
    const ink = STROOP_COLORS.find((c) => c.key === t.ink);
    assessBody().innerHTML = `
      <div class="stage stroop-stage">
        <div class="stage-head">
          <span class="pill amber">Test 2 of 3 · Stroop colours</span>
          <span class="muted small">Trial ${i + 1} of ${trials.length}</span>
        </div>
        <div class="progress-line"><span style="width:${Math.round((i / trials.length) * 100)}%"></span></div>
        <div class="stroop-word-box"><div class="stroop-word" id="stroop-word"></div></div>
        <div class="stroop-buttons">
          ${STROOP_COLORS.map(
            (c) =>
              `<button class="stroop-btn" type="button" data-stroop="${c.key}"><span class="swatch" style="background:${c.hex}"></span>${c.name}</button>`
          ).join('')}
        </div>
        <p class="stroop-feedback" id="stroop-feedback" aria-live="polite"></p>
      </div>`;
    const wordEl = $('#stroop-word');
    const fb = $('#stroop-feedback');
    await wait(300);
    if (!alive(run)) return;
    wordEl.textContent = colorLabel(t.word);
    wordEl.style.color = ink.hex;
    const shownAt = performance.now();
    const choice = await new Promise((resolve) => {
      document.querySelectorAll('[data-stroop]').forEach((btn) => {
        btn.addEventListener('click', () => resolve({ key: btn.dataset.stroop, at: performance.now() }), {
          once: true,
        });
      });
    });
    if (!alive(run)) return;
    const correct = choice.key === t.ink;
    records.push({ congruent: t.congruent, correct, rtMs: choice.at - shownAt });
    wordEl.textContent = correct ? '✓' : `✗ ${ink.name}`;
    wordEl.style.color = correct ? '#15803d' : '#b91c1c';
    fb.className = `stroop-feedback ${correct ? 'good' : 'bad'}`;
    fb.textContent = correct ? 'Correct' : `The ink was ${ink.name}, not ${colorLabel(t.word)}.`;
    await wait(correct ? 300 : 750);
  }
  if (!alive(run)) return;
  session.stroop = summarizeStroop(records);
  renderWordsIntro();
}

// ---------------------------------------------------------------------------
// Test 3: word recall
// ---------------------------------------------------------------------------
function renderWordsIntro() {
  assessBody().innerHTML = `
    <div class="stage">
      <div class="stage-head">
        <span class="pill">Test 3 of 3 · Word recall</span>
        <span class="muted small">3 short steps</span>
      </div>
      <h2>Remember a short list of words</h2>
      <ol class="steps">
        <li>Study 10 words for ${STUDY_SECONDS} seconds.</li>
        <li>Type as many as you can remember (${RECALL_SECONDS} s).</li>
        <li>Count backwards by 7 for ${DELAY_SECONDS} s, then type the words again (${RECALL_SECONDS} s).</li>
      </ol>
      <p class="hint">
        <span class="en">Spelling does not need to be perfect for the order, but type the words as whole words. Do not write during the study phase.</span>
        <span class="hi">Study phase mein kuch likhein nahi. Words ko poora type karein, order koi bhi ho.</span>
      </p>
      <div class="btn-row">
        <button class="btn primary big" id="words-start" type="button">Start test 3</button>
      </div>
    </div>`;
  $('#words-start').addEventListener('click', () => {
    const run = newRun();
    runWords(run);
  });
}

function renderStudy(run) {
  assessBody().innerHTML = `
    <div class="stage">
      <div class="stage-head">
        <span class="pill">Test 3 of 3 · Study</span>
        <span class="muted small">Memorise these words</span>
      </div>
      <p class="stage-instruction">Study these 10 words. You will be asked to recall them next.</p>
      <div class="word-grid">
        ${WORD_LIST.map((w) => `<div class="word-chip">${esc(w)}</div>`).join('')}
      </div>
      <p class="muted small">Time left: <span class="countdown" id="study-countdown">${STUDY_SECONDS}</span> s</p>
      <div class="timer-bar" id="study-bar"><span style="width:100%"></span></div>
    </div>`;
}

/**
 * Free-recall input phase with a visible countdown. Resolves with the text.
 */
function recallPhase(run, { pill, title, instruction, seconds }) {
  assessBody().innerHTML = `
    <div class="stage">
      <div class="stage-head">
        <span class="pill">${pill}</span>
        <span class="muted small">Time left: <span class="countdown" id="recall-countdown">${seconds}</span> s</span>
      </div>
      <h2>${title}</h2>
      <p class="stage-instruction">${instruction}</p>
      <div class="timer-bar" id="recall-bar"><span style="width:100%"></span></div>
      <form id="recall-form">
        <textarea id="recall-input" class="recall-box" autocapitalize="off" autocomplete="off" spellcheck="false"
          placeholder="Type the words you remember, separated by spaces or commas"></textarea>
        <div class="btn-row">
          <button class="btn primary big" id="recall-done" type="submit">Done</button>
        </div>
      </form>
    </div>`;
  const input = $('#recall-input');
  input.focus();

  return new Promise((resolve) => {
    let finished = false;
    let remaining = seconds;
    const bar = $('#recall-bar');
    const cd = $('#recall-countdown');
    const iv = setInterval(() => {
      if (!alive(run)) {
        clearInterval(iv);
        return;
      }
      remaining--;
      if (remaining <= 0) {
        remaining = 0;
        cd.textContent = '0';
        bar.firstElementChild.style.width = '0%';
        finish();
        return;
      }
      cd.textContent = String(remaining);
      bar.firstElementChild.style.width = `${(remaining / seconds) * 100}%`;
      bar.classList.toggle('low', remaining <= 5);
    }, 1000);

    function finish() {
      if (finished) return;
      finished = true;
      clearInterval(iv);
      resolve(input.value);
    }
    $('#recall-form').addEventListener('submit', (e) => {
      e.preventDefault();
      finish();
    });
  });
}

async function runWords(run) {
  renderStudy(run);
  for (let rem = STUDY_SECONDS; rem >= 1; rem--) {
    if (!alive(run)) return;
    const cd = $('#study-countdown');
    const bar = $('#study-bar');
    if (cd) cd.textContent = String(rem);
    if (bar) {
      bar.firstElementChild.style.width = `${(rem / STUDY_SECONDS) * 100}%`;
      bar.classList.toggle('low', rem <= 5);
    }
    await wait(1000);
  }
  if (!alive(run)) return;
  const studyEndAt = Date.now();

  // --- Immediate recall ---
  const immText = await recallPhase(run, {
    pill: 'Test 3 of 3 · Recall now',
    title: 'Which words do you remember?',
    instruction: 'Type every word you can remember from the list. Order does not matter.',
    seconds: RECALL_SECONDS,
  });
  if (!alive(run)) return;
  const immediate = scoreRecall(immText);
  session.immediate = immediate;

  assessBody().innerHTML = `
    <div class="stage">
      <div class="stage-head"><span class="pill">Test 3 of 3 · Immediate recall</span></div>
      <h2>You recalled ${immediate.hits} of ${immediate.total} words</h2>
      <div class="word-grid">
        ${WORD_LIST.map((w) =>
          immediate.matched.includes(w)
            ? `<div class="word-chip hit">${esc(w)}</div>`
            : `<div class="word-chip">${esc(w)}</div>`
        ).join('')}
      </div>
      <p class="muted small">Green = recalled. The words you missed are in grey. Next comes a short delay, then one more recall.</p>
      <div class="btn-row"><button class="btn primary big" id="after-immediate" type="button">Continue to the short delay</button></div>
    </div>`;
  await new Promise((resolve) => {
    $('#after-immediate').addEventListener('click', resolve, { once: true });
  });
  if (!alive(run)) return;

  // --- Distractor task (30 s of counting backwards by 7) ---
  await runDistractor(run);
  if (!alive(run)) return;
  const delayedStartAt = Date.now();

  // --- Delayed recall ---
  const delText = await recallPhase(run, {
    pill: 'Test 3 of 3 · Recall again',
    title: 'One more time: which words do you remember?',
    instruction: 'Type every word from the list that you can still remember.',
    seconds: RECALL_SECONDS,
  });
  if (!alive(run)) return;
  const delayed = scoreRecall(delText);
  session.delayed = delayed;
  session.delayMinutes = Math.max(0.1, (delayedStartAt - studyEndAt) / 60000);

  assessBody().innerHTML = `
    <div class="stage">
      <div class="stage-head"><span class="pill">Test 3 of 3 · Delayed recall</span></div>
      <h2>You recalled ${delayed.hits} of ${delayed.total} words after the delay</h2>
      <div class="word-grid">
        ${WORD_LIST.map((w) =>
          delayed.matched.includes(w)
            ? `<div class="word-chip hit">${esc(w)}</div>`
            : immediate.matched.includes(w)
            ? `<div class="word-chip missed">${esc(w)}</div>`
            : `<div class="word-chip">${esc(w)}</div>`
        ).join('')}
      </div>
      <div class="btn-row"><button class="btn primary big" id="finish-tests" type="button">See my learner profile</button></div>
    </div>`;
  await new Promise((resolve) => {
    $('#finish-tests').addEventListener('click', resolve, { once: true });
  });
  if (!alive(run)) return;
  finishAssessment();
}

async function runDistractor(run) {
  let current = 500 + Math.floor(Math.random() * 400);
  assessBody().innerHTML = `
    <div class="stage">
      <div class="stage-head">
        <span class="pill grey">Short delay · keep your brain busy</span>
        <span class="muted small">Time left: <span class="countdown" id="distract-countdown">${DELAY_SECONDS}</span> s</span>
      </div>
      <h2>Count backwards by 7</h2>
      <p>This keeps your brain busy so the words cannot just sit in short-term memory. The maths does not count towards your result.</p>
      <div class="timer-bar" id="distract-bar"><span style="width:100%"></span></div>
      <div class="math-question" id="math-q">${current} − 7 = ?</div>
      <form class="math-form" id="math-form" autocomplete="off">
        <input id="math-input" type="text" inputmode="numeric" maxlength="4" aria-label="Your answer" placeholder="Answer">
        <button class="btn primary" type="submit">Check</button>
      </form>
      <p class="feedback" id="math-feedback" aria-live="polite"></p>
    </div>`;
  const input = $('#math-input');
  input.focus();
  $('#math-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = input.value.trim();
    const val = Number(raw);
    const expected = current - 7;
    const fb = $('#math-feedback');
    if (raw === '' || !Number.isFinite(val)) {
      fb.className = 'feedback info';
      fb.textContent = 'Type a number first.';
      return;
    }
    if (val === expected) {
      fb.className = 'feedback good';
      fb.textContent = '✓ Correct';
    } else {
      fb.className = 'feedback bad';
      fb.textContent = `✗ The answer was ${expected}`;
    }
    current = expected;
    $('#math-q').textContent = `${current} − 7 = ?`;
    input.value = '';
    input.focus();
  });
  for (let rem = DELAY_SECONDS; rem >= 1; rem--) {
    if (!alive(run)) return;
    const cd = $('#distract-countdown');
    const bar = $('#distract-bar');
    if (cd) cd.textContent = String(rem);
    if (bar) {
      bar.firstElementChild.style.width = `${(rem / DELAY_SECONDS) * 100}%`;
      bar.classList.toggle('low', rem <= 5);
    }
    await wait(1000);
  }
}
