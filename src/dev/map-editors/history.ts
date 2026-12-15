/**
 * An undo history: the states before and after the present one. A change with the same `key` as the
 * one before it, soon after, replaces it rather than adding a step (typing in a field is one step).
 */
export type History<T> = { past: T[]; present: T; future: T[]; key?: string; at?: number };

/** How many steps are kept, and how soon a change of the same key joins the one before. */
const LIMIT = 200;
const JOIN_MS = 1000;

export const history = <T>(present: T): History<T> => ({ past: [], present, future: [] });

/** The history with `next` as its present; the present before it kept unless the change joins it. */
export function commit<T>(h: History<T>, next: T, key?: string, now = Date.now()): History<T> {
  if (next === h.present) return h;
  const join = key !== undefined && key === h.key && h.at !== undefined && now - h.at < JOIN_MS;
  return {
    past: join ? h.past : [...h.past, h.present].slice(-LIMIT),
    present: next,
    future: [],
    key,
    at: now,
  };
}

/** The history with `next` as its present and `before` (where a drag started) as the last step. */
export function commitFrom<T>(h: History<T>, before: T, next: T): History<T> {
  if (before === next) return { ...h, present: next };
  return { past: [...h.past, before].slice(-LIMIT), present: next, future: [] };
}

export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past.at(-1)!, future: [h.present, ...h.future] };
}

export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) };
}
