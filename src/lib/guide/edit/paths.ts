/** The editor for a guide or plan of the user's own (`?edit=<id>`; `?new` still asks which). */
export const EDITOR_PATH = "/tools/editor";
/** Generate a plan: the weapon planner, a plan worked out for you. */
export const GENERATE_PATH = "/guides/generate";
/** Write a guide: the editor on a new guide (notes placed on the story). */
export const CREATE_GUIDE_PATH = "/guides/create-guide";
/** Write a plan: the editor on a new weapon plan (`?draft` takes one the generator hands over). */
export const CREATE_PLAN_PATH = "/guides/create-plan";
/** Collections: guides and weapon plans followed together, the plans fitted to the story or as written. */
export const COLLECTIONS_PATH = "/tools/collections";
/** Compare plans: weapon plans side by side (`?plans=a,b,…`). */
export const COMPARE_PATH = "/tools/compare";
