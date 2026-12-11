// A combined plan: several weapon plans fitted together on what the story pays. Each plan is made
// as if it had the story's ABS and gilda to itself; this works out, chapter by chapter, which of
// their steps the story (plus the grinding the player allows) pays for when they share it. It is a
// quick calculation over the plans as they are, not a new solve: steps stay in their plan's order,
// one that doesn't fit yet waits for a later chapter, and a work step that only fits in part is
// split, so the weapon still gets somewhere in the chapter.
import { COMBINE_PATH } from "../../guide/edit/paths";
import { storyTotals } from "@/lib/planner/story/story";
import { unfilled } from "@/lib/planner/simulate";
import {
  getWeapon,
  isCoin,
  itemFirstIndex,
  sectionIndex,
  synthSourceByName,
} from "@/lib/planner/inputs/sources";
import { acquireGilda, type Stage } from "@/lib/planner/types";
import { deriveBuild, problems, type DerivedBuild } from "../../guide/derive";
import { isStoryPlan } from "./load";
import { freeTitle, newGuideId } from "../../guide/edit/ops";
import { endsAsStrong } from "../../planner/to-guide/split";
import { firstFloorGoal } from "@/lib/weapons/goals";
import type { Guide, Step } from "../../guide/types";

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
  /**
   * Levels done ahead (see `levelAhead`): the later chapter the plan has this levelling in. The
   * step is placed here because the weapon is held and the story has paid for the levels already.
   */
  ahead?: number;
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

interface CombinedOptions {
  /** Grinding the player accepts in every chapter, as a share of what the story pays (0.3 = 30%). */
  buffer: number;
  /**
   * Whose step goes next while a chapter's pay lasts: `strength` (the default), a weapon short of
   * what the next chapter's first floor calls for before the others, the closest to it first, so
   * that as many as can be are strong enough by the chapter's end; `share`, the plan that has had
   * the least of what it costs, so that every weapon gets as far through its plan as the others
   * (Combine plans until 2026-12-11).
   */
  turns?: "strength" | "share";
  /** The chapter the player is in: steps not done yet are never placed before it. */
  current?: number;
  isDone?: (guide: Guide, step: Step) => boolean;
  derive?: (guide: Guide) => DerivedBuild;
  /**
   * Levels float: a weapon that is held is levelled as soon as the story has paid for it, ahead of
   * the chapter its plan has the levels in (see `levelAhead`). Off unless asked for.
   */
  levelAhead?: boolean;
  /**
   * A side weapon whose step doesn't fit yet is bought and levelled in the chapter, in a prepare
   * step, when that much fits; its items and the synthing wait with the step (see `madeAhead`).
   * Off unless asked for.
   */
  makeAhead?: boolean;
  /**
   * Coins float: an ability's coin goes on the weapon as soon as the story has paid for it, ahead
   * of the step its plan has it in (see `coinsAhead`). Off unless asked for.
   */
  coinsAhead?: boolean;
}

/** The grinding buffer a combined plan starts with: what a Balanced plan allows itself. */
export const DEFAULT_BUFFER = 0.3;

/** The story plans among `guides` (see `isStoryPlan`): what a combined plan is made of. */
export const combinedPlans = (guides: Guide[]): Guide[] => guides.filter(isStoryPlan);

/** `b` ends as the same weapon with every stat and ability `a` ends with, for no more ABS. */
const asGood = (a: DerivedBuild, b: DerivedBuild): boolean =>
  endsAsStrong(a, b) && b.total.abs <= a.total.abs + 0.5;

/** A plan while it is being fitted in: its guide (steps may be split) and how far it has got. */
interface Working {
  source: Guide;
  guide: Guide;
  derived: DerivedBuild;
  /** The next step to place. */
  next: number;
  /** The start weapon's price, paid with the first step placed. */
  acquire: number;
  /** ABS and gilda of the whole plan, and of the steps placed so far. */
  total: number;
  totalGilda: number;
  placed: number;
  gilda: number;
  /** For each part split off a step while fitting, the id of the plan's own step it came from. */
  origin: Map<string, string>;
}

const keyOf = (r: unknown) => JSON.stringify(r);

/**
 * The plan with the first side weapon of its step at `index` that isn't made yet bought and
 * levelled ahead: a prepare step before the step holds it without what goes into it last, and the
 * step's sphere takes those items when it is synthed (`itemsHere`). Nothing when the step has no
 * such side weapon, when the side weapon takes no items last (then it is no smaller than the part
 * `partOf` gives), or when the simulator doesn't give as good a build at the same cost.
 */
function madeAhead(
  p: Working,
  index: number,
  derive: (g: Guide) => DerivedBuild,
): { guide: Guide; derived: DerivedBuild; prep: Step } | null {
  const s = p.guide.steps[index];
  const at = s?.build?.synths.findIndex((x) => x.kind === "sphere" && !x.prepared) ?? -1;
  if (!s?.build || at < 0) return null;
  const sphere = s.build.synths[at];
  if (sphere.kind !== "sphere") return null;
  const bare = unfilled(sphere.recipe);
  if (keyOf(bare) === keyOf(sphere.recipe)) return null;
  const side = bare.stages[bare.stages.length - 1];
  const taken = new Set(p.guide.steps.map((x) => x.id));
  let id = `make-${side.weaponId}-${s.build.weaponId}`;
  for (let n = 2; taken.has(id); n++) id = `make-${side.weaponId}-${s.build.weaponId}-${n}`;
  const main = getWeapon(s.build.weaponId).name;
  const prep: Step = {
    id,
    title: `${getWeapon(side.weaponId).name} +${side.levelTo} for ${main}`,
    notes: "",
    ...(s.chapterId ? { chapterId: s.chapterId } : {}),
    ...(s.sinceChapterId ? { sinceChapterId: s.sinceChapterId } : {}),
    entries: [],
    prepare: { weaponId: s.build.weaponId, recipes: [bare] },
  };
  const synths = s.build.synths.map((x, n) =>
    n === at ? { ...sphere, prepared: true, itemsHere: true } : x,
  );
  const steps = [...p.guide.steps];
  steps.splice(index, 1, prep, { ...s, build: { ...s.build, synths } });
  const guide: Guide = { ...p.guide, steps };
  const derived = derive(guide);
  if (problems(derived) || !asGood(p.derived, derived)) return null;
  if (derived.total.gilda > p.derived.total.gilda + 0.5) return null;
  return { guide, derived, prep };
}

/**
 * A plan fitted before with side weapons made ahead, as it was before that: each prepare step that
 * only buys and levels a side weapon (and isn't done yet) gives it back to the step that synths
 * it, so the plans are fitted from the same start every time. The same guide when it has none.
 */
function rejoined(guide: Guide, isDone: (s: Step) => boolean): Guide {
  let steps = guide.steps;
  for (const prep of guide.steps) {
    if (!prep.prepare || isDone(prep)) continue;
    const left = [...prep.prepare.recipes];
    let changed = false;
    let next = steps;
    for (const r of prep.prepare.recipes) {
      const from = next.indexOf(next.find((x) => x.id === prep.id)!);
      const user = next.findIndex(
        (x, n) =>
          n > from &&
          !isDone(x) &&
          !!x.build?.synths.some(
            (u) => u.kind === "sphere" && u.itemsHere && keyOf(unfilled(u.recipe)) === keyOf(r),
          ),
      );
      if (user < 0) continue;
      const step = next[user];
      let given = false;
      const synths = step.build!.synths.map((u) => {
        if (given || u.kind !== "sphere" || !u.itemsHere) return u;
        if (keyOf(unfilled(u.recipe)) !== keyOf(r)) return u;
        given = true;
        return { kind: "sphere" as const, recipe: u.recipe };
      });
      next = next.map((x, n) => (n === user ? { ...step, build: { ...step.build!, synths } } : x));
      left.splice(left.indexOf(r), 1);
      changed = true;
    }
    if (!changed) continue;
    steps = left.length
      ? next.map((x) =>
          x.id === prep.id ? { ...prep, prepare: { ...prep.prepare!, recipes: left } } : x,
        )
      : next.filter((x) => x.id !== prep.id);
  }
  return steps === guide.steps ? guide : { ...guide, steps };
}

/**
 * The plan with the first part split off its step at `index`: the first `k` of `synths` (the
 * step's own, in the order to take them) with the weapon at `level`, as a step of its own before
 * what is left of the step. Nothing when that is the whole step or none of it, or when the
 * simulator doesn't give as good a build that way.
 */
function partOf(
  p: Working,
  index: number,
  synths: Stage["synths"],
  k: number,
  level: number,
  derive: (g: Guide) => DerivedBuild,
): { guide: Guide; derived: DerivedBuild; part: Step; rest: Step } | null {
  const s = p.guide.steps[index];
  if (!s?.build) return null;
  const { weaponId, levelTo } = s.build;
  const held = p.derived.steps.get(s.id)?.start?.level ?? 0;
  if ((k === synths.length && level === levelTo) || (k === 0 && level === held)) return null;
  const taken = new Set(p.guide.steps.map((x) => x.id));
  let id = `${weaponId}+${level}`;
  for (let n = 2; taken.has(id); n++) id = `${weaponId}+${level}-${n}`;
  const part: Step = {
    id,
    title: getWeapon(weaponId).name,
    notes: "",
    ...(s.chapterId ? { chapterId: s.chapterId } : {}),
    ...(s.sinceChapterId ? { sinceChapterId: s.sinceChapterId } : {}),
    // (Its section too: saved, a part is a step of its own, and fitted again `tidy` must not join
    // it with a step the plan has at another point of the chapter.)
    ...(s.sectionId ? { sectionId: s.sectionId } : {}),
    ...(s.sinceSectionId ? { sinceSectionId: s.sinceSectionId } : {}),
    entries: [],
    build: { weaponId, levelTo: level, synths: synths.slice(0, k) },
  };
  const rest: Step = { ...s, build: { ...s.build, synths: synths.slice(k) } };
  const steps = [...p.guide.steps];
  steps.splice(index, 1, part, rest);
  const guide: Guide = { ...p.guide, steps };
  const derived = derive(guide);
  if (problems(derived) || !asGood(p.derived, derived)) return null;
  return { guide, derived, part, rest };
}

/**
 * Fits the plans' steps into the chapters. What the story has paid by a chapter, plus the buffer,
 * is handed out a small part at a time: the plan that has had the least of what it costs places
 * the next part of its next step (its first side weapon with just the levels its SP needs, or one
 * level), then the plan that is now furthest behind, and so on until nothing more fits. So the
 * weapons are equally far through their plans, however large their steps. A step can only be
 * placed once it can be done, and parts of a step that land in the same chapter are one step
 * again. In the last chapter any plan has a step in, everything left is placed, and what the story
 * doesn't pay is the grinding. Chapters run from the first with a step to that last one.
 */
export function combinePlans(guides: Guide[], opts: CombinedOptions): CombinedPlan {
  const derive = opts.derive ?? deriveBuild;
  const current = opts.current ?? 1;
  const isDone = (w: Working, s: Step) => opts.isDone?.(w.source, s) ?? false;
  // (A plan combined before keeps the chapter each step can be done from in `sinceChapterId`.)
  const chapterOf = (s: Step) => Math.min(8, Math.max(1, Number(s.sinceChapterId ?? s.chapterId)));
  const plans = combinedPlans(guides).map((source): Working => {
    const guide = rejoined(source, (s) => opts.isDone?.(source, s) ?? false);
    const derived = derive(guide);
    const a = source.build!.acquire;
    return {
      source,
      guide,
      derived,
      next: 0,
      acquire: acquireGilda(a),
      total: derived.total.abs,
      totalGilda: derived.total.gilda,
      placed: 0,
      gilda: 0,
      origin: new Map(),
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
   * Splits the smallest first part off the plan's next step, if that part costs no more than what
   * is left: its first side weapon (or item) with the least level that pays its SP, or else one
   * level alone. An ability's coin goes last: it is most of what an early chapter pays in gilda
   * (1,500 of chapter 2's 3,024), and several plans that open with one would leave the others with
   * nothing there, so the weapons get their side weapons first. Returns whether it did; not when the
   * step can't be made smaller.
   */
  const split = (p: Working, absLeft: number, gildaLeft: number): boolean => {
    const s = nextOf(p);
    if (!s?.build) return false;
    const { levelTo } = s.build;
    const coinsLast = [
      ...s.build.synths.filter((x) => !isCoin(x)),
      ...s.build.synths.filter(isCoin),
    ];
    // In the plan's own order too, should the simulator not take the coins last.
    const orders = coinsLast.some((x, i) => x !== s.build!.synths[i])
      ? [coinsLast, s.build.synths]
      : [s.build.synths];
    const held = p.derived.steps.get(s.id)?.start?.level ?? 0;
    const tryPart = (synths: typeof coinsLast, k: number, level: number) => {
      const made = partOf(p, p.next, synths, k, level, derive);
      if (!made) return null;
      const c = made.derived.steps.get(made.part.id)?.cost;
      const cost = { abs: c?.abs ?? 0, gilda: (c?.gilda ?? 0) + (p.next === 0 ? p.acquire : 0) };
      return { ...made, fits: cost.abs <= absLeft && cost.gilda <= gildaLeft };
    };
    // The first side weapon or item at the least level that works, then a level alone. A step that
    // is no more than that first part (as a part a combined plan saved is) is not made smaller: it
    // is placed whole when it fits, as it was when it was that part.
    const whole = costOf(p, s);
    const wholeFits = whole.abs <= absLeft && whole.gilda <= gildaLeft;
    // A first side weapon or item in either order before a level alone: a level part first would
    // leave the coin for later here, while the plan saved with that part and fitted again would
    // place it.
    const tries = [
      ...orders.filter((x) => x.length).map((synths) => ({ synths, k: 1 })),
      { synths: orders[0], k: 0 },
    ];
    for (const { synths, k } of tries)
      for (let level = k ? held : held + 1; level <= levelTo; level++) {
        if (k === synths.length && level === levelTo) {
          if (wholeFits) return false;
          break;
        }
        const part = tryPart(synths, k, level);
        if (!part) continue;
        if (part.fits) {
          p.origin.set(part.part.id, p.origin.get(s.id) ?? s.id);
          p.guide = part.guide;
          p.derived = part.derived;
          return true;
        }
        // A higher level only costs more.
        break;
      }
    return false;
  };

  /**
   * Moves the ability coins of the plan's next step into its next work step (on the same weapon
   * or the one after), when the simulator gives as good a build that way: not past a build-up
   * into a weapon whose own ability would cancel the coin's. A step that was only the coin is
   * gone then. Returns whether it did.
   */
  const deferCoins = (p: Working): boolean => {
    const s = nextOf(p);
    if (!s?.build) return false;
    const coins = s.build.synths.filter(isCoin);
    const to = p.guide.steps.findIndex((x, n) => n > p.next && !!x.build);
    if (!coins.length || to < 0) return false;
    const rest = s.build.synths.filter((x) => !isCoin(x));
    const held = p.derived.steps.get(s.id)?.start?.level ?? 0;
    const steps = [...p.guide.steps];
    const later = steps[to];
    steps[to] = {
      ...later,
      build: { ...later.build!, synths: [...later.build!.synths, ...coins] },
    };
    if (!rest.length && s.build.levelTo <= held) steps.splice(p.next, 1);
    else steps[p.next] = { ...s, build: { ...s.build, synths: rest } };
    const guide: Guide = { ...p.guide, steps };
    const derived = derive(guide);
    if (problems(derived) || !asGood(p.derived, derived)) return false;
    p.guide = guide;
    p.derived = derived;
    return true;
  };

  const chapters: CombinedChapter[] = [];
  // (What is spent so far, here for the limits; each chapter's totals are counted at the end.)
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
      p.gilda += cost.gilda;
      p.next++;
    };
    /** The plan's next step can be done in this chapter (and is still to do, or is done already). */
    const due = (p: Working) => {
      const s = nextOf(p);
      return !!s && chapterOf(s) <= c;
    };
    // A step already done was done by its own chapter at the latest, and is paid for.
    for (const p of plans) while (due(p) && isDone(p, nextOf(p)!)) place(p);
    // The plan that has had the least of what it costs goes first, so the weapons keep pace.
    const share = (p: Working) => (p.placed + p.gilda) / (p.total + p.totalGilda || 1);
    const byShare = (x: Working, y: Working) => share(x) - share(y);
    /**
     * How far the weapon the plan holds now is from what the next chapter's first floor calls for
     * (`firstFloorGoal`, the planner's own goal): its Attack as a share of the goal, 1 when it
     * meets it. Its steps are what makes it strong by the chapter's end, so a weapon short of it
     * goes first, the closest to it first (asked 2026-12-11: taking turns by share alone left
     * most of the plans' weapons short of the next floor once several plans were combined, 55% of
     * the chapter ends of every set of the Balanced plans at 10% grinding, 36% this way; the
     * furthest short first spread the pay so that each ended just short, 63%).
     */
    const strength = (p: Working): number => {
      const steps = p.guide.steps;
      let held: { weaponId: string; at: number } | undefined;
      for (let i = p.next - 1; i >= 0 && !held; i--) {
        const s = steps[i];
        const d = p.derived.steps.get(s.id);
        if (s.build && d) held = { weaponId: s.build.weaponId, at: d.stats.at };
        else if (s.buildUp && d) {
          const after = steps.slice(i + 1).find((x) => x.build);
          const start = after && p.derived.steps.get(after.id)?.start;
          held = { weaponId: s.buildUp.weaponId, at: start?.stats.at ?? d.stats.at };
        }
      }
      const start = p.source.build;
      held ??= start ? { weaponId: start.weaponId, at: start.stats.at } : undefined;
      const goal = held ? firstFloorGoal(held.weaponId, c + 1) : 0;
      return held && goal ? Math.min(1, held.at / goal) : 1;
    };
    const byNeed = (x: Working, y: Working) => {
      if (opts.turns === "share") return byShare(x, y);
      const a = strength(x);
      const b = strength(y);
      if (a < 1 !== b < 1) return a < 1 ? -1 : 1;
      return a < 1 && a !== b ? b - a : byShare(x, y);
    };
    const canPlace = c >= current && c < last;
    /** Plans that can take nothing more in this chapter. */
    const full = new Set<Working>();
    /**
     * The first side weapon of the plan's next step, which doesn't fit, is bought and levelled
     * here, if that much does: the prepare step is placed, and the step stays next.
     */
    const makeOne = (p: Working): boolean => {
      const made = madeAhead(p, p.next, derive);
      const c = made?.derived.steps.get(made.prep.id)?.cost;
      const gilda = (c?.gilda ?? 0) + (p.next === 0 ? p.acquire : 0);
      if (!made || !c || c.abs > absLimit - spentAbs || gilda > gildaLimit - spentGilda)
        return false;
      p.guide = made.guide;
      p.derived = made.derived;
      place(p);
      return true;
    };
    for (;;) {
      const open = plans.filter((p) => due(p) && !full.has(p));
      if (!open.length) break;
      const p = open.sort(byNeed)[0];
      const s = nextOf(p)!;
      // The last chapter takes everything; a step already done is where it was done.
      if (c === last || isDone(p, s)) {
        place(p);
        continue;
      }
      // Nothing still to do is placed in a chapter the player has left behind.
      if (!canPlace) {
        full.add(p);
        continue;
      }
      const cost = costOf(p, s);
      const absLeft = absLimit - spentAbs;
      const gildaLeft = gildaLimit - spentGilda;
      // A build-up costs nothing. Anything else goes in a small part at a time, so that what a
      // chapter pays is shared evenly; whole only when it can't be made smaller.
      if (cost.abs === 0 && cost.gilda === 0) place(p);
      else if (split(p, absLeft, gildaLeft)) place(p);
      else if (cost.abs <= absLeft && cost.gilda <= gildaLeft) place(p);
      else {
        // A coin that can't be paid yet doesn't hold the weapon up: it goes with the plan's
        // next work step, and the plan carries on (if what is left of this step fits, or the
        // coin was all of it).
        const before = { guide: p.guide, derived: p.derived };
        const moved = cost.gilda > gildaLeft && deferCoins(p);
        const now = nextOf(p);
        const rest = moved && now?.id === s.id ? costOf(p, now) : undefined;
        if (!moved) full.add(p);
        else if (!rest) continue;
        else if (split(p, absLeft, gildaLeft)) place(p);
        else if (rest.abs <= absLeft && rest.gilda <= gildaLeft) place(p);
        else {
          p.guide = before.guide;
          p.derived = before.derived;
          full.add(p);
        }
      }
    }
    // What is left when no step and no part of one fits any more goes to side weapons made ahead,
    // the plan furthest behind first: they never take what a step could have had here.
    if (opts.makeAhead && canPlace) {
      const done = new Set<Working>();
      for (;;) {
        const open = plans.filter((p) => due(p) && !done.has(p) && !isDone(p, nextOf(p)!));
        if (!open.length) break;
        const p = open.sort(byShare)[0];
        if (!makeOne(p)) done.add(p);
      }
    }
    chapters.push({
      chapter: c,
      steps: here,
      spentAbs: 0,
      spentGilda: 0,
      storyAbs: storyTotals.abs[c],
      storyGilda: storyTotals.gilda[c],
      grindAbs: 0,
      grindGilda: 0,
    });
  }
  // (On whole steps: the parts a step was placed in are one step again first.)
  if (opts.coinsAhead || opts.levelAhead) for (const p of plans) tidy(p, chapters, derive);
  if (opts.coinsAhead) coinsAhead(plans, chapters, current, derive);
  if (opts.levelAhead) levelAhead(plans, chapters, current, derive);
  for (const p of plans) tidy(p, chapters, derive);
  let abs = 0;
  let gilda = 0;
  for (const ch of chapters) {
    for (const s of ch.steps) {
      abs += s.abs;
      gilda += s.gilda;
    }
    ch.spentAbs = Math.round(abs);
    ch.spentGilda = Math.round(gilda);
    ch.grindAbs = Math.max(0, Math.round(abs - ch.storyAbs));
    ch.grindGilda = Math.max(0, Math.round(gilda - ch.storyGilda));
  }
  return { chapters, plans: plans.map((p) => ({ source: p.source, guide: p.guide })) };
}

/**
 * Coins float. A plan has an ability's coin in the step it can pay for it in (a plan buys them
 * as soon as sold, or from `coinsFrom`), but a coin
 * can go on the weapon as soon as it is sold: so where a chapter ends with gilda the story has paid
 * and no step has used, a coin of a later step goes into the plan's last work step there, the
 * earliest chapter first. Only into what the story has paid by every chapter up to the coin's own
 * step (never the grinding buffer), never into a chapter the player has left or a step done or
 * from one, not before the coin is sold, and only when the simulator gives as good a build (not
 * when a build-up into a weapon whose own ability cancels the coin's comes in between). A step
 * that was only the coin is gone then.
 */
function coinsAhead(
  plans: Working[],
  chapters: CombinedChapter[],
  current: number,
  derive: (g: Guide) => DerivedBuild,
) {
  const costOf = (d: DerivedBuild, s: Step) => d.steps.get(s.id)?.cost ?? { abs: 0, gilda: 0 };
  /** Moves one coin of the plan's later steps into chapter `ci`, if one fits there. */
  const moveOne = (p: Working, ci: number): boolean => {
    const here = chapters[ci];
    const ti = here.steps.findLastIndex((x) => x.guide === p.source && !x.done && !!x.step.build);
    if (ti < 0) return false;
    const target = here.steps[ti];
    // Gilda spent by the end of each chapter.
    const spent: number[] = [];
    chapters.forEach((ch, n) => {
      spent[n] = (spent[n - 1] ?? 0) + ch.steps.reduce((m, x) => m + x.gilda, 0);
    });
    for (let cj = ci + 1; cj < chapters.length; cj++) {
      let room = Infinity;
      for (let n = ci; n < cj; n++) room = Math.min(room, chapters[n].storyGilda - spent[n]);
      if (room <= 0) return false;
      for (const [si, source] of chapters[cj].steps.entries()) {
        if (source.guide !== p.source || source.done || !source.step.build) continue;
        const coin = source.step.build.synths.find(isCoin);
        const sold = coin?.kind === "item" && synthSourceByName.get(coin.name);
        if (!coin || !sold || sold.price === undefined || sold.price > room) continue;
        if ((sold.fromChapter ?? 99) > target.from) continue;
        const section = target.step.sectionId && sectionIndex.get(target.step.sectionId);
        if (typeof section === "number" && itemFirstIndex(sold.name) > section) continue;
        const tb = target.step.build!;
        const sb = source.step.build;
        const moved: Step = { ...target.step, build: { ...tb, synths: [...tb.synths, coin] } };
        const synths = sb.synths.filter((x) => x !== coin);
        const held = p.derived.steps.get(source.step.id)?.start?.level ?? 0;
        const gone = !synths.length && sb.levelTo <= held;
        const left: Step = { ...source.step, build: { ...sb, synths } };
        const steps = p.guide.steps.flatMap((x) =>
          x === target.step ? [moved] : x === source.step ? (gone ? [] : [left]) : [x],
        );
        const guide: Guide = { ...p.guide, steps };
        const derived = derive(guide);
        if (problems(derived) || !asGood(p.derived, derived)) continue;
        const was = {
          target: costOf(p.derived, target.step),
          source: costOf(p.derived, source.step),
        };
        const now = { target: costOf(derived, moved), source: costOf(derived, left) };
        here.steps[ti] = {
          ...target,
          step: moved,
          abs: target.abs + now.target.abs - was.target.abs,
          gilda: target.gilda + now.target.gilda - was.target.gilda,
        };
        if (gone) chapters[cj].steps.splice(si, 1);
        else
          chapters[cj].steps[si] = {
            ...source,
            step: left,
            abs: source.abs + now.source.abs - was.source.abs,
            gilda: source.gilda + now.source.gilda - was.source.gilda,
          };
        p.guide = guide;
        p.derived = derived;
        return true;
      }
    }
    return false;
  };
  for (let ci = 0; ci < chapters.length - 1; ci++) {
    if (chapters[ci].chapter < current) continue;
    for (const p of plans) while (moveOne(p, ci));
  }
}

/**
 * Levelling floats. A plan has a weapon's levels in the chapter of the step they belong to, but a
 * weapon can be levelled from the moment it is held, and ABS comes in all the time: so where a
 * chapter ends with ABS the story has paid and no step has used, the weapons held there get their
 * next levels ahead of time, taking turns a level at a time, so that they come on evenly. Only levels move (side weapons and items stay with their step, build-ups too), only
 * into what the story has paid by every chapter up to the step's own (never the grinding buffer:
 * nobody grinds for a level the next chapter pays for anyway), and never into a chapter the player
 * has left. The levels are a step of their own, marked `ahead`.
 */
function levelAhead(
  plans: Working[],
  chapters: CombinedChapter[],
  current: number,
  derive: (g: Guide) => DerivedBuild,
) {
  // ABS spent by the end of each chapter.
  const spent: number[] = [];
  chapters.forEach((ch, i) => {
    spent[i] = (spent[i - 1] ?? 0) + ch.steps.reduce((n, s) => n + s.abs, 0);
  });
  /** How far through its plan the weapon is by the end of chapter `ci`. */
  const share = (p: Working, ci: number) => {
    let had = 0;
    for (const ch of chapters.slice(0, ci + 1))
      for (const s of ch.steps) if (s.guide === p.source) had += s.abs + s.gilda;
    return had / (p.total + p.totalGilda || 1);
  };
  /** Places the plan's next level in chapter `ci`, if it has one that fits there. */
  const levelOne = (p: Working, ci: number): boolean => {
    // The plan's next step after this chapter: work on a weapon it holds here already.
    const cj = chapters.findIndex((ch, n) => n > ci && ch.steps.some((s) => s.guide === p.source));
    if (cj < 0) return false;
    const at = chapters[cj].steps.findIndex((s) => s.guide === p.source);
    const entry = chapters[cj].steps[at];
    const index = p.guide.steps.indexOf(entry.step);
    const build = entry.step.build;
    // (A side weapon made ahead in between is no work on the weapon in hand.)
    const before = p.guide.steps.slice(0, index).findLast((x) => !x.prepare);
    if (!build || entry.done || !before) return false;
    if ((before.buildUp ?? before.build)?.weaponId !== build.weaponId) return false;
    const held = p.derived.steps.get(entry.step.id)?.start?.level;
    if (held === undefined || build.levelTo <= held) return false;
    let room = Infinity;
    for (let n = ci; n < cj; n++) room = Math.min(room, chapters[n].storyAbs - spent[n]);
    if (room <= 0) return false;
    const here = chapters[ci];
    const place = (s: CombinedStep) => {
      const after = here.steps.findLastIndex((x) => x.guide === p.source);
      here.steps.splice(after < 0 ? here.steps.length : after + 1, 0, s);
      for (let n = ci; n < cj; n++) spent[n] += s.abs;
    };
    // A step that is due here but was put later isn't ahead of anything.
    const ahead = entry.from > here.chapter ? { ahead: entry.from } : {};
    const from = Math.min(entry.from, here.chapter);
    for (let level = held + 1; level <= build.levelTo; level++) {
      // The last level of a step that is nothing but levels: the step itself moves.
      if (!build.synths.length && level === build.levelTo) {
        if (entry.abs > room) return false;
        chapters[cj].steps.splice(at, 1);
        place({ ...entry, from, ...ahead });
        return true;
      }
      const made = partOf(p, index, build.synths, 0, level, derive);
      if (!made) continue;
      const abs = made.derived.steps.get(made.part.id)?.cost.abs ?? 0;
      if (abs > room) return false;
      p.guide = made.guide;
      p.derived = made.derived;
      const rest = made.derived.steps.get(made.rest.id)?.cost;
      chapters[cj].steps[at] = {
        ...entry,
        step: made.rest,
        abs: rest?.abs ?? 0,
        gilda: rest?.gilda ?? 0,
      };
      p.origin.set(made.part.id, p.origin.get(made.rest.id) ?? made.rest.id);
      place({ guide: p.source, step: made.part, from, abs, gilda: 0, done: false, ...ahead });
      return true;
    }
    return false;
  };
  for (let ci = 0; ci < chapters.length - 1; ci++) {
    if (chapters[ci].chapter < current) continue;
    const full = new Set<Working>();
    // The weapons take turns, a level each: the one with the fewest levels ahead here goes first,
    // and of those the one that has had the least of what its plan costs.
    const levels = new Map<Working, number>();
    const got = (p: Working) => levels.get(p) ?? 0;
    for (;;) {
      const open = plans.filter((p) => !full.has(p));
      if (!open.length) break;
      const p = open.sort((x, y) => got(x) - got(y) || share(x, ci) - share(y, ci))[0];
      if (levelOne(p, ci)) levels.set(p, got(p) + 1);
      else full.add(p);
    }
  }
}

/**
 * Work on one weapon that ended up in the same chapter is one step again: the parts of a step
 * that was split, or two of the plan's steps that can be done from the same chapter (see below).
 * Steps already done are
 * left as they are, and levels done ahead stay a step of their own (they are not what the plan asks
 * for in this chapter), joined only with each other. A step that takes in work of an earlier
 * chapter says so (`from`, and `sinceChapterId` when it is saved). Kept only when the simulator
 * still gives the same build.
 */
function tidy(p: Working, chapters: CombinedChapter[], derive: (g: Guide) => DerivedBuild) {
  const steps = [...p.guide.steps];
  const lists = chapters.map((c) => [...c.steps]);
  let merged = false;
  for (const list of lists) {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.guide !== p.source || a.done || !a.step.build) continue;
      // The plan's next entry in this chapter.
      const j = list.findIndex((x, n) => n > i && x.guide === p.source);
      const b = list[j];
      if (!b || b.done || b.step.build?.weaponId !== a.step.build.weaponId) continue;
      if (a.ahead !== b.ahead) continue;
      // The parts of one of the plan's own steps are joined (`origin`); two of its steps only when
      // both can be done from the same chapter. Otherwise the step would claim that all its work
      // can be done from the earlier one's chapter (a step of chapter 2 joined into one of chapter
      // 3), and a saved combined plan fitted again would pull the later work there. Nor two steps
      // the plan has at different points of one chapter (`splitWithinChapters`, `sectionId`).
      const originOf = (id: string) => p.origin.get(id) ?? id;
      if (originOf(a.step.id) !== originOf(b.step.id)) {
        if (a.from !== b.from) continue;
        // (A step a saved combined plan moved to a later chapter keeps the section it had.)
        const section = (id: string) => {
          const s = p.source.steps.find((x) => x.id === originOf(id));
          return s?.sinceSectionId ?? s?.sectionId;
        };
        const [sa, sb] = [section(a.step.id), section(b.step.id)];
        if (sa && sb && sa !== sb) continue;
      }
      // The later step keeps its id (and its place in the story): the earlier one joins it.
      // A step that is whole again has its synths in the plan's own order (its parts may have
      // been taken in another, see `split`).
      const parts = [...a.step.build.synths, ...b.step.build!.synths];
      const own = p.source.steps.find((x) => x.id === b.step.id)?.build?.synths;
      const whole = own?.length === parts.length && own.every((x) => parts.includes(x));
      const from = Math.min(a.from, b.from);
      const step: Step = {
        ...b.step,
        ...(from < b.from ? { sinceChapterId: String(from) } : {}),
        build: { ...b.step.build!, synths: whole ? own! : parts },
      };
      steps.splice(steps.indexOf(a.step), 2, step);
      list[j] = { ...b, step, from, abs: a.abs + b.abs, gilda: a.gilda + b.gilda };
      list.splice(i, 1);
      merged = true;
      i--;
    }
  }
  if (!merged) return;
  const guide: Guide = { ...p.guide, steps };
  const derived = derive(guide);
  if (problems(derived) || !asGood(p.derived, derived)) return;
  p.guide = guide;
  p.derived = derived;
  chapters.forEach((c, n) => (c.steps = lists[n]));
}

/** How a collection's plans were fitted together: kept with it, for editing it later. */
type CollectionFit = NonNullable<NonNullable<Guide["collection"]>["fit"]>;

/**
 * The Combine tab's address for editing a saved combined plan (without the site's base path): its
 * plans picked, the fit it was saved with, and `replace` so that saving changes it in place.
 */
export function editCombinedHref(guides: Guide[]): string {
  const collection = guides[0]?.collection;
  if (!collection) return COMBINE_PATH;
  const fit = collection.fit;
  const percent = Math.round((fit?.buffer ?? DEFAULT_BUFFER) * 100);
  const query = [
    `plans=${guides.map((g) => encodeURIComponent(g.id)).join(",")}`,
    `replace=${encodeURIComponent(collection.id)}`,
    ...(percent !== Math.round(DEFAULT_BUFFER * 100) ? [`buffer=${percent}`] : []),
    ...(fit && !fit.ahead ? ["ahead=off"] : []),
  ];
  return `${COMBINE_PATH}?${query.join("&")}`;
}

/** A plan's own note on grinding ("Grind about 454 ABS more than the story gives by this point."). */
const OWN_GRINDING = /(?:Grind|Farm) about [\d,]+ (?:ABS|gilda) more than [^.]*\.\s*/g;

interface CombinedCopy {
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
    /** The collection being edited: the copies stay in it (a new collection otherwise). */
    collectionId?: string;
    /** How the plans were fitted, kept on the collection for editing it later. */
    fit?: CollectionFit;
  },
): CombinedCopy[] {
  const newId = opts.newId ?? newGuideId;
  const collection = {
    id: opts.collectionId ?? newId(),
    name: opts.name,
    ...(opts.fit ? { fit: opts.fit } : {}),
  };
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
        // The chapter the step can be done from stays known, for fitting the plans again.
        const since = step.sinceChapterId ?? step.chapterId;
        const sinceSection =
          step.sinceSectionId ?? (step.sinceChapterId ? undefined : step.sectionId);
        const {
          sectionId: _section,
          sinceChapterId: _since,
          sinceSectionId: _sinceSection,
          ...rest
        } = step;
        const later = chapter !== undefined && since && since !== String(chapter);
        return {
          ...(moved ? rest : { ...rest, ...(step.sectionId ? { sectionId: step.sectionId } : {}) }),
          ...(chapter !== undefined ? { chapterId: String(chapter) } : {}),
          ...(later ? { sinceChapterId: since } : {}),
          ...(later && sinceSection ? { sinceSectionId: sinceSection } : {}),
          notes: step.notes.replace(OWN_GRINDING, "").trim(),
        };
      }),
      createdAt: now,
      updatedAt: now,
    };
    return { guide, source };
  });
}
