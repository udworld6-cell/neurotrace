// Optional jsdom end-to-end smoke test for NeuroTrace (dev tool, needs `npm i jsdom`).
// Runs the real index.html + js/main.js through all three tests, result, plan and pages.
// Usage (jsdom is not a project dependency):
//   mkdir -p /tmp/nt-e2e && cd /tmp/nt-e2e && npm init -y && npm i jsdom
//   cp <repo>/tools/e2e-smoke.mjs /tmp/nt-e2e/e2e.mjs
//   NT_ROOT=<repo> node /tmp/nt-e2e/e2e.mjs
// Takes about 2.5 minutes (real timers).
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.env.NT_ROOT || process.cwd();
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost/index.html', pretendToBeVisual: true });
const { window } = dom;
const doc = window.document;
window.scrollTo = () => {};
window.confirm = () => true;

const define = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
define('window', window);
define('document', doc);
define('location', window.location);
define('localStorage', window.localStorage);
define('navigator', window.navigator);
define('confirm', () => true);
define('getComputedStyle', window.getComputedStyle.bind(window));
globalThis.fetch = async (url) => {
  const rel = String(url).replace(/^\.\//, '');
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(text), text: async () => text };
};

const errors = [];
process.on('unhandledRejection', (e) => errors.push('unhandledRejection: ' + ((e && e.stack) || e)));
window.addEventListener('error', (e) => errors.push('window error: ' + e.message));
dom.virtualConsole.on('jsdomError', (e) => {
  if (!/Not implemented/.test(e.message)) errors.push('jsdomError: ' + e.message);
});

const $ = (s) => doc.querySelector(s);
const $$ = (s) => [...doc.querySelectorAll(s)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    let v;
    try {
      v = fn();
    } catch (e) {
      v = null;
    }
    if (v) return v;
    await sleep(20);
  }
  throw new Error('Timed out waiting for: ' + label);
}
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const checks = [];
function check(name, cond, detail = '') {
  checks.push({ name, ok: !!cond, detail });
  log(cond ? 'PASS' : 'FAIL', name, detail);
}

await import(pathToFileURL(path.join(ROOT, 'js/main.js')).href);
await sleep(300);

// ---------- Home ----------
check('home view visible on load', !$('#view-home').hidden);
check('hero title rendered', $('#view-home h1').textContent.includes('memory'));
$('#home-start').click();
await waitFor(() => !$('#view-assess').hidden && $('#assess-start'), 5000, 'assess intro');
check('assess intro visible after CTA', $('#assess-body').textContent.includes('Three short tests'));

// language toggle
$('#lang-toggle').click();
check('hinglish toggle adds body class', doc.body.classList.contains('hinglish'));
check('hinglish toggle updates label', $('#lang-toggle').textContent === 'Hinglish: on');
$('#lang-toggle').click();
check('hinglish toggle removes class', !doc.body.classList.contains('hinglish'));

// ---------- Test 1: sequence ----------
$('#assess-start').click();
await waitFor(() => $('#seq-display'), 5000, 'seq display');
log('sequence test started');

let target = '';
let last = '';
const seqStart = Date.now();
while (!(Date.now() - seqStart > 120000)) {
  if ($('#stroop-start')) break;
  const disp = $('#seq-display');
  const input = $('#seq-input');
  if (!disp) {
    await sleep(20);
    continue;
  }
  if (input) {
    const len = target.length;
    const ok = len <= 5;
    if (len >= 3) check('captured a ' + len + '-digit sequence', true, target);
    input.value = ok ? target : '0'.repeat(len);
    const before = target;
    target = '';
    last = '';
    $('#seq-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    log('answered', before, ok ? 'correct' : 'wrong');
    await sleep(150);
    continue;
  }
  const t = disp.textContent;
  if (/^[2-9]$/.test(t) && t !== last) {
    target += t;
    last = t;
  }
  if (t === '') last = '';
  await sleep(15);
}
check('sequence test finished and stroop intro appeared', !!$('#stroop-start'));
log('span run took', Math.round((Date.now() - seqStart) / 1000), 's');

// ---------- Test 2: Stroop ----------
const inkMap = {
  'rgb(215, 38, 61)': 'red',
  'rgb(15, 138, 74)': 'green',
  'rgb(29, 78, 216)': 'blue',
  'rgb(168, 107, 0)': 'yellow',
};
$('#stroop-start').click();
await waitFor(() => $('#stroop-word'), 5000, 'stroop word');
log('stroop started');
const stroopStart = Date.now();
let stroopCount = 0;
while (!(Date.now() - stroopStart > 120000)) {
  if ($('#words-start')) break;
  const w = $('#stroop-word');
  if (!w || !w.textContent) {
    await sleep(10);
    continue;
  }
  const txt = w.textContent;
  const key = inkMap[w.style.color] || w.style.color;
  if (txt === '✓' || txt.startsWith('✗')) {
    await sleep(10);
    continue;
  }
  let answer = key;
  if (stroopCount < 3) answer = key === 'yellow' ? 'blue' : 'yellow';
  stroopCount++;
  await sleep(150);
  const btn = doc.querySelector(`[data-stroop="${answer}"]`);
  if (btn && $('#stroop-word') === w && w.textContent === txt) btn.click();
  await sleep(15);
}
check('stroop finished and words intro appeared', !!$('#words-start'));
log('stroop answered', stroopCount, 'trials in', Math.round((Date.now() - stroopStart) / 1000), 's');

// ---------- Test 3: words ----------
$('#words-start').click();
await waitFor(() => $('#study-countdown'), 5000, 'study stage');
check('study stage shows 10 words', $$('.word-chip').length === 10);
log('studying...');
const tWords = Date.now();
await waitFor(() => $('#recall-input'), 25000, 'immediate recall input');
log('immediate recall after', Math.round((Date.now() - tWords) / 1000), 's');
$('#recall-input').value = 'apple river chair cloud bread lamp';
$('#recall-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await waitFor(() => $('#after-immediate'), 5000, 'immediate feedback');
check('immediate feedback shows 6 of 10', $('#assess-body').textContent.includes('6 of 10'));
check('immediate matched words highlighted', $$('.word-chip.hit').length === 6);
log('immediate recall recorded; delay stage next');
$('#after-immediate').click();
await waitFor(() => $('#math-input'), 5000, 'distractor');
const mathQ = $('#math-q').textContent;
const startNum = parseInt(mathQ, 10);
$('#math-input').value = String(startNum - 7);
$('#math-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
check('distractor accepts a correct answer', $('#math-feedback').textContent.includes('Correct'));
check('distractor moves to next question', $('#math-q').textContent.startsWith(String(startNum - 7)));
log('waiting for distractor to finish...');
await waitFor(
  () => $('#recall-input') && $('#recall-input').closest('.stage').textContent.includes('One more time'),
  45000,
  'delayed recall input'
);
log('delayed recall stage reached');
$('#recall-input').value = 'apple river cloud';
$('#recall-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
await waitFor(() => $('#finish-tests'), 5000, 'delayed feedback');
check('delayed feedback shows 3 of 10', $('#assess-body').textContent.includes('3 of 10'));
$('#finish-tests').click();
await waitFor(() => window.location.hash === '#/result' && !$('#view-result').hidden, 5000, 'result view');
check('navigated to result view', window.location.hash === '#/result');

// ---------- Result ----------
const resultText = $('#result-body').textContent;
check(
  'result shows a profile title',
  resultText.includes('Strong short-term memory') ||
    resultText.includes('Steady mixed learner') ||
    resultText.includes('Needs more repetition')
);
check('result shows confidence', /\d+% confidence/.test(resultText));
check('result includes disclaimer', resultText.includes('Not a diagnosis'));
check('result has forgetting chart svg', $('#result-body svg.chart') !== null);
check('result has no NaN text', !resultText.includes('NaN'));
const stored = JSON.parse(window.localStorage.getItem('neurotrace.v1'));
check('result saved to localStorage', !!stored.results && !!stored.results.prediction);
check('features saved with 7 keys', Object.keys(stored.results.features).length === 7);
check('span feature is 5 (passed <=5, failed 6)', stored.results.span === 5, String(stored.results.span));
log(
  'profile:',
  stored.results.prediction.profile,
  'confidence',
  stored.results.prediction.confidence.toFixed(3),
  'k',
  stored.results.prediction.decayRatePerDay.toFixed(3)
);
log(
  'stroop interference',
  stored.results.stroop.interferenceMs,
  'fallback?',
  stored.results.stroop.usedFallbackInterference,
  'meanRtCong',
  stored.results.stroop.meanRtCongruentMs,
  'meanRtInc',
  stored.results.stroop.meanRtIncongruentMs,
  'errRate',
  stored.results.stroop.errorRateIncongruent
);
check(
  'stroop interference used real RTs (no fallback)',
  stored.results.stroop.usedFallbackInterference === false,
  JSON.stringify(stored.results.stroop)
);
check('stroop interference is a finite number', Number.isFinite(stored.results.features.stroop_interference_ms));

// ---------- Plan ----------
$('#build-plan').click();
await waitFor(() => window.location.hash === '#/plan' && $('.day-card'), 5000, 'plan view');
check('plan view shows 7 day cards', $$('.day-card').length === 7);
const plan = JSON.parse(window.localStorage.getItem('neurotrace.v1')).plan;
check('plan has items and days', plan && plan.days.length === 7 && plan.items.length > 0, 'items=' + (plan && plan.items.length));
check('plan profile matches prediction', plan.profile === stored.results.prediction.profile);
const boxes = $$('.task input[type=checkbox]');
const totalTasks = plan.totalNewItems + plan.totalReviews;
check('one checkbox per planned task', boxes.length === totalTasks, boxes.length + ' vs ' + totalTasks);
check('progress chart rendered', $$('#plan-body svg.chart').length === 2);
check('plan explains spaced gaps', $('#plan-body').textContent.includes('Why the gaps are spaced like this'));
const ringBefore = $('.ring span').textContent;
for (let i = 0; i < 3; i++) {
  const cb = $$('.task input[type=checkbox]').find((c) => !c.checked);
  cb.checked = true;
  cb.dispatchEvent(new window.Event('change', { bubbles: true }));
  await sleep(60);
}
const ringAfter = $('.ring span').textContent;
const stored2 = JSON.parse(window.localStorage.getItem('neurotrace.v1'));
check('ticking tasks updates progress percent', ringBefore === '0%' && ringAfter !== '0%', ringBefore + ' -> ' + ringAfter);
check('ticked tasks saved in localStorage', Object.keys(stored2.completed).length === 3, JSON.stringify(stored2.completed));
check('day 1 tasks marked done in UI', $$('.task.done').length === 3);

// revisit plan
window.location.hash = '#/home';
await waitFor(() => !$('#view-home').hidden, 3000, 'home again');
check('home shows open-my-plan button after plan exists', !$('#home-plan').hidden);
check('home shows last check status', $('#home-status').textContent.includes('Last check'));
$('#home-plan').click();
await waitFor(() => window.location.hash === '#/plan' && $('.day-card'), 5000, 'plan again');
check('completed ticks persist after revisiting plan', $$('.task.done').length === 3);
check('progress percent persists', $('.ring span').textContent === ringAfter);

// ---------- Model page ----------
window.location.hash = '#/model';
await waitFor(
  () => !$('#view-model').hidden && $('#model-body').textContent.includes('held-out synthetic test set'),
  5000,
  'model page'
);
const modelText = $('#model-body').textContent;
check('model page states synthetic data', modelText.includes('Synthetic training data'));
check('model page shows accuracy metric', /\d+%/.test(modelText));
check('model page has no undefined/NaN', !modelText.includes('undefined') && !modelText.includes('NaN'));
$('#run-selftest').click();
await waitFor(() => $('#selftest-results').textContent.includes('checks passed'), 8000, 'browser self-test');
const stText = $('#selftest-results').textContent;
check('built-in self-test passes in the browser', /\b(\d+) of \1 checks passed/.test(stText), stText.slice(0, 60));

// ---------- Why page ----------
window.location.hash = '#/why';
await waitFor(() => !$('#view-why').hidden, 3000, 'why page');
const whyText = $('#view-why').textContent;
check('why page cites Stroop 1935', whyText.includes('Stroop') && whyText.includes('1935'));
check('why page cites Ebbinghaus and Murre', whyText.includes('Ebbinghaus') && whyText.includes('Murre'));
check('why page has references list', $$('#view-why .refs li').length >= 7);

// ---------- Unknown route ----------
window.location.hash = '#/nope';
await waitFor(() => !$('#view-home').hidden, 3000, 'unknown route -> home');
check('unknown route falls back to home', !$('#view-home').hidden);

const failed = checks.filter((c) => !c.ok);
console.log('\n==== SUMMARY ====');
console.log('checks:', checks.length, 'passed:', checks.length - failed.length, 'failed:', failed.length);
if (failed.length) console.log('FAILED:', failed.map((f) => f.name + ' ' + f.detail));
console.log('runtime errors:', errors.length ? errors : 'none');
process.exit(failed.length || errors.length ? 1 : 0);
