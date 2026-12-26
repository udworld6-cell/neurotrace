// NeuroTrace — shared runtime: loaded model, current view, timers and the live
// test session. Views import this module; it never imports a view.

import { loadModel } from './model.js';

export const PROFILE_LABELS = {
  strong_short_term: 'Strong short-term',
  steady_mixed: 'Steady mixed',
  needs_repetition: 'Needs repetition',
};

export const rt = {
  model: null,
  modelError: null,
  modelPromise: null,
  view: 'home',
  runId: 0,
  timers: [],
  session: {},
};

/** Load model/model.json once. Throws if the file cannot be fetched. */
export function initModel() {
  if (!rt.modelPromise) {
    rt.modelPromise = loadModel('./model/model.json')
      .then((m) => {
        rt.model = m;
        rt.modelError = null;
        return m;
      })
      .catch((err) => {
        rt.modelError = err;
        throw err;
      });
  }
  return rt.modelPromise;
}

export function wait(ms) {
  return new Promise((resolve) => {
    const id = setTimeout(resolve, ms);
    rt.timers.push(id);
  });
}

export function clearTimers() {
  for (const id of rt.timers) clearTimeout(id);
  rt.timers = [];
}

export function newRun() {
  rt.runId++;
  clearTimers();
  return rt.runId;
}

/** True while `run` is still the active assessment run and the assess view is open. */
export function alive(run) {
  return run === rt.runId && rt.view === 'assess';
}

export function assessBody() {
  return document.getElementById('assess-body');
}

/** Leave the assessment and come back to its intro screen. */
export function restartAssess() {
  location.hash = '#/home';
  location.hash = '#/assess';
}
