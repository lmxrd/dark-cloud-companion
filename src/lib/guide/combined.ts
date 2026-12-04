// A combined plan: the weapon plans a player follows, fitted together on what the story pays.
// Each plan is made as if it had the story's ABS and gilda to itself; this works out, chapter by
// chapter, which of their steps the story (plus the grinding the player allows) pays for when they
// share it. It is a quick calculation over the plans as they are, not a new solve: steps stay whole
// and in their plan's order, and one that doesn't fit yet waits for a later chapter.
import { storyTotals } from "@/lib/planner/story";
import { deriveBuild, type DerivedBuild } from "./derive";
import { isStoryPlan } from "./load";
import type { Guide, Step } from "./types";

export interface CombinedStep {
  guide: Guide;
  step: Step;
  /** The chapter the plan itself puts the step in: from when it can be done. */
  from: number;
  abs: number;
  gilda: number;
  done: boolean;
}

export interface CombinedChapter {
  chapter: number;
  steps: CombinedStep[];
  /** ABS and gilda of every step up to and including this chapter. */
  spentAbs: number;
  spentGilda: number;
  /** What the story has paid by the end of the chapter (clearing every section once). */
  storyAbs: number;
  storyGilda: number;
  /** How much of the spending the story has not paid by then: what is ground. */
  grindAbs: number;
  grindGilda: number;
}

export interface CombinedOptions {
  /** Grinding the player accepts in every chapter, as a share of what the story pays (0.2 = 20%). */
  buffer: number;
  /** The chapter the player is in: steps not done yet are never placed before it. */
  current?: number;
  isDone?: (guide: Guide, step: Step) => boolean;
  derive?: (guide: Guide) => DerivedBuild;
}

/** The story plans among `guides` (see `isStoryPlan`): what a combined plan is made of. */
export const combinedPlans = (guides: Guide[]): Guide[] => guides.filter(isStoryPlan);

/**
 * Fits the plans' steps into the chapters. In each chapter the plans take turns (the one that has
 * had the smallest share of its ABS goes first) placing their next step, as long as it can be done
 * by then and everything placed so far stays within what the story has paid plus the buffer. In
 * the last chapter any plan has a step in, everything left is placed, and what the story doesn't
 * pay is the grinding. Chapters run from the first with a step to that last one.
 */
export function combinedSchedule(guides: Guide[], opts: CombinedOptions): CombinedChapter[] {
  const derive = opts.derive ?? deriveBuild;
  const current = opts.current ?? 1;
  const plans = combinedPlans(guides).map((guide) => {
    const d = derive(guide);
    // The start weapon is paid for with the first step.
    const a = guide.build!.acquire;
    let extra = a?.kind === "shop" ? a.price : a?.kind === "invent" ? a.gilda : 0;
    const steps = guide.steps.map((step): CombinedStep => {
      const cost = d.steps.get(step.id)?.cost;
      const gilda = (cost?.gilda ?? 0) + extra;
      extra = 0;
      return {
        guide,
        step,
        from: Math.min(8, Math.max(1, Number(step.chapterId))),
        abs: cost?.abs ?? 0,
        gilda,
        done: opts.isDone?.(guide, step) ?? false,
      };
    });
    return { steps, next: 0, total: steps.reduce((n, s) => n + s.abs, 0), placed: 0 };
  });
  const all = plans.flatMap((p) => p.steps);
  if (!all.length) return [];
  const first = Math.min(...all.map((s) => s.from));
  const last = Math.max(...all.map((s) => s.from));

  const out: CombinedChapter[] = [];
  let spentAbs = 0;
  let spentGilda = 0;
  for (let c = first; c <= last; c++) {
    const absLimit = storyTotals.abs[c] * (1 + opts.buffer);
    const gildaLimit = storyTotals.gilda[c] * (1 + opts.buffer);
    const here: CombinedStep[] = [];
    const place = (p: (typeof plans)[number]) => {
      const s = p.steps[p.next++];
      here.push(s);
      spentAbs += s.abs;
      spentGilda += s.gilda;
      p.placed += s.abs;
    };
    // A step already done was done by its own chapter at the latest, and is paid for.
    for (const p of plans) while (p.steps[p.next]?.done && p.steps[p.next].from <= c) place(p);
    for (;;) {
      const able = plans.filter((p) => {
        const s = p.steps[p.next];
        if (!s || s.from > c) return false;
        if (s.done || c === last) return true;
        // Nothing still to do is placed in a chapter the player has left behind.
        if (c < current) return false;
        return spentAbs + s.abs <= absLimit && spentGilda + s.gilda <= gildaLimit;
      });
      if (!able.length) break;
      // The plan that has had least of its ABS goes first, so the weapons keep pace.
      able.sort((x, y) => x.placed / (x.total || 1) - y.placed / (y.total || 1));
      place(able[0]);
    }
    out.push({
      chapter: c,
      steps: here,
      spentAbs: Math.round(spentAbs),
      spentGilda: Math.round(spentGilda),
      storyAbs: storyTotals.abs[c],
      storyGilda: storyTotals.gilda[c],
      grindAbs: Math.max(0, Math.round(spentAbs - storyTotals.abs[c])),
      grindGilda: Math.max(0, Math.round(spentGilda - storyTotals.gilda[c])),
    });
  }
  return out;
}
