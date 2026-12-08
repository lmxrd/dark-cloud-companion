// A weapon plan at a glance: what it costs and what it uses, chapter by chapter and in all, for the
// summary at the top of a plan's page. Counted from the guide's steps and the simulator's costs.
import { acquireGilda, type Recipe } from "@/lib/planner/types";
import { stepItems } from "./buildItems";
import type { DerivedBuild } from "./derive";
import type { Guide } from "./types";

/** One chapter's share of a plan (`chapter` undefined: steps with no chapter). */
export interface ChapterUse {
  chapter?: string;
  abs: number;
  gilda: number;
  /** Synth items by name (ability coins too), most first. */
  items: [string, number][];
  /** Side weapons made for spheres, by weapon id, in the order first made. */
  sideWeapons: [string, number][];
}

export interface PlanUse {
  chapters: ChapterUse[];
  total: Omit<ChapterUse, "chapter">;
}

const sorted = (m: Map<string, number>): [string, number][] =>
  [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const sideWeapon = (r: Recipe) => r.stages[r.stages.length - 1].weaponId;

export function planUse(guide: Guide, derived: DerivedBuild): PlanUse {
  const byChapter = new Map<
    string | undefined,
    { abs: number; gilda: number; items: Map<string, number>; sides: Map<string, number> }
  >();
  const totalItems = new Map<string, number>();
  const totalSides = new Map<string, number>();
  // The start weapon is paid for with the first step.
  let startGilda = acquireGilda(guide.build?.acquire);

  for (const step of guide.steps) {
    const chapter = step.chapterId;
    let c = byChapter.get(chapter);
    if (!c) byChapter.set(chapter, (c = { abs: 0, gilda: 0, items: new Map(), sides: new Map() }));
    const cost = derived.steps.get(step.id)?.cost;
    c.abs += cost?.abs ?? 0;
    c.gilda += (cost?.gilda ?? 0) + startGilda;
    startGilda = 0;

    for (const [name, n] of stepItems(step)) {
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
      c.sides.set(id, (c.sides.get(id) ?? 0) + 1);
      totalSides.set(id, (totalSides.get(id) ?? 0) + 1);
    }
  }

  const chapters = [...byChapter].map(([chapter, c]) => ({
    chapter,
    abs: Math.round(c.abs),
    gilda: Math.round(c.gilda),
    items: sorted(c.items),
    sideWeapons: [...c.sides],
  }));
  return {
    chapters,
    total: {
      abs: chapters.reduce((n, c) => n + c.abs, 0),
      gilda: chapters.reduce((n, c) => n + c.gilda, 0),
      items: sorted(totalItems),
      sideWeapons: [...totalSides],
    },
  };
}
