// Guide helpers for titles and ids, apart from the schemas in `types.ts`.

/** The longest title a guide (or a collection) may have. */
export const TITLE_MAX = 200;

/** A title with a suffix such as " (copy)", shortened to stay within the limit. */
export const titleWith = (title: string, suffix: string) =>
  title.slice(0, TITLE_MAX - suffix.length) + suffix;

// ---------- ids for progress ----------

/** Whose ticks: a guide or plan as shown (its `tick`, or `g:<id>` when it has none). */
export type TickOwner = { id: string; tick?: string };
export const tickBase = (g: TickOwner) => g.tick ?? `g:${g.id}`;

/** Tick id of a step (done) or of a text entry inside it. Item/section entries use the data item's own ids. */
export const stepTickId = (g: TickOwner, stepId: string) => `${tickBase(g)}:${stepId}`;
export const textTickId = (g: TickOwner, stepId: string, entryId: string) =>
  `${tickBase(g)}:${stepId}:${entryId}`;
/** A sub-step's own tick (one without a checklist); its id is unique among the step's ids. */
export const substepTickId = textTickId;

export function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}
