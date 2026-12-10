// Splitting a story guide's work steps by chapter after planning: a plan may give a weapon one work
// stage (plus an in-between one when its build-up waits for kills), so everything on it happens in
// the chapter its last part needs. Parts available earlier (spheres whose side weapons can be made,
// items on sale) move into an earlier step on the same weapon, after the build-up into it, when the
// story's ABS and gilda by then (plus the grind allowance) cover them and the simulator still gives
// a valid build that ends as strong. A sphere on a later weapon that is ready chapters before it moves
// onto the weapon held then, the same way (stats carry over the build-ups in between).
import { core } from "@/lib/gamedata";
import { storyTotals } from "@/lib/planner/story";
import { chapters } from "@/lib/data";
import { enemyChapter, stageResourceChapter } from "@/lib/planner/timeline";
import { chapterStartIndex, getWeapon, synthSourceByName } from "@/lib/planner/sources";
import { acquireChapter, type Recipe, type SynthUse } from "@/lib/planner/types";
import { STAT_KEYS } from "@/lib/schemas";
import { deriveBuild, problems, type DerivedBuild } from "./derive";
import { stepIndex, synthIndex } from "./sections";
import type { Guide, Step } from "./types";

/** The first chapter a side weapon can be made in: its purchase, items, spheres and build-up kills. */
export function readyChapter(r: Recipe): number {
  let ch = acquireChapter(r.acquire);
  r.stages.forEach((st, i) => {
    ch = Math.max(ch, stageResourceChapter(st));
    if (i > 0)
      for (const e of getWeapon(st.weaponId).requiresKills)
        ch = Math.max(ch, enemyChapter.get(e) ?? 8);
  });
  return ch;
}

export interface SplitBudget {
  /** ABS grind allowed on top of what the story pays by a chapter, as a share of it. */
  absGrindShare: number;
  /** The same for gilda. */
  gildaGrindShare: number;
  /**
   * The chapter the plan starts in (see the planner's `fromChapter`): nothing moves before it, and
   * only what the story pays from it on counts. Unset: from the beginning.
   */
  fromChapter?: number;
  /** The first chapter an ability's coin may be bought in (the planner's `coinsFrom`). */
  coinsFrom?: number;
}

const chapterNumber = (id: string | undefined) =>
  chapters.find((c) => c.id === id)?.number ?? Number(id ?? 8);
const chapterIdOf = (n: number) => chapters.find((c) => c.number === n)?.id ?? String(n);

/** The first chapter a synth can be done in: its item on sale, or its side weapon made. */
function synthChapter(u: SynthUse, budget: SplitBudget): number {
  if (u.kind === "sphere") return u.prepared ? 1 : readyChapter(u.recipe);
  const sold = stageResourceChapter({ weaponId: "", levelTo: 0, synths: [u] });
  return synthSourceByName.get(u.name)?.ability ? Math.max(sold, budget.coinsFrom ?? 1) : sold;
}

/** ABS and gilda spent by the end of each chapter (index 1…8) by a guide's steps. */
function spentBy(guide: Guide, d: DerivedBuild) {
  const abs = Array<number>(9).fill(0);
  const gilda = Array<number>(9).fill(0);
  for (const s of guide.steps) {
    const cost = d.steps.get(s.id)?.cost;
    if (!cost) continue;
    for (let c = chapterNumber(s.chapterId); c <= 8; c++) {
      abs[c] += cost.abs;
      gilda[c] += cost.gilda;
    }
  }
  return { abs, gilda };
}

/** The split guide ends at least as strong: same weapon, every stat and ability. */
function endsAsStrong(a: DerivedBuild, b: DerivedBuild): boolean {
  if (!a.final || !b.final || a.final.weaponId !== b.final.weaponId) return false;
  return (
    STAT_KEYS.every((k) => b.final!.stats[k] >= a.final!.stats[k]) &&
    a.final.abilities.every((x) => b.final!.abilities.includes(x))
  );
}

/** Within the story's ABS and gilda (plus grinding) in chapters from…to−1, or no worse than before. */
function fits(
  before: ReturnType<typeof spentBy>,
  after: ReturnType<typeof spentBy>,
  from: number,
  to: number,
  budget: SplitBudget,
): boolean {
  const start = Math.max(1, budget.fromChapter ?? 1) - 1;
  const paid = (by: number[], c: number) => by[c] - by[start];
  for (let c = from; c < to; c++)
    if (
      after.abs[c] >
        Math.max(
          before.abs[c],
          paid(storyTotals.abs, c) *
            (1 +
              (c <= Number(globalThis.process?.env?.PLANNER_NO_GRIND ?? 0)
                ? 0
                : budget.absGrindShare)),
        ) ||
      after.gilda[c] >
        Math.max(before.gilda[c], paid(storyTotals.gilda, c) * (1 + budget.gildaGrindShare))
    )
      return false;
  if (globalThis.process?.env?.PLANNER_RISING_SPLIT && unevenness(after) > unevenness(before))
    return false;
  return true;
}

/**
 * How much the chapters' ABS falls from one chapter to the next, added up over the chapters up to
 * the last one that spends any: 0 when no chapter spends more than the one after it.
 */
function unevenness(spent: ReturnType<typeof spentBy>): number {
  const own = (c: number) => spent.abs[c] - spent.abs[c - 1];
  let last = 8;
  while (last > 1 && own(last) <= 0) last--;
  let sum = 0;
  for (let c = 2; c < last; c++) sum += Math.max(0, own(c) - own(c + 1));
  return sum;
}

/** Each weapon's run of work steps: when it is first held and its steps' indices. */
function weaponRuns(guide: Guide) {
  const runs: { weaponId: string; from: number; steps: number[] }[] = [];
  guide.steps.forEach((s, i) => {
    if (!s.build) return;
    const last = runs[runs.length - 1];
    if (last?.weaponId === s.build.weaponId) {
      last.steps.push(i);
      return;
    }
    const prev = guide.steps[i - 1];
    const from = prev
      ? chapterNumber(prev.chapterId)
      : guide.build!.acquire && guide.build!.acquire.kind !== "have"
        ? guide.build!.acquire.chapter
        : 1;
    runs.push({ weaponId: s.build.weaponId, from, steps: [i] });
  });
  return runs;
}

/**
 * Splits each work step whose weapon is held chapters before the step: the parts available in an
 * earlier chapter (from chapter 2, allies along) go into a new step on the same weapon there, levelled
 * just enough for their SP. Earlier chapters are tried first; a split that the budget or the
 * simulator rejects is left out.
 */
export function splitStepsEarly(guide: Guide, budget: SplitBudget): Guide {
  if (!guide.build) return guide;
  let current = guide;
  let derived = deriveBuild(current);
  if (problems(derived)) return guide;
  const used = new Set(guide.steps.map((s) => s.id));
  const uniqueId = (base: string) => {
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    return id;
  };

  for (let i = 0; i < current.steps.length; i++) {
    const step = current.steps[i];
    if (!step.build) continue;
    const C = chapterNumber(step.chapterId);
    const prev = current.steps[i - 1];
    // When the weapon is first held: the build-up into it, the step before on it, or the start.
    const heldFrom = prev
      ? chapterNumber(prev.chapterId)
      : current.build!.acquire && current.build!.acquire.kind !== "have"
        ? current.build!.acquire.chapter
        : 1;
    // A step before on the same weapon already does its chapter's work.
    const from = Math.max(
      2,
      budget.fromChapter ?? 1,
      heldFrom + (prev?.build?.weaponId === step.build.weaponId ? 1 : 0),
    );
    for (let ch = from; ch < C; ch++) {
      const s = current.steps[i];
      const early = s.build!.synths.filter((u) => synthChapter(u, budget) <= ch);
      if (!early.length) continue;
      const late = s.build!.synths.filter((u) => synthChapter(u, budget) > ch);
      const before = spentBy(current, derived);
      let accepted: { guide: Guide; derived: DerivedBuild } | undefined;
      // The least level that pays the early parts' SP.
      const held = derived.steps.get(s.id)?.start?.level ?? 0;
      for (let level = held; level <= s.build!.levelTo && !accepted; level++) {
        const id = uniqueId(`${s.build!.weaponId}+${level}`);
        const first: Step = {
          id,
          title: getWeapon(s.build!.weaponId).name,
          notes: "",
          chapterId: chapterIdOf(ch),
          entries: [],
          build: { weaponId: s.build!.weaponId, levelTo: level, synths: early },
        };
        const rest: Step = { ...s, build: { ...s.build!, synths: late } };
        const steps = [...current.steps];
        steps.splice(i, 1, first, rest);
        const candidate: Guide = { ...current, steps };
        const d = deriveBuild(candidate);
        if (problems(d) || !endsAsStrong(derived, d)) continue;
        // Within the story's ABS and gilda (plus grinding) in every chapter it moves work into, or
        // no worse than before where the plan already grinds.
        if (fits(before, spentBy(candidate, d), ch, C, budget))
          accepted = { guide: candidate, derived: d };
      }
      if (!accepted) continue;
      used.add(accepted.guide.steps[i].id);
      current = accepted.guide;
      derived = accepted.derived;
      i++; // the rest of the step is now at i; later chapters split it further
    }
  }

  // Spheres on a later weapon that are ready chapters before it: onto the weapon held then.
  for (let si = 0; si < current.steps.length; si++) {
    const srcId = current.steps[si].id;
    for (let u = 0; u < (current.steps[si].build?.synths.length ?? 0); u++) {
      const moved = sphereEarlier(current, derived, si, u, budget, uniqueId);
      if (!moved) continue;
      used.add(moved.newId ?? "");
      current = moved.guide;
      derived = moved.derived;
      si = current.steps.findIndex((s) => s.id === srcId);
      u--; // the next synth is now at u
    }
  }
  return current;
}

/**
 * Moves synth `u` of step `si` (a sphere) onto the weapon held in the earliest chapter it is ready
 * in, before the step's chapter: into that weapon's step of the chapter, or a new step there after
 * its build-up, levelled just enough. Undefined when no chapter passes the checks.
 */
function sphereEarlier(
  guide: Guide,
  derived: DerivedBuild,
  si: number,
  u: number,
  budget: SplitBudget,
  uniqueId: (base: string) => string,
): { guide: Guide; derived: DerivedBuild; newId?: string } | undefined {
  const src = guide.steps[si];
  const synth = src.build!.synths[u];
  if (synth.kind !== "sphere") return undefined;
  const C = chapterNumber(src.chapterId);
  const runs = weaponRuns(guide);
  const srcRun = runs.findIndex((r) => r.steps.includes(si));
  const before = spentBy(guide, derived);
  for (let ch = Math.max(2, budget.fromChapter ?? 1, synthChapter(synth, budget)); ch < C; ch++) {
    // The weapon held in chapter ch: the latest earlier one whose time includes it.
    const run = runs
      .slice(0, srcRun)
      .reverse()
      .find((r) => r.from <= ch && ch <= chapterNumber(guide.steps[r.steps.at(-1)!].chapterId));
    if (!run) continue;
    const join = run.steps.find((i) => chapterNumber(guide.steps[i].chapterId) === ch);
    const next = run.steps.find((i) => chapterNumber(guide.steps[i].chapterId) > ch);
    const rest = src.build!.synths.filter((_, n) => n !== u);
    const levels: number[] = [];
    let held: number;
    if (join !== undefined) {
      held = guide.steps[join].build!.levelTo;
      const cap = next !== undefined ? guide.steps[next].build!.levelTo : held;
      for (let l = held; l <= cap; l++) levels.push(l);
    } else {
      held = derived.steps.get(guide.steps[next!].id)?.start?.level ?? 0;
      for (let l = held; l <= guide.steps[next!].build!.levelTo; l++) levels.push(l);
    }
    for (const level of levels) {
      const steps = [...guide.steps];
      steps[si] = { ...src, build: { ...src.build!, synths: rest } };
      let newId: string | undefined;
      if (join !== undefined) {
        const j = steps[join];
        steps[join] = {
          ...j,
          build: { ...j.build!, levelTo: level, synths: [...j.build!.synths, synth] },
        };
      } else {
        newId = uniqueId(`${run.weaponId}+${level}`);
        steps.splice(next!, 0, {
          id: newId,
          title: getWeapon(run.weaponId).name,
          notes: "",
          chapterId: chapterIdOf(ch),
          entries: [],
          build: { weaponId: run.weaponId, levelTo: level, synths: [synth] },
        });
      }
      const candidate: Guide = { ...guide, steps };
      const d = deriveBuild(candidate);
      if (problems(d) || !endsAsStrong(derived, d)) continue;
      if (fits(before, spentBy(candidate, d), ch, C, budget))
        return { guide: candidate, derived: d, newId };
    }
  }
  return undefined;
}

/** ABS and gilda the story has paid by the end of each section (in play order). */
const paidUpTo = (() => {
  const abs: number[] = [];
  const gilda: number[] = [];
  core.sections.forEach((s, i) => {
    abs[i] = (abs[i - 1] ?? 0) + (s.abs ?? 0);
    gilda[i] = (gilda[i - 1] ?? 0) + (s.gilda ?? 0);
  });
  return { abs, gilda };
})();

/** ABS and gilda spent by the steps placed at or before section `at`. */
function spentAt(guide: Guide, d: DerivedBuild, at: number) {
  let abs = 0;
  let gilda = 0;
  for (const s of guide.steps) {
    if (stepIndex(s) > at) continue;
    const cost = d.steps.get(s.id)?.cost;
    abs += cost?.abs ?? 0;
    gilda += cost?.gilda ?? 0;
  }
  return { abs, gilda };
}

/**
 * Splits each work step of a story guide within its chapter: the parts that can be had at an
 * earlier point of the chapter (a side weapon invented halfway through, while the step waits for
 * one invented at its end) go into a new step on the same weapon there, levelled just enough for
 * their SP, when the story's ABS and gilda by then (plus the grind allowance) cover them and the
 * simulator still gives a valid build that ends as strong. The earliest such point is tried
 * first, and what is left is split again from there. Steps must already be placed on their
 * sections (`placeOnSections`); a guide without sections is returned as it is.
 */
export function splitWithinChapters(guide: Guide, budget: SplitBudget): Guide {
  if (!guide.build || !guide.steps.some((s) => s.sectionId)) return guide;
  let current = guide;
  let derived = deriveBuild(current);
  if (problems(derived)) return guide;
  const used = new Set(guide.steps.map((s) => s.id));
  const uniqueId = (base: string) => {
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    return id;
  };
  const first = budget.fromChapter && budget.fromChapter > 1 ? budget.fromChapter : 1;
  const before = first > 1 ? chapterStartIndex(first) - 1 : -1;
  const paid = (by: number[], at: number) => by[at] - (before >= 0 ? by[before] : 0);

  for (let i = 0; i < current.steps.length; i++) {
    const s = current.steps[i];
    if (!s.build || !s.sectionId) continue;
    const C = chapterNumber(s.chapterId);
    // From chapter 2 (allies along), and only once the weapon is held in this chapter.
    if (C < 2) continue;
    const at = stepIndex(s);
    const prev = current.steps[i - 1];
    const from = Math.max(
      chapterStartIndex(C),
      prev && chapterNumber(prev.chapterId) === C ? stepIndex(prev) : 0,
    );
    const points = [...new Set(s.build.synths.map((u) => Math.max(from, synthIndex(u))))]
      .filter((e) => e < at)
      .sort((a, b) => a - b);
    for (const e of points) {
      const early = s.build.synths.filter((u) => synthIndex(u) <= e);
      const late = s.build.synths.filter((u) => synthIndex(u) > e);
      if (!early.length || !late.length) continue;
      const was = spentAt(current, derived, e);
      const share = { abs: budget.absGrindShare, gilda: budget.gildaGrindShare };
      let accepted: { guide: Guide; derived: DerivedBuild } | undefined;
      const held = derived.steps.get(s.id)?.start?.level ?? 0;
      for (let level = held; level <= s.build.levelTo && !accepted; level++) {
        const step: Step = {
          id: uniqueId(`${s.build.weaponId}+${level}`),
          title: getWeapon(s.build.weaponId).name,
          notes: "",
          chapterId: s.chapterId,
          sectionId: core.sections[e].id,
          entries: [],
          build: { weaponId: s.build.weaponId, levelTo: level, synths: early },
        };
        const rest: Step = { ...s, build: { ...s.build, synths: late } };
        const steps = [...current.steps];
        steps.splice(i, 1, step, rest);
        const candidate: Guide = { ...current, steps };
        const d = deriveBuild(candidate);
        if (problems(d) || !endsAsStrong(derived, d)) continue;
        // Within what the story (plus grinding) has paid by then, or no worse than before. (Up to
        // the step it came from, nothing else is spent: its weapon is the one held.)
        const now = spentAt(candidate, d, e);
        const fits = (k: "abs" | "gilda") =>
          now[k] <= Math.max(was[k], paid(paidUpTo[k], e) * (1 + share[k]));
        if (fits("abs") && fits("gilda")) accepted = { guide: candidate, derived: d };
      }
      if (!accepted) continue;
      used.add(accepted.guide.steps[i].id);
      current = accepted.guide;
      derived = accepted.derived;
      // The rest of the step is next (at i + 1), split again from this point on.
      break;
    }
  }
  return current;
}
