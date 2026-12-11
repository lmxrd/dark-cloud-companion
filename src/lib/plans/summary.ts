// Weapon plans at a glance: what they cost and what they use, chapter by chapter and in all. For
// the summary at the top of a plan's page (`planUse`) and of the Combine plans result
// (`combinedUse`). Counted from the steps, with the costs the simulator gives them.
import { acquireGilda, type Recipe } from "@/lib/planner/types";
import { stepItems } from "../guide/build-items";
import type { CombinedPlan } from "./combine/combined";
import type { DerivedBuild } from "../guide/derive";
import type { Guide, Step } from "../guide/types";

/** What some steps cost and use. */
export interface Use {
  abs: number;
  gilda: number;
  /** Synth items by name (ability coins too), most first. */
  items: [string, number][];
  /** Side weapons made for spheres, by weapon id, in the order first made. */
  sideWeapons: [string, number][];
}

/** One chapter's share of a plan (`chapter` undefined: steps with no chapter). */
interface ChapterUse extends Use {
  chapter?: string;
}

export interface PlanUse {
  chapters: ChapterUse[];
  total: Use;
}

const sideWeapon = (r: Recipe) => r.stages[r.stages.length - 1].weaponId;

/** Adds steps up into a `Use`. */
class Tally {
  abs = 0;
  gilda = 0;
  items = new Map<string, number>();
  sides = new Map<string, number>();

  add(step: Step, cost: { abs: number; gilda: number }): this {
    this.abs += cost.abs;
    this.gilda += cost.gilda;
    for (const [name, n] of stepItems(step)) this.items.set(name, (this.items.get(name) ?? 0) + n);
    // Side weapons are counted where they are made: a prepared sphere in its prepare step.
    const made = [
      ...(step.prepare?.recipes ?? []),
      ...(step.build?.synths ?? []).flatMap((s) =>
        s.kind === "sphere" && !s.prepared ? [s.recipe] : [],
      ),
    ];
    for (const r of made) this.sides.set(sideWeapon(r), (this.sides.get(sideWeapon(r)) ?? 0) + 1);
    return this;
  }

  use(): Use {
    return {
      abs: Math.round(this.abs),
      gilda: Math.round(this.gilda),
      items: [...this.items].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
      sideWeapons: [...this.sides],
    };
  }
}

/** A plan by chapter: the start weapon's price is paid with the first step. */
export function planUse(guide: Guide, derived: DerivedBuild): PlanUse {
  const byChapter = new Map<string | undefined, Tally>();
  const total = new Tally();
  let startGilda = acquireGilda(guide.build?.acquire);
  for (const step of guide.steps) {
    const c = byChapter.get(step.chapterId) ?? new Tally();
    byChapter.set(step.chapterId, c);
    const cost = derived.steps.get(step.id)?.cost;
    const paid = { abs: cost?.abs ?? 0, gilda: (cost?.gilda ?? 0) + startGilda };
    startGilda = 0;
    c.add(step, paid);
    total.add(step, paid);
  }
  return {
    chapters: [...byChapter].map(([chapter, c]) => ({ chapter, ...c.use() })),
    total: total.use(),
  };
}

/** Plans followed together: each chapter plan by plan and in all, then each plan and all in all. */
interface CombinedUse {
  chapters: { chapter: number; plans: { guide: Guide; use: Use }[]; total: Use }[];
  plans: { guide: Guide; use: Use }[];
  total: Use;
}

/**
 * The combined plan by chapter, from the costs it gives each step (a plan's first step has the
 * start weapon's price). Plans are told apart as the chapter blocks of the Combine plans page tell
 * them apart (a plan given twice is one); chapters with nothing to do are left out.
 */
export function combinedUse(combined: CombinedPlan): CombinedUse {
  const plans = new Map<Guide, Tally>(combined.plans.map((p) => [p.source, new Tally()]));
  const total = new Tally();
  const chapters = combined.chapters
    .filter((c) => c.steps.length > 0)
    .map((c) => {
      const own = new Map<Guide, Tally>();
      const all = new Tally();
      for (const s of c.steps) {
        const tally = own.get(s.guide) ?? new Tally();
        own.set(s.guide, tally);
        if (!plans.has(s.guide)) plans.set(s.guide, new Tally());
        for (const t of [tally, all, plans.get(s.guide)!, total]) t.add(s.step, s);
      }
      return {
        chapter: c.chapter,
        // In the order the plans were given, the same in every chapter.
        plans: [...plans.keys()]
          .filter((g) => own.has(g))
          .map((guide) => ({ guide, use: own.get(guide)!.use() })),
        total: all.use(),
      };
    });
  return {
    chapters,
    plans: [...plans].map(([guide, t]) => ({ guide, use: t.use() })),
    total: total.use(),
  };
}

/** A build-up in a plan: from the weapon held into the next, in the chapter of its step. */
export interface BuildUp {
  from: string;
  to: string;
  chapter?: string;
}

/**
 * A weapon plan's build-ups in order: a `buildUp` step, or a work step on another weapon than the
 * one held (as older guides write a build-up).
 */
export function planBuildUps(guide: Guide): BuildUp[] {
  let held = guide.build?.weaponId;
  const out: BuildUp[] = [];
  for (const s of guide.steps) {
    const next = s.buildUp?.weaponId ?? s.build?.weaponId;
    if (!next || !held || next === held) {
      held ??= next;
      continue;
    }
    out.push({ from: held, to: next, chapter: s.chapterId });
    held = next;
  }
  return out;
}
