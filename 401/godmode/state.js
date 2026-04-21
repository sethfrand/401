import { defaultState } from "./mock-data.js";

const KEY = "godmode_comms_ui_v1";

/** @type {ReturnType<typeof defaultState>} */
let _state = null;
/** @type {Set<() => void>} */
const _subs = new Set();

export function getState() {
  if (_state) return _state;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      // Basic forward-compat: if shape drifts, reset safely.
      if (parsed && typeof parsed === "object" && parsed.version === 1) {
        _state = parsed;
        return _state;
      }
    }
  } catch {
    // ignore
  }
  _state = defaultState();
  return _state;
}

export function setState(updater) {
  const prev = getState();
  const clone =
    typeof structuredClone === "function"
      ? structuredClone(prev)
      : JSON.parse(JSON.stringify(prev));
  const next = typeof updater === "function" ? updater(clone) : updater;
  _state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(_state));
  } catch {
    // ignore
  }
  for (const fn of _subs) fn();
}

export function subscribe(fn) {
  _subs.add(fn);
  return () => _subs.delete(fn);
}
