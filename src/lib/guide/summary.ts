// A weapon plan at a glance: what it costs and what it uses, chapter by chapter and in all, for the
// summary at the top of a plan's page. Counted from the guide's steps and the simulator's costs.
import { synthSourceByName } from "@/lib/planner/sources";
import { acquireGilda, type Recipe } from "@/lib/planner/types";
import { stepItems } from "./buildItems";
import type { DerivedBuild } from "./derive";
import type { Guide } from "./types";

/** One chapter's share of a plan (`chapter` undefined: steps with no chapter). */
export interface ChapterUse {
  chapter?: string;
  abs: number;
  gilda: number;
  /** Synth items by name, most first, ability coins left out (they are `coins`). */
  items: [string, number][];
}

export interface PlanUse {
  chapters: ChapterUse[];
  total: Omit<ChapterUse, "chapter">;
  /** Ability coins (on the weapon or in a side weapon), step by step, with the chapter of each. */
  coins: { name: string; count: number; chapter?: string }[];
  /** Side weapons made for spheres, by weapon, in the order first made, with the chapters they are made in. */
  sideWeapons: { weaponId: string; count: number; chapters: (string | undefined)[] }[];
}

const isCoin = (name: string) => !!synthSourceByName.get(name)?.ability;
const sorted = (m: Map<string, number>): [string, number][] =>
  [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const sideWeapon = (r: Recipe) => r.stages[r.stages.length - 1].weaponId;

export function planUse(guide: Guide, derived: DerivedBuild): PlanUse {
  const byChapter = new Map<
    string | undefined,
    { abs: number; gilda: number; items: Map<string, number> }
  >();
  const totalItems = new Map<string, number>();
  const coins: PlanUse["coins"] = [];
  const sides = new Map<string, PlanUse["sideWeapons"][number]>();
  // The start weapon is paid for with the first step.
  let startGilda = acquireGilda(guide.build?.acquire);

  for (const step of guide.steps) {
    const chapter = step.chapterId;
    let c = byChapter.get(chapter);
    if (!c) byChapter.set(chapter, (c = { abs: 0, gilda: 0, items: new Map() }));
    const cost = derived.steps.get(step.id)?.cost;
    c.abs += cost?.abs ?? 0;
    c.gilda += (cost?.gilda ?? 0) + startGilda;
    startGilda = 0;

    for (const [name, n] of stepItems(step)) {
      if (isCoin(name)) {
        coins.push({ name, count: n, chapter });
        continue;
      }
      c.items.set(name, (c.items.get(name) ?? 0) + n);
      totalItems.set(name, (totalItems.get(name) ?? 0) + n);
    }
    // Side weapons are counted where they are made: a prepared sphere in its prepare step.
    const made = [
      ...(step.prepare?.recipes ?? []),
      ...(step.build?.synths ?? []).flatMap((s) =>
        s.kind === "sphere" && !s.prepared ? [s.recipe] : [],
      ),
    ];
    for (const r of made) {
      const id = sideWeapon(r);
      const side = sides.get(id) ?? { weaponId: id, count: 0, chapters: [] };
      side.count++;
      if (!side.chapters.includes(chapter)) side.chapters.push(chapter);
      sides.set(id, side);
    }
  }

  const chapters = [...byChapter].map(([chapter, c]) => ({
    chapter,
    abs: Math.round(c.abs),
    gilda: Math.round(c.gilda),
    items: sorted(c.items),
  }));
  return {
    chapters,
    total: {
      abs: chapters.reduce((n, c) => n + c.abs, 0),
      gilda: chapters.reduce((n, c) => n + c.gilda, 0),
      items: sorted(totalItems),
    },
    coins,
    sideWeapons: [...sides.values()],
  };
}
