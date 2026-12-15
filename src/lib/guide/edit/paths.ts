import { guidePath, type Addressed } from "@/lib/app/base";

/**
 * The editor's page. A guide or plan is edited at its own address with `/edit` (`editHref`), which
 * this page shows (`SHELLS`); here itself, `?new` still asks what to write, and the old `?id=<id>`
 * and `?edit=<id>` move to the new address.
 */
export const EDITOR_PATH = "/guides/edit";
/** The editor's address for one guide or plan (a built-in plan opens as a copy). */
export const editHref = (g: Addressed) => `${guidePath(g)}/edit`;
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
