// How well the Balanced plans combine (`cli plans combined`): every set of them, one to all, fitted together
// by Combine plans as the app does by default (30% grinding allowed, what a chapter leaves over
// used), and how much ABS each set grinds. Players follow any set, so every set is counted, grouped
// by its size. A set fits when it is done by the end of chapter 7 with no chapter grinding more
// than the 30% the app allows by default.
import { combinePlans, DEFAULT_BUFFER } from "@/lib/plans/combine/combined";
import { deriveBuild, type DerivedBuild } from "@/lib/guide/derive";
import type { Guide } from "@/lib/guide/types";
import { num } from "@/lib/site/format";

export interface SetMeasure {
  ids: string[];
  /** The last chapter with a step. */
  last: number;
  /** ABS and gilda ground beyond what the story pays, by the end. */
  grindAbs: number;
  grindGilda: number;
  /** The most any chapter grinds, as a share of what the story has paid by then. */
  peak: number;
}

/** Every set of `plans` fitted together; `onSet` is told how far it has got. */
export function measureSets(
  plans: Guide[],
  onSet?: (done: number, total: number) => void,
): SetMeasure[] {
  const cache = new WeakMap<Guide, DerivedBuild>();
  const derive = (g: Guide) => {
    let d = cache.get(g);
    if (!d) cache.set(g, (d = deriveBuild(g)));
    return d;
  };
  const total = (1 << plans.length) - 1;
  const sets: SetMeasure[] = [];
  for (let mask = 1; mask <= total; mask++) {
    const set = plans.filter((_, i) => mask & (1 << i));
    const r = combinePlans(set, {
      buffer: DEFAULT_BUFFER,
      levelAhead: true,
      makeAhead: true,
      coinsAhead: true,
      derive,
    });
    const end = r.chapters.at(-1);
    sets.push({
      ids: set.map((g) => g.id),
      last: end?.chapter ?? 0,
      grindAbs: end?.grindAbs ?? 0,
      grindGilda: end?.grindGilda ?? 0,
      peak: Math.max(0, ...r.chapters.map((c) => c.grindAbs / Math.max(1, c.storyAbs))),
    });
    onSet?.(mask, total);
  }
  return sets;
}

export const fits = (s: SetMeasure) => s.last <= 7 && s.peak <= DEFAULT_BUFFER + 1e-9;

const mean = (xs: number[]) => xs.reduce((n, x) => n + x, 0) / Math.max(1, xs.length);

/** The sets by their size, as a Markdown table, and the share of all sets that fit. */
export function combinedReport(sets: SetMeasure[]): string {
  const sizes = Math.max(0, ...sets.map((s) => s.ids.length));
  const lines = [
    "| plans | sets | fit | mean ABS ground | mean gilda ground | most ABS ground |",
    "| ---: | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (let k = 1; k <= sizes; k++) {
    const of = sets.filter((s) => s.ids.length === k);
    const fit = of.filter(fits).length;
    lines.push(
      `| ${k} | ${of.length} | ${Math.round((100 * fit) / of.length)}% | ${num(mean(of.map((s) => s.grindAbs)))} | ${num(mean(of.map((s) => s.grindGilda)))} | ${num(Math.max(...of.map((s) => s.grindAbs)))} |`,
    );
  }
  lines.push(
    "",
    `In all: ${Math.round((100 * sets.filter(fits).length) / Math.max(1, sets.length))}% of sets fit; ABS ground ${num(mean(sets.map((s) => s.grindAbs)))} a set on average.`,
  );
  return lines.join("\n");
}
