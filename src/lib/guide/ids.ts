// Guide helpers with no zod (titles and ids), apart from the schemas in `types.ts`, so that code
// which runs in the planner's web worker can use them without loading zod.

/** The longest title a guide (or a collection) may have. */
export const TITLE_MAX = 200;

/** A title with a suffix such as " (copy)", shortened to stay within the limit. */
export const titleWith = (title: string, suffix: string) =>
  title.slice(0, TITLE_MAX - suffix.length) + suffix;

// ---------- ids for progress ----------

/** Tick id of a step (done) or of a text entry inside it. Item/section entries use the data item's own ids. */
export const stepTickId = (guideId: string, stepId: string) => `g:${guideId}:${stepId}`;
export const textTickId = (guideId: string, stepId: string, entryId: string) =>
  `g:${guideId}:${stepId}:${entryId}`;
/** A sub-step's own tick (one without a checklist); its id is unique among the step's ids. */
export const substepTickId = textTickId;

export function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}
