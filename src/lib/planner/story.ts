// What the story pays: the ABS and gilda of clearing every section once, by the end of each chapter.
// Story plans may only spend this, and the dashboard compares the plans a player follows with it.
import { core } from "@/lib/game/data/planner";

/** ABS and gilda paid out by the end of each chapter (index 1…8; index 0 is nothing). */
export const storyTotals: { abs: number[]; gilda: number[] } = (() => {
  const abs = Array<number>(9).fill(0);
  const gilda = Array<number>(9).fill(0);
  for (const s of core.sections) {
    for (let c = s.chapterNumber; c <= 8; c++) {
      abs[c] += s.abs ?? 0;
      gilda[c] += s.gilda ?? 0;
    }
  }
  return { abs, gilda };
})();

/** ABS and gilda paid out by the end of each section (in play order). */
export const paidUpTo: { abs: number[]; gilda: number[] } = (() => {
  const abs: number[] = [];
  const gilda: number[] = [];
  core.sections.forEach((s, i) => {
    abs[i] = (abs[i - 1] ?? 0) + (s.abs ?? 0);
    gilda[i] = (gilda[i - 1] ?? 0) + (s.gilda ?? 0);
  });
  return { abs, gilda };
})();

/** What a floor or fight that pays any `k` pays on average in each chapter (index 1…8). */
function perFloor(k: "abs" | "gilda"): number[] {
  const out = Array<number>(9).fill(0);
  for (let c = 1; c <= 8; c++) {
    const paying = core.sections.filter((s) => s.chapterNumber === c && (s[k] ?? 0) > 0);
    out[c] = paying.reduce((n, s) => n + (s[k] ?? 0), 0) / Math.max(1, paying.length);
  }
  return out;
}

/** ABS an ABS-paying floor or fight pays on average in each chapter (index 1…8). */
export const ABS_PER_FLOOR = perFloor("abs");
/** Gilda a gilda-paying floor or fight pays on average in each chapter (index 1…8). */
const GILDA_PER_FLOOR = perFloor("gilda");
/**
 * What a gilda is worth in each chapter (index 1…8), relative to chapter 4: the inverse of what a
 * gilda-paying floor or fight pays there on average (about 270 in chapter 2, 930 in chapter 4,
 * 2,100 in chapter 7). A few hundred gilda are a lot early on; a few thousand late are not.
 */
export const gildaWeights: number[] = GILDA_PER_FLOOR.map((v, c) =>
  c === 0 || !v ? 1 : GILDA_PER_FLOOR[4] / v,
);
/**
 * How hard an ABS is to earn in each chapter (index 1…8), relative to chapter 4: the inverse of the
 * ABS an ABS-paying floor or fight pays there on average (about 230 in chapter 2, 1,100 in chapter
 * 4, 3,500 in chapter 7).
 */
export const effortWeights: number[] = ABS_PER_FLOOR.map((v, c) =>
  c === 0 || !v ? 1 : ABS_PER_FLOOR[4] / v,
);
