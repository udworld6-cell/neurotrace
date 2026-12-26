// NeuroTrace — Test 1 (sequence recall) and Test 2 (Stroop colours).

import {
  SPAN_MAX,
  SPAN_START,
  STROOP_COLORS,
  TRIALS_PER_LENGTH,
  createSpanSession,
  createStroopTrials,
  generateSequence,
  sequencesMatch,
  summarizeStroop,
} from './scoring.js';
import { $ } from './ui.js';
import { alive, assessBody, newRun, rt, wait } from './runtime.js';
import { renderWordsIntro } from './stages-words.js';

// ---------------------------------------------------------------------------
// Test 1: sequence recall
// ---------------------------------------------------------------------------
export async function runSpan(run) {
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
  rt.session.span = s.span();
  renderStroopIntro();
}

// ---------------------------------------------------------------------------
// Test 2: Stroop
// ---------------------------------------------------------------------------
export function renderStroopIntro() {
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

export async function runStroop(run) {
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
  rt.session.stroop = summarizeStroop(records);
  renderWordsIntro();
}
