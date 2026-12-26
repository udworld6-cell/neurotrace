// NeuroTrace — app state saved in localStorage under one key.
// Everything stays on this device: results, plan, ticked tasks, language setting.

import { toast } from './ui.js';

const STORAGE_KEY = 'neurotrace.v1';

export function defaultState() {
  return { results: null, plan: null, completed: {}, settings: { hinglish: false } };
}

export const state = (() => {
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
})();

export function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    toast('Could not save on this device (storage blocked).');
  }
}
