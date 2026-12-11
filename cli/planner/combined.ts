// How well the Balanced plans combine (`cli plans combined`): every set of them, one to all, fitted together
// by Combine plans as the app does (what a chapter leaves over used) with the grinding allowed
// (`grind`, 10% unless asked: the app's default is 30%), how much ABS each set grinds, and how
// strong the weapons are at each chapter's end once fitted. Players follow any set, so every set
// is counted, grouped by its size. A set fits when it is done by the end of chapter 7 with no
// chapter grinding more than allowed.
import { combinePlans } from "@/lib/plans/combine/combined";
import { deriveBuild, type DerivedBuild } from "@/lib/guide/derive";
import type { Guide, Step } from "@/lib/guide/types";
import { firstFloorGoal } from "@/lib/weapons/goals";
import { num } from "@/lib/app/format";

/** The grinding the measure allows unless asked otherwise: a tenth of what the story pays. */
export const MEASURE_GRIND = 0.1;
/** The chapter ends whose weapon is weighed against the next chapter's first floor. */
const ENDS = [2, 3, 4, 5, 6];

/**
 * Of each plan's chapter ends (2 to 6) at which it holds a weapon, how many hold one short of the
 * Attack the planner's goal asks for the next chapter's first floor (`firstFloorGoal`): `placed`,
 * its steps in the chapters given, each with its derived build. A build-up step's weapon is weighed
 * as the work step after it starts.
 */
function weakEnds(
  placed: { step: Step; chapter: number }[],
  guide: Guide,
  derived: DerivedBuild,
): { ends: number; weak: number } {
  let ends = 0;
  let weak = 0;
  for (const c of ENDS) {
    let held: { weaponId: string; at: number } | undefined;
    for (const { step, chapter } of placed) {
      if (chapter > c) break;
      const d = derived.steps.get(step.id);
      if (!d) continue;
      if (step.build) held = { weaponId: step.build.weaponId, at: d.stats.at };
      else if (step.buildUp) {
        const i = guide.steps.findIndex((x) => x.id === step.id);
        const next = guide.steps.slice(i + 1).find((x) => x.build);
        const start = next && derived.steps.get(next.id)?.start;
        held = { weaponId: step.buildUp.weaponId, at: start?.stats.at ?? d.stats.at };
      }
    }
    const goal = held ? firstFloorGoal(held.weaponId, c + 1) : 0;
    if (!held || !goal) continue;
    ends++;
    if (held.at < goal) weak++;
  }
  return { ends, weak };
}

export interface SetMeasure {
  ids: string[];
  /** The last chapter with a step. */
  last: number;
  /** ABS and gilda ground beyond what the story pays, by the end. */
  grindAbs: number;
  grindGilda: number;
  /** The most any chapter grinds, as a share of what the story has paid by then. */
  peak: number;
  /** The grinding allowed. */
  grind: number;
  /** The plans' chapter ends (2 to 6) holding a weapon, and those short of the next floor's goal. */
  ends: number;
  weak: number;
  /** The same, each plan followed alone. */
  weakAlone: number;
}

/** Every set of `plans` fitted together; `onSet` is told how far it has got. */
export function measureSets(
  plans: Guide[],
  onSet?: (done: number, total: number) => void,
  grind = MEASURE_GRIND,
): SetMeasure[] {
  const cache = new WeakMap<Guide, DerivedBuild>();
  const derive = (g: Guide) => {
    let d = cache.get(g);
    if (!d) cache.set(g, (d = deriveBuild(g)));
    return d;
  };
  const chapterOf = (s: Step) => Number(s.sinceChapterId ?? s.chapterId);
  const alone = new Map(
    plans.map((g) => [
      g,
      weakEnds(
        g.steps.map((step) => ({ step, chapter: chapterOf(step) })),
        g,
        derive(g),
      ).weak,
    ]),
  );
  const total = (1 << plans.length) - 1;
  const sets: SetMeasure[] = [];
  for (let mask = 1; mask <= total; mask++) {
    const set = plans.filter((_, i) => mask & (1 << i));
    const r = combinePlans(set, {
      buffer: grind,
      levelAhead: true,
      makeAhead: true,
      coinsAhead: true,
      derive,
    });
    const end = r.chapters.at(-1);
    let ends = 0;
    let weak = 0;
    for (const { source, guide } of r.plans) {
      const placed = r.chapters.flatMap((ch) =>
        ch.steps
          .filter((x) => x.guide === source)
          .map((x) => ({ step: x.step, chapter: ch.chapter })),
      );
      const w = weakEnds(placed, guide, derive(guide));
      ends += w.ends;
      weak += w.weak;
    }
    sets.push({
      ids: set.map((g) => g.id),
      last: end?.chapter ?? 0,
      grindAbs: end?.grindAbs ?? 0,
      grindGilda: end?.grindGilda ?? 0,
      peak: Math.max(0, ...r.chapters.map((c) => c.grindAbs / Math.max(1, c.storyAbs))),
      grind,
      ends,
      weak,
      weakAlone: set.reduce((n, g) => n + (alone.get(g) ?? 0), 0),
    });
    onSet?.(mask, total);
  }
  return sets;
}

export const fits = (s: SetMeasure) => s.last <= 7 && s.peak <= s.grind + 1e-9;

const mean = (xs: number[]) => xs.reduce((n, x) => n + x, 0) / Math.max(1, xs.length);
/** The share of the sets' chapter ends `of` counts. */
const pct = (sets: SetMeasure[], of: (s: SetMeasure) => number) =>
  `${Math.round(
    (100 * sets.reduce((n, s) => n + of(s), 0)) /
      Math.max(
        1,
        sets.reduce((n, s) => n + s.ends, 0),
      ),
  )}%`;

/** The sets by their size, as a Markdown table, and the share of all sets that fit. */
export function combinedReport(sets: SetMeasure[]): string {
  const sizes = Math.max(0, ...sets.map((s) => s.ids.length));
  const lines = [
    "| plans | sets | fit | mean ABS ground | mean gilda ground | most ABS ground | weak ends alone | weak ends combined |",
    "| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (let k = 1; k <= sizes; k++) {
    const of = sets.filter((s) => s.ids.length === k);
    const fit = of.filter(fits).length;
    lines.push(
      `| ${k} | ${of.length} | ${Math.round((100 * fit) / of.length)}% | ${num(mean(of.map((s) => s.grindAbs)))} | ${num(mean(of.map((s) => s.grindGilda)))} | ${num(Math.max(...of.map((s) => s.grindAbs)))} | ${pct(of, (s) => s.weakAlone)} | ${pct(of, (s) => s.weak)} |`,
    );
  }
  lines.push(
    "",
    `In all (${Math.round(100 * (sets[0]?.grind ?? MEASURE_GRIND))}% grinding allowed): ${Math.round((100 * sets.filter(fits).length) / Math.max(1, sets.length))}% of sets fit; ABS ground ${num(mean(sets.map((s) => s.grindAbs)))} a set on average; ${pct(sets, (s) => s.weak)} of the plans' chapter ends (2 to 6) short of the next chapter's first floor once combined, ${pct(sets, (s) => s.weakAlone)} each plan alone.`,
  );
  return lines.join("\n");
}
