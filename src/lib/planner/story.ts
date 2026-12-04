// What the story pays: the ABS and gilda of clearing every section once, by the end of each chapter.
// Story plans may only spend this (plus a grind allowance), and the dashboard compares the plans a
// player follows with it.
import { core } from "@/lib/gamedata";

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
