import data from "@/gamedata/planner.json";
import type { PlannerData } from "./types";

// `planner.json` from the game-data export: the rows and fields of names, core, collectables,
// weapons, items, shops and misc that the weapon planner reads (`PlannerData`), so that its web
// worker loads them and nothing more. Same shapes as the full files, cut down.
const planner = data as unknown as PlannerData;

export const { weapons, items, shops, misc, collectables, core, names } = planner;

const chapterNumbers = new Set(core.sections.map((s) => s.chapterNumber));
/** A chapter's id ("1"…"8", as `chapters` in `lib/gamedata/checklist/data.ts` has it); undefined for no such chapter. */
export const chapterIdOf = (n: number): string | undefined =>
  chapterNumbers.has(n) ? String(n) : undefined;
