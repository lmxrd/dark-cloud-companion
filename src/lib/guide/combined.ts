// A combined plan: several weapon plans fitted together on what the story pays. Each plan is made
// as if it had the story's ABS and gilda to itself; this works out, chapter by chapter, which of
// their steps the story (plus the grinding the player allows) pays for when they share it. It is a
// quick calculation over the plans as they are, not a new solve: steps stay in their plan's order,
// one that doesn't fit yet waits for a later chapter, and a work step that only fits in part is
// split, so the weapon still gets somewhere in the chapter.
import { storyTotals } from "@/lib/planner/story";
import { getWeapon } from "@/lib/planner/sources";
import { STAT_KEYS } from "@/lib/schemas";
import { deriveBuild, type DerivedBuild } from "./derive";
import { isStoryPlan } from "./load";
import { freeTitle, newGuideId } from "./ops";
import type { Guide, Step } from "./types";

export interface CombinedStep {
  /** The plan the step belongs to, as it was given. */
  guide: Guide;
  /** The step as the combined plan has it: the plan's own, or a part of one that was split. */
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

export interface CombinedPlan {
  chapters: CombinedChapter[];
  /** Each plan given, and the same plan with the steps the combined plan split. */
  plans: { source: Guide; guide: Guide }[];
}

export interface CombinedOptions {
  /** Grinding the player accepts in every chapter, as a share of what the story pays (0.3 = 30%). */
  buffer: number;
  /** The chapter the player is in: steps not done yet are never placed before it. */
  current?: number;
  isDone?: (guide: Guide, step: Step) => boolean;
  derive?: (guide: Guide) => DerivedBuild;
}

/** The grinding buffer a combined plan starts with: what a Balanced plan allows itself. */
export const DEFAULT_BUFFER = 0.3;

/** The story plans among `guides` (see `isStoryPlan`): what a combined plan is made of. */
export const combinedPlans = (guides: Guide[]): Guide[] => guides.filter(isStoryPlan);

const problems = (d: DerivedBuild) =>
  d.errors.length + [...d.steps.values()].reduce((n, s) => n + s.errors.length, 0);

/** `b` ends as the same weapon with every stat and ability `a` ends with, for no more ABS. */
function asGood(a: DerivedBuild, b: DerivedBuild): boolean {
  if (!a.final || !b.final || a.final.weaponId !== b.final.weaponId) return false;
  return (
    STAT_KEYS.every((k) => b.final!.stats[k] >= a.final!.stats[k]) &&
    a.final.abilities.every((x) => b.final!.abilities.includes(x)) &&
    b.total.abs <= a.total.abs + 0.5
  );
}

/** A plan while it is being fitted in: its guide (steps may be split) and how far it has got. */
interface Working {
  source: Guide;
  guide: Guide;
  derived: DerivedBuild;
  /** The next step to place. */
  next: number;
  /** The start weapon's price, paid with the first step placed. */
  acquire: number;
  /** ABS of the whole plan, and of the steps placed so far. */
  total: number;
  placed: number;
}

/**
 * Fits the plans' steps into the chapters. In each chapter the plans take turns (the one that has
 * had the smallest share of its ABS goes first) placing their next step, as long as it can be done
 * by then and everything placed so far stays within what the story has paid plus the buffer. When
 * no plan's next step fits whole, the first part of one that does fit is split off and placed:
 * its first side weapons with just the levels their SP needs, or some of its levels alone. In the
 * last chapter any plan has a step in, everything left is placed, and what the story doesn't pay is
 * the grinding. Chapters run from the first with a step to that last one.
 */
export function combinePlans(guides: Guide[], opts: CombinedOptions): CombinedPlan {
  const derive = opts.derive ?? deriveBuild;
  const current = opts.current ?? 1;
  const isDone = (w: Working, s: Step) => opts.isDone?.(w.source, s) ?? false;
  const chapterOf = (s: Step) => Math.min(8, Math.max(1, Number(s.chapterId)));
  const plans = combinedPlans(guides).map((source): Working => {
    const derived = derive(source);
    const a = source.build!.acquire;
    return {
      source,
      guide: source,
      derived,
      next: 0,
      acquire: a?.kind === "shop" ? a.price : a?.kind === "invent" ? a.gilda : 0,
      total: derived.total.abs,
      placed: 0,
    };
  });
  const all = plans.flatMap((p) => p.guide.steps);
  if (!all.length) return { chapters: [], plans: [] };
  const first = Math.min(...all.map(chapterOf));
  const last = Math.max(...all.map(chapterOf));

  const nextOf = (p: Working) => p.guide.steps[p.next] as Step | undefined;
  /** What the plan's next step costs (with the start weapon, if it is the first). */
  const costOf = (p: Working, s: Step) => {
    const c = p.derived.steps.get(s.id)?.cost;
    return { abs: c?.abs ?? 0, gilda: (c?.gilda ?? 0) + (p.next === 0 ? p.acquire : 0) };
  };

  /**
   * Splits the plan's next step so that its first part costs no more than what is left: as many of
   * its side weapons and items as fit, with the least level that pays their SP, or else as many
   * of its levels as fit. Returns whether it did.
   */
  const split = (p: Working, absLeft: number, gildaLeft: number): boolean => {
    const s = nextOf(p);
    if (!s?.build) return false;
    const { weaponId, levelTo, synths } = s.build;
    const held = p.derived.steps.get(s.id)?.start?.level ?? 0;
    const taken = new Set(p.guide.steps.map((x) => x.id));
    const tryPart = (k: number, level: number) => {
      // The whole step is no part of it, and neither is nothing at all.
      if ((k === synths.length && level === levelTo) || (k === 0 && level === held)) return null;
      let id = `${weaponId}+${level}`;
      for (let n = 2; taken.has(id); n++) id = `${weaponId}+${level}-${n}`;
      const part: Step = {
        id,
        title: getWeapon(weaponId).name,
        notes: "",
        ...(s.chapterId ? { chapterId: s.chapterId } : {}),
        entries: [],
        build: { weaponId, levelTo: level, synths: synths.slice(0, k) },
      };
      const rest: Step = { ...s, build: { ...s.build!, synths: synths.slice(k) } };
      const steps = [...p.guide.steps];
      steps.splice(p.next, 1, part, rest);
      const guide: Guide = { ...p.guide, steps };
      const derived = derive(guide);
      if (problems(derived) || !asGood(p.derived, derived)) return null;
      const c = derived.steps.get(id)?.cost;
      const cost = { abs: c?.abs ?? 0, gilda: (c?.gilda ?? 0) + (p.next === 0 ? p.acquire : 0) };
      return { guide, derived, fits: cost.abs <= absLeft && cost.gilda <= gildaLeft };
    };
    for (let k = synths.length; k >= 0; k--) {
      // With side weapons or items: the least level that pays for them. Levels alone: the most.
      const levels = Array.from({ length: levelTo - held + 1 }, (_, n) => held + n);
      for (const level of k > 0 ? levels : levels.reverse()) {
        const part = tryPart(k, level);
        if (!part) continue;
        if (part.fits) {
          p.guide = part.guide;
          p.derived = part.derived;
          return true;
        }
        // A higher level only costs more.
        if (k > 0) break;
      }
    }
    return false;
  };

  const chapters: CombinedChapter[] = [];
  let spentAbs = 0;
  let spentGilda = 0;
  for (let c = first; c <= last; c++) {
    const absLimit = storyTotals.abs[c] * (1 + opts.buffer);
    const gildaLimit = storyTotals.gilda[c] * (1 + opts.buffer);
    const here: CombinedStep[] = [];
    const place = (p: Working) => {
      const step = nextOf(p)!;
      const cost = costOf(p, step);
      here.push({
        guide: p.source,
        step,
        from: chapterOf(step),
        ...cost,
        done: isDone(p, step),
      });
      spentAbs += cost.abs;
      spentGilda += cost.gilda;
      p.placed += cost.abs;
      p.next++;
    };
    /** The plan's next step can be done in this chapter (and is still to do, or is done already). */
    const due = (p: Working) => {
      const s = nextOf(p);
      return !!s && chapterOf(s) <= c;
    };
    // A step already done was done by its own chapter at the latest, and is paid for.
    for (const p of plans) while (due(p) && isDone(p, nextOf(p)!)) place(p);
    // The plan that has had least of its ABS goes first, so the weapons keep pace.
    const byShare = (x: Working, y: Working) =>
      x.placed / (x.total || 1) - y.placed / (y.total || 1);
    /** Plans whose step was split in this chapter: once each, so a step isn't cut to crumbs. */
    const wasSplit = new Set<Working>();
    for (;;) {
      const open = plans.filter(due);
      const whole = open.filter((p) => {
        const s = nextOf(p)!;
        if (isDone(p, s) || c === last) return true;
        // Nothing still to do is placed in a chapter the player has left behind.
        if (c < current) return false;
        const cost = costOf(p, s);
        return spentAbs + cost.abs <= absLimit && spentGilda + cost.gilda <= gildaLimit;
      });
      if (whole.length) {
        place(whole.sort(byShare)[0]);
        continue;
      }
      if (c < current || c === last) break;
      // Nothing fits whole: the first part of one plan's step, if a part fits.
      const cut = open
        .filter((p) => !wasSplit.has(p))
        .sort(byShare)
        .find((p) => split(p, absLimit - spentAbs, gildaLimit - spentGilda));
      if (!cut) break;
      wasSplit.add(cut);
      place(cut);
    }
    chapters.push({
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
  return { chapters, plans: plans.map((p) => ({ source: p.source, guide: p.guide })) };
}

/** A plan's own note on grinding ("Grind about 454 ABS more than the story gives by this point."). */
const OWN_GRINDING = /(?:Grind|Farm) about [\d,]+ (?:ABS|gilda) more than [^.]*\.\s*/g;

export interface CombinedCopy {
  /** The plan as saved: a guide of the user's own in the collection. */
  guide: Guide;
  /** The plan it was made from. */
  source: Guide;
}

/**
 * The plans of a combined plan as guides to save: a copy of each plan (with the steps the combined
 * plan split) with every step in the chapter it was put in, all in one collection. A step moved to
 * another chapter loses the story section it was tied to, and the plans' own notes on grinding go
 * (they assumed the whole story; the combined plan's grinding is per chapter, for all the weapons
 * together).
 */
export function combinedCopies(
  combined: CombinedPlan,
  opts: {
    name: string;
    /** Titles already taken (the user's own guides): a copy with the same title gets a number. */
    taken: string[];
    /** For a built-in plan: its version, kept on the copy as its origin. */
    versionOf?: (plan: Guide) => string | undefined;
    newId?: () => string;
  },
): CombinedCopy[] {
  const newId = opts.newId ?? newGuideId;
  const collection = { id: newId(), name: opts.name };
  const placed = new Map<Guide, Map<string, number>>();
  for (const c of combined.chapters)
    for (const s of c.steps) {
      if (!placed.has(s.guide)) placed.set(s.guide, new Map());
      placed.get(s.guide)!.set(s.step.id, c.chapter);
    }
  const taken = [...opts.taken];
  const now = Date.now();
  return combined.plans.map(({ source, guide: fitted }) => {
    const chapterOf = placed.get(source) ?? new Map<string, number>();
    const title = freeTitle(source.title, taken);
    taken.push(title);
    const version = opts.versionOf?.(source);
    const copy = structuredClone(fitted);
    const guide: Guide = {
      ...copy,
      id: newId(),
      title,
      kind: "custom",
      ...(source.kind === "builtin" && version ? { from: { id: source.id, version } } : {}),
      collection,
      steps: copy.steps.map((step) => {
        const chapter = chapterOf.get(step.id);
        const moved = chapter !== undefined && String(chapter) !== step.chapterId;
        const { sectionId: _section, ...rest } = step;
        return {
          ...(moved ? rest : step),
          ...(chapter !== undefined ? { chapterId: String(chapter) } : {}),
          notes: step.notes.replace(OWN_GRINDING, "").trim(),
        };
      }),
      createdAt: now,
      updatedAt: now,
    };
    return { guide, source };
  });
}
