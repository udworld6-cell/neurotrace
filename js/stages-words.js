// NeuroTrace — Test 3: word recall (study, immediate recall, distractor, delayed recall).

import { DELAY_SECONDS, RECALL_SECONDS, STUDY_SECONDS, WORD_LIST, scoreRecall } from './scoring.js';
import { $, esc } from './ui.js';
import { alive, assessBody, newRun, rt, wait } from './runtime.js';
import { finishAssessment } from './result.js';

export function renderWordsIntro() {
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

function renderStudy() {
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
  renderStudy();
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
  rt.session.immediate = immediate;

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
  rt.session.delayed = delayed;
  rt.session.delayMinutes = Math.max(0.1, (delayedStartAt - studyEndAt) / 60000);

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
