// The sets of bought items a plan may synth, apart from the items themselves (`candidates.ts`, which
// loads the game data), so that saved planner inputs can be read with them on every page.
import * as z from "zod/mini";

/**
 * The sets of bought items a plan may synth (`docs/planning.md`, "Items"). Story plans use the
 * everyday items; Gilda max every item sold (`all`: of them the best sold by each chapter, the
 * crystals and gems once they are; no clothing, which doesn't stack); the planner page lets the
 * player tick any.
 */
export const ItemSet = z.enum(["everyday", "crystals", "gems", "all"]);
export type ItemSet = z.infer<typeof ItemSet>;
export const ITEM_SETS: readonly ItemSet[] = ItemSet.options;
