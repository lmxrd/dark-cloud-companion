import { describe, expect, test } from "vitest";
import { storyTotals } from "@/lib/planner/story/story";
import { newerPlan, planVariant, planVersion, weaponGuides } from "../builtin";
import {
  combinedCopies,
  combinedPlans,
  combinePlans,
  editCombinedHref,
  type CombinedPlan,
} from "./combined";
import { deriveBuild } from "../../guide/derive";
import { isStoryPlan, plansLoad } from "./load";
import { mainWalkthrough } from "../../guide/main";
import { startedCopy } from "../../guide/edit/ops";
import { guide as guideSchema, type Guide } from "../../guide/types";
import { getWeapon, isCoin } from "@/lib/planner/inputs/sources";
import { absForNextLevel } from "@/lib/weapons/mechanics";
import { unfilled } from "@/lib/planner/simulate";
import { firstFloorGoal } from "@/lib/weapons/goals";
import { stepItems } from "../../guide/build-items";

const plan = (target: string) =>
  weaponGuides.find((g) => g.id.startsWith(`${target}-`) && planVariant(g.id) === "balanced")!;
const five = ["island-king", "love", "grade-zero", "supernova", "flamingo"].map(plan);
const balanced = weaponGuides.filter((g) => planVariant(g.id) === "balanced");

/**
 * The first set of `size` Balanced plans (in the plans' order) whose `make` passes `ok`, and what
 * it made. Tests of a behaviour that only some sets show find such a set themselves, so that
 * making the plans again doesn't break them.
 */
function findSet<T>(
  size: number,
  make: (set: Guide[]) => T,
  ok: (made: T, set: Guide[]) => boolean,
): { set: Guide[]; made: T } {
  const pick = (from: number, chosen: Guide[]): { set: Guide[]; made: T } | undefined => {
    if (chosen.length === size) {
      const made = make(chosen);
      return ok(made, chosen) ? { set: chosen, made } : undefined;
    }
    for (let i = from; i < balanced.length; i++) {
      const found = pick(i + 1, [...chosen, balanced[i]]);
      if (found) return found;
    }
    return undefined;
  };
  const found = pick(0, []);
  if (!found) throw new Error(`no set of ${size} Balanced plans shows it`);
  return found;
}

/** A plan's steps in the order the combined plan places them. */
const order = (c: CombinedPlan, g: Guide) =>
  c.chapters.flatMap((ch) => ch.steps.filter((s) => s.guide === g).map((s) => s.step.id));
const fitted = (c: CombinedPlan, g: Guide) => c.plans.find((p) => p.source === g)!.guide;
/** How many chapters later than their own plan has them the steps are placed, in all. */
const lateness = (c: CombinedPlan) =>
  c.chapters.reduce((n, ch) => n + ch.steps.reduce((m, s) => m + (ch.chapter - s.from), 0), 0);

describe("a combined plan", () => {
  const strict = combinePlans(five, { buffer: 0 });
  const loose = combinePlans(five, { buffer: 0.3 });

  test("places every step of every plan once, in order, never before it can be done", () => {
    for (const c of [strict, loose]) {
      expect(c.chapters.map((ch) => ch.chapter)).toEqual([2, 3, 4, 5, 6, 7]);
      for (const g of five)
        expect(order(c, g), g.title).toEqual(fitted(c, g).steps.map((s) => s.id));
      for (const ch of c.chapters)
        for (const s of ch.steps) expect(s.from).toBeLessThanOrEqual(ch.chapter);
    }
  });

  test("stays within the story and the buffer until the last chapter, which takes the rest", () => {
    for (const [c, buffer] of [
      [strict, 0],
      [loose, 0.3],
    ] as const) {
      for (const ch of c.chapters.slice(0, -1)) {
        const limit = (total: number[]) => total[ch.chapter] * (1 + buffer) + 1;
        expect(ch.spentAbs, `chapter ${ch.chapter}`).toBeLessThanOrEqual(limit(storyTotals.abs));
        expect(ch.spentGilda, `chapter ${ch.chapter}`).toBeLessThanOrEqual(
          limit(storyTotals.gilda),
        );
      }
      // Five plans cost more than the story pays by chapter 7: the difference is the grinding.
      const last = c.chapters.at(-1)!;
      const total = five.map((g) => deriveBuild(g).total);
      expect(last.spentGilda).toBe(total.reduce((n, t) => n + t.gilda, 0));
      expect(last.grindAbs).toBe(last.spentAbs - storyTotals.abs[7]);
      expect(last.grindGilda).toBe(last.spentGilda - storyTotals.gilda[7]);
      expect(last.grindGilda).toBeGreaterThan(0);
    }
    for (const ch of strict.chapters.slice(0, -1))
      expect([ch.grindAbs, ch.grindGilda]).toEqual([0, 0]);
  });

  test("a step that doesn't fit is split, so more weapons get somewhere early", () => {
    // Three weapons make progress in chapter 2 on 30% grinding; whole steps would let two.
    const inChapter2 = new Set(loose.chapters[0].steps.map((s) => s.guide));
    expect(inChapter2.size).toBeGreaterThanOrEqual(3);
    const split = loose.plans.filter((p) => p.guide.steps.length > p.source.steps.length);
    expect(split.length).toBeGreaterThan(0);
    for (const { source, guide } of loose.plans) {
      // The same build, part by part: valid, as strong, and no dearer.
      const before = deriveBuild(source);
      const after = deriveBuild(guide);
      expect([...after.errors, ...[...after.steps.values()].flatMap((s) => s.errors)]).toEqual([]);
      // (The abilities in any order: a coin placed later adds its ability later.)
      const sorted = (f: typeof before.final) => f && { ...f, abilities: [...f.abilities].sort() };
      expect(sorted(after.final)).toEqual(sorted(before.final));
      expect([after.total.abs, after.total.gilda]).toEqual([before.total.abs, before.total.gilda]);
      // Every side weapon and item of the plan is still there, in the same order; only an
      // ability's coin may come later (the last part of its step placed, or with a later step
      // while it can't be paid).
      const synths = (g: Guide, coins: boolean) =>
        g.steps.flatMap((s) => s.build?.synths ?? []).filter((x) => isCoin(x) === coins);
      expect(synths(guide, false)).toEqual(synths(source, false));
      const names = (g: Guide) =>
        synths(g, true)
          .map((x) => (x.kind === "item" ? `${x.count}× ${x.name}` : ""))
          .sort();
      expect(names(guide)).toEqual(names(source));
    }
  });

  test("a step that takes in work of an earlier chapter says from when it could be done", () => {
    // On 30% grinding some steps land a chapter or more after their own: each is saved with the
    // chapter it could be done from, the others with none.
    const placed = loose.chapters.flatMap((ch) =>
      ch.steps.map((s) => ({ ...s, chapter: ch.chapter })),
    );
    expect(placed.some((s) => s.from < s.chapter)).toBe(true);
    let n = 0;
    const copies = combinedCopies(loose, { name: "Five", taken: [], newId: () => `id-${n++}` });
    for (const s of placed) {
      const copy = copies.find((x) => x.source === s.guide)!.guide;
      const saved = copy.steps.find((x) => x.id === s.step.id)!;
      expect(saved.chapterId, s.step.id).toBe(String(s.chapter));
      expect(saved.sinceChapterId, s.step.id).toBe(s.from < s.chapter ? String(s.from) : undefined);
    }
  });

  test("a grinding buffer brings steps forward", () => {
    // (The plans take turns, so a single step can land a chapter later; on the whole they come earlier.)
    expect(lateness(loose)).toBeLessThan(lateness(strict));
    // With room for everything, every step is where its own plan has it, and none is split.
    const free = combinePlans(five, { buffer: 100 });
    for (const ch of free.chapters) for (const s of ch.steps) expect(s.from).toBe(ch.chapter);
    for (const p of free.plans) expect(p.guide.steps).toEqual(p.source.steps);
  });

  test("the weapons keep pace: none is left waiting while another runs ahead", () => {
    // By the end of chapter 5 every weapon has had some of its steps.
    const by5 = strict.chapters.filter((c) => c.chapter <= 5).flatMap((c) => c.steps);
    for (const g of five)
      expect(by5.filter((s) => s.guide === g).length, g.title).toBeGreaterThan(0);
  });

  test("taking turns by share, many weapons share a chapter evenly: each is as far through its plan as the others", () => {
    const eight = [
      "grade-zero",
      "legend",
      "last-resort",
      "sigma-bazooka",
      "supernova",
      "flamingo",
      "island-king",
      "five-star-armlet",
    ].map(plan);
    const c = combinePlans(eight, { buffer: 0.3, turns: "share" });
    // How far through its plan a weapon is, as the combined plan counts it: what it has had of
    // the ABS and gilda its plan costs (a plan light on ABS is heavy on gilda, and the other way).
    const cost = (g: Guide) => deriveBuild(g).total;
    const total = new Map(eight.map((g) => [g, cost(g).abs + cost(g).gilda]));
    const had = new Map(eight.map((g) => [g, 0]));
    for (const ch of c.chapters.slice(0, -1)) {
      for (const s of ch.steps) had.set(s.guide, had.get(s.guide)! + s.abs + s.gilda);
      const shares = eight.map((g) => had.get(g)! / total.get(g)!);
      // Every weapon that could be had a chapter ago has got somewhere. One that can first be
      // had now only waits when the chapter's gilda is gone: chapter 2 doesn't pay for eight
      // start weapons and a first side weapon each.
      const first = (g: Guide) => Number(g.steps[0].chapterId);
      for (const g of eight.filter((g) => first(g) < ch.chapter))
        expect(had.get(g)!, `${g.title}, chapter ${ch.chapter}`).toBeGreaterThan(0);
      const waiting = eight.filter((g) => first(g) === ch.chapter && !had.get(g));
      if (waiting.length)
        expect(ch.spentGilda, `gilda spent in chapter ${ch.chapter}`).toBeGreaterThan(
          0.95 * 1.3 * ch.storyGilda,
        );
      // From chapter 4, when all have started, none is more than a fifth of its plan ahead.
      if (ch.chapter >= 4)
        expect(Math.max(...shares) - Math.min(...shares), `chapter ${ch.chapter}`).toBeLessThan(
          0.2,
        );
    }
  });

  test("weapons short of the next chapter's first floor get the turn: more are strong enough than by share", () => {
    const eight = [
      "grade-zero",
      "legend",
      "last-resort",
      "sigma-bazooka",
      "supernova",
      "flamingo",
      "island-king",
      "five-star-armlet",
    ].map(plan);
    /** The chapter ends (2 to 6) at which a weapon of the set meets the next first floor's goal. */
    const strongEnds = (turns: "strength" | "share") => {
      const c = combinePlans(eight, { buffer: 0.3, turns });
      let strong = 0;
      for (const { source, guide } of c.plans) {
        const d = deriveBuild(guide);
        for (const end of [2, 3, 4, 5, 6]) {
          const last = c.chapters
            .filter((ch) => ch.chapter <= end)
            .flatMap((ch) => ch.steps.filter((s) => s.guide === source && s.step.build))
            .at(-1)?.step;
          if (!last) continue;
          const at = d.steps.get(last.id)!.stats.at;
          if (at >= firstFloorGoal(last.build!.weaponId, end + 1)) strong++;
        }
      }
      return strong;
    };
    expect(strongEnds("strength")).toBeGreaterThan(strongEnds("share"));
    // Every plan is still done by the end, in the same chapters.
    const done = combinePlans(eight, { buffer: 0.3 });
    expect(done.chapters.at(-1)!.chapter).toBe(
      combinePlans(eight, { buffer: 0.3, turns: "share" }).chapters.at(-1)!.chapter,
    );
  });

  test("a chapter's ABS is not handed to one weapon while the others get scraps", () => {
    // LEGEND, Supernova, Flamingo, Island King and Five-Star Armlet on 30%: chapter 2 pays for a
    // first side weapon for at least four of them, none getting several times another's. (A plan that
    // opens with an ability's coin, 1,500 gilda, gets its side weapon first and the coin later.)
    const c = combinePlans(
      ["legend", "supernova", "flamingo", "island-king", "five-star-armlet"].map(plan),
      { buffer: 0.3 },
    );
    const got = new Map<Guide, number>();
    for (const s of c.chapters[0].steps) got.set(s.guide, (got.get(s.guide) ?? 0) + s.abs);
    const abs = [...got.values()];
    expect(abs.length).toBeGreaterThanOrEqual(4);
    expect(Math.max(...abs)).toBeLessThan(2.5 * Math.min(...abs));
  });

  test("a coin that can't be paid yet doesn't hold its weapon up", () => {
    // Coins added to the start of a plan: 1,500 gilda each, mostly in chapter 2, where the story
    // has paid 3,024 and the plan has its own side weapons to pay for. Fitted with no grinding:
    // with 30%, 3,931, the Balanced plans of 2026-12-11 pay for their coins where they are.
    const coin = (name: string) => ({ kind: "item" as const, name, count: 1 });
    const sets = [
      [coin("Dark Coin"), coin("Indestructible Coin")],
      [coin("Dark Coin")],
      [coin("Indestructible Coin")],
    ];
    const withCoins = (g: Guide, coins: (typeof sets)[number]): Guide => {
      const first = g.steps.findIndex((s) => s.build);
      return {
        ...g,
        steps: g.steps.map((s, n) =>
          n === first
            ? { ...s, build: { ...s.build!, synths: [...coins, ...s.build!.synths] } }
            : s,
        ),
      };
    };
    const valid = (g: Guide) => {
      const d = deriveBuild(g);
      return !d.errors.length && [...d.steps.values()].every((s) => !s.errors.length);
    };
    /** The chapter each step of the one plan combined lands in, and the plan as placed. */
    const alone = (g: Guide) => {
      const c = combinePlans([g], { buffer: 0 });
      const chapterOf = (id: string) =>
        c.chapters.find((ch) => ch.steps.some((s) => s.step.id === id))!.chapter;
      return { guide: c.plans[0].guide, chapterOf };
    };
    let tried = 0;
    let waited = 0;
    for (const g of weaponGuides.filter((g) => planVariant(g.id) === "balanced")) {
      // The most coins the plan can take (two SP to spare on its first weapon, or one).
      const coins = sets.find((set) => valid(withCoins(g, set)));
      if (!coins) continue;
      tried++;
      const source = withCoins(g, coins);
      const plain = alone(g);
      const { guide, chapterOf } = alone(source);
      // The coins are still in the plan, once each, and the build ends the same.
      for (const c of coins)
        expect(
          guide.steps.flatMap((s) => s.build?.synths ?? []).filter((x) => x === c),
        ).toHaveLength(1);
      const before = deriveBuild(source);
      const after = deriveBuild(guide);
      expect([...after.final!.abilities].sort()).toEqual([...before.final!.abilities].sort());
      expect(after.final!.stats).toEqual(before.final!.stats);
      expect([after.total.abs, after.total.gilda]).toEqual([before.total.abs, before.total.gilda]);
      // The weapon is built up for the first time in the chapter it would be without the coins.
      const firstBuildUp = (x: Guide) => x.steps.find((s) => s.buildUp)!.id;
      expect(chapterOf(firstBuildUp(guide)), g.title).toBe(
        plain.chapterOf(firstBuildUp(plain.guide)),
      );
      // A coin that the plan's first chapter can't pay for is bought later.
      const start = chapterOf(guide.steps.find((s) => s.build)!.id);
      const bought = coins.map((c) =>
        chapterOf(guide.steps.find((s) => s.build?.synths.includes(c))!.id),
      );
      if (Math.max(...bought) > start) waited++;
    }
    expect(tried).toBeGreaterThan(0);
    expect(waited).toBeGreaterThan(0);
  });

  test("one plan alone is where it was made to be", () => {
    const g = plan("island-king");
    const alone = combinePlans([g], { buffer: 0.3 });
    for (const c of alone.chapters)
      for (const s of c.steps) expect(s.from, s.step.id).toBe(c.chapter);
    expect(alone.plans).toEqual([{ source: g, guide: g }]);
  });

  test("steps still to do are not placed in chapters the player has left; done ones stay", () => {
    const g = plan("island-king");
    const done = new Set(g.steps.slice(0, 2).map((s) => s.id));
    const c = combinePlans(five, {
      buffer: 0,
      current: 5,
      isDone: (guide, step) => guide === g && done.has(step.id),
    });
    for (const ch of c.chapters)
      for (const s of ch.steps) {
        if (s.done) expect(ch.chapter).toBe(s.from);
        else expect(ch.chapter, `${s.guide.title} ${s.step.id}`).toBeGreaterThanOrEqual(5);
      }
    expect(c.chapters.find((ch) => ch.chapter === 2)!.steps.map((s) => s.step.id)).toEqual([
      ...done,
    ]);
  });

  test("is made of weapon plans placed on the story only", () => {
    expect(combinedPlans([mainWalkthrough, ...five])).toEqual(five);
    expect(combinePlans([mainWalkthrough], { buffer: 0 })).toEqual({ chapters: [], plans: [] });
  });
});

describe("levelling ahead", () => {
  // Three plans that level ahead on 30% grinding, also when the player is in chapter 4.
  const {
    set: three,
    made: { plain, ahead },
  } = findSet(
    3,
    (set) => ({
      plain: combinePlans(set, { buffer: 0.3 }),
      ahead: combinePlans(set, { buffer: 0.3, levelAhead: true }),
    }),
    ({ ahead }, set) =>
      ahead.chapters.some((ch) => ch.steps.some((s) => s.ahead)) &&
      combinePlans(set, { buffer: 0.3, levelAhead: true, current: 4 }).chapters.some(
        (ch) => ch.chapter >= 4 && ch.steps.some((s) => s.ahead),
      ),
  );
  const chapterOf = (c: CombinedPlan, g: Guide) =>
    new Map(
      c.chapters.flatMap((ch) =>
        ch.steps.filter((s) => s.guide === g).map((s) => [s.step.id, ch.chapter] as const),
      ),
    );
  /** The level the plan's weapon in hand has by the end of each chapter. */
  const levels = (c: CombinedPlan, g: Guide) => {
    const d = deriveBuild(fitted(c, g));
    return c.chapters.map((ch) => {
      const last = ch.steps.findLast((s) => s.guide === g && s.step.build);
      return last ? `${last.step.build!.weaponId}+${d.steps.get(last.step.id)!.level}` : "";
    });
  };

  test("levels a weapon that is held with ABS the story has paid and nothing else needs", () => {
    const early = ahead.chapters.flatMap((ch) =>
      ch.steps.filter((s) => s.ahead).map((s) => ({ ...s, chapter: ch.chapter })),
    );
    expect(early.length).toBeGreaterThan(0);
    for (const s of early) {
      // Levels only, in a chapter before the plan has them, on the weapon held there.
      expect(s.step.build?.synths, s.step.id).toEqual([]);
      expect(s.gilda).toBe(0);
      expect(s.chapter).toBeLessThan(s.ahead!);
      expect(s.from).toBe(s.chapter);
      const steps = fitted(ahead, s.guide).steps;
      const before = steps[steps.findIndex((x) => x.id === s.step.id) - 1];
      expect((before.buildUp ?? before.build)!.weaponId).toBe(s.step.build!.weaponId);
      // Never on the grinding buffer: from there to the plan's own chapter the story has paid.
      for (const ch of ahead.chapters.filter((c) => c.chapter >= s.chapter && c.chapter < s.ahead!))
        expect(ch.spentAbs, `chapter ${ch.chapter}`).toBeLessThanOrEqual(ch.storyAbs);
    }
  });

  test("moves nothing else, costs nothing more and ends in the same build", () => {
    for (const g of three) {
      const was = chapterOf(plain, g);
      const now = chapterOf(ahead, g);
      // Every build-up, side weapon and item is where it was: only levels are done sooner.
      for (const s of fitted(ahead, g).steps.filter((x) => x.buildUp || x.build?.synths.length))
        expect(now.get(s.id), s.id).toBe(was.get(s.id));
      const before = deriveBuild(g);
      const after = deriveBuild(fitted(ahead, g));
      expect([...after.errors, ...[...after.steps.values()].flatMap((s) => s.errors)]).toEqual([]);
      // (The abilities in any order: a coin placed later adds its ability later.)
      const sorted = (f: typeof before.final) => f && { ...f, abilities: [...f.abilities].sort() };
      expect(sorted(after.final)).toEqual(sorted(before.final));
      expect([after.total.abs, after.total.gilda]).toEqual([before.total.abs, before.total.gilda]);
    }
    expect(ahead.chapters.at(-1)!.spentAbs).toBe(plain.chapters.at(-1)!.spentAbs);
    expect(ahead.chapters.map((c) => c.spentGilda)).toEqual(
      plain.chapters.map((c) => c.spentGilda),
    );
  });

  test("the weapons are at a higher level sooner, never a lower one", () => {
    const level = (x: string) => Number(x.split("+")[1]);
    let higher = 0;
    for (const g of three) {
      const was = levels(plain, g);
      const now = levels(ahead, g);
      now.forEach((x, i) => {
        if (!was[i] || was[i].split("+")[0] !== x.split("+")[0]) return;
        expect(level(x), `${x} in chapter ${ahead.chapters[i].chapter}`).toBeGreaterThanOrEqual(
          level(was[i]),
        );
        if (level(x) > level(was[i])) higher++;
      });
    }
    expect(higher).toBeGreaterThan(0);
  });

  test("ABS that doesn't pay for every level is shared a level at a time", () => {
    // A plan followed twice on 30% whose two weapons both level ahead in one chapter: that chapter
    // leaves some of what the story has paid, and both weapons have levels to come. The plans bank
    // most of their levels themselves (the soft level cap), so each weapon's last step is given a
    // few more levels (the first number of them, from 1 to 6, that shows it).
    // Two weapons levelled ahead in one chapter, each with levels still to come after.
    const twoAhead = (c: CombinedPlan) =>
      c.chapters.find((ch) => {
        const early = ch.steps.filter((s) => s.ahead);
        return (
          new Set(early.map((s) => s.guide)).size === 2 &&
          early.every((s) => {
            const g = fitted(c, s.guide);
            const rest = g.steps[g.steps.findIndex((x) => x.id === s.step.id) + 1];
            return (
              rest?.build?.weaponId === s.step.build!.weaponId &&
              rest.build.levelTo > s.step.build!.levelTo
            );
          })
        );
      });
    const more = (g: Guide, n: number): Guide => ({
      ...g,
      steps: g.steps.map((st, i) =>
        st.build && !g.steps.slice(i + 1).some((x) => x.build?.weaponId === st.build!.weaponId)
          ? { ...st, build: { ...st.build, levelTo: st.build.levelTo + n } }
          : st,
      ),
    });
    let found: CombinedPlan | undefined;
    search: for (let n = 1; n <= 6; n++)
      for (const g of balanced) {
        const m = more(g, n);
        const c = combinePlans([m, { ...m, id: `${g.id}-again` }], {
          buffer: 0.3,
          levelAhead: true,
        });
        if (twoAhead(c)) {
          found = c;
          break search;
        }
      }
    expect(found).toBeDefined();
    const shared = found!;
    const ch = twoAhead(shared)!;
    const early = ch.steps.filter((s) => s.ahead);
    expect(early.map((s) => s.guide)).toHaveLength(2);
    expect(new Set(early.map((s) => s.guide)).size).toBe(2);
    // Each gets some of its levels, none all of them, and none more than a level over another.
    const gained = early.map((s) => {
      const g = fitted(shared, s.guide);
      const d = deriveBuild(g);
      const rest = g.steps[g.steps.findIndex((x) => x.id === s.step.id) + 1];
      expect(rest.build!.weaponId).toBe(s.step.build!.weaponId);
      expect(rest.build!.levelTo).toBeGreaterThan(s.step.build!.levelTo);
      return s.step.build!.levelTo - d.steps.get(s.step.id)!.start!.level;
    });
    expect(Math.min(...gained)).toBeGreaterThan(0);
    expect(Math.max(...gained) - Math.min(...gained)).toBeLessThanOrEqual(1);
    // What is left would not pay for one more level of either.
    for (const s of early) {
      const level = deriveBuild(fitted(shared, s.guide)).steps.get(s.step.id)!.level;
      expect(ch.storyAbs - ch.spentAbs).toBeLessThan(
        absForNextLevel(getWeapon(s.step.build!.weaponId).baseAbs, level),
      );
    }
  });

  test("leaves a chapter that is spent alone, and the chapters the player has left", () => {
    // Five plans on no grinding: every chapter but the last is used up by the steps due there.
    const tight = combinePlans(five, { buffer: 0, levelAhead: true });
    for (const ch of tight.chapters.slice(0, -1))
      expect(ch.spentAbs, `chapter ${ch.chapter}`).toBeLessThanOrEqual(ch.storyAbs);
    const later = combinePlans(three, { buffer: 0.3, levelAhead: true, current: 4 });
    for (const ch of later.chapters.filter((c) => c.chapter < 4))
      expect(ch.steps.filter((s) => s.ahead)).toEqual([]);
    expect(later.chapters.some((ch) => ch.steps.some((s) => s.ahead))).toBe(true);
  });

  test("saved and fitted again, the plans are where they were", () => {
    let n = 0;
    const copies = combinedCopies(ahead, { name: "Two", taken: [], newId: () => `id-${n++}` });
    for (const { guide, source } of copies) {
      expect(guideSchema.safeParse(guide).success, guide.title).toBe(true);
      expect(isStoryPlan(guide)).toBe(true);
      const at = chapterOf(ahead, source);
      for (const s of guide.steps) expect(s.chapterId, s.id).toBe(String(at.get(s.id)));
    }
    const again = combinePlans(
      copies.map((c) => c.guide),
      { buffer: 0.3, levelAhead: true },
    );
    copies.forEach(({ guide, source }) =>
      expect([...chapterOf(again, guide)]).toEqual([...chapterOf(ahead, source)]),
    );
  });
});

describe("a single plan", () => {
  test("is fitted to the story on its own, every step once, and what a chapter leaves over is used ahead", () => {
    let usedAhead = 0;
    for (const g of weaponGuides.filter((g) => planVariant(g.id) === "balanced")) {
      const c = combinePlans([g], { buffer: 0.3, levelAhead: true, makeAhead: true });
      const own = g.steps.filter((s) => s.build || s.buildUp || s.prepare).map((s) => s.id);
      const placed = order(c, g).filter((id) => own.includes(id));
      expect(new Set(placed), g.id).toEqual(new Set(own));
      expect(deriveBuild(fitted(c, g)).errors, g.id).toEqual([]);
      usedAhead += c.chapters.flatMap((ch) =>
        ch.steps.filter((s) => s.ahead || s.step.prepare),
      ).length;
    }
    expect(usedAhead).toBeGreaterThan(0);
  });
});

describe("side weapons made ahead", () => {
  const made = (c: CombinedPlan) =>
    c.chapters.flatMap((ch) =>
      ch.steps.filter((s) => s.step.prepare).map((s) => ({ ...s, chapter: ch.chapter })),
    );
  // The first sets of two and of three plans that make a side weapon ahead on 30% grinding.
  const makes = (set: Guide[]) => combinePlans(set, { buffer: 0.3, makeAhead: true });
  const sets = {
    two: findSet(2, makes, (c) => made(c).length > 0).set,
    three: findSet(3, makes, (c) => made(c).length > 0).set,
  };
  const chapterOf = (c: CombinedPlan, g: Guide, id: string) =>
    c.chapters.find((ch) => ch.steps.some((s) => s.guide === g && s.step.id === id))!.chapter;
  const itemsOf = (g: Guide) => {
    const all = new Map<string, number>();
    for (const s of g.steps) stepItems(s, all);
    return [...all].sort();
  };

  test("a side weapon a chapter can't pay for in full is bought and levelled there", () => {
    for (const [name, set] of Object.entries(sets)) {
      const plain = combinePlans(set, { buffer: 0.3 });
      const c = combinePlans(set, { buffer: 0.3, makeAhead: true });
      const early = made(c);
      expect(early.length, name).toBeGreaterThan(0);
      for (const s of early) {
        const g = fitted(c, s.guide);
        const [recipe] = s.step.prepare!.recipes;
        // Bought and levelled, nothing in it yet; the step that synths it adds its items, later.
        expect(recipe.stages.at(-1)!.synths).toEqual([]);
        expect(s.abs).toBeGreaterThan(0);
        const user = g.steps.find((x) =>
          x.build?.synths.some(
            (u) =>
              u.kind === "sphere" &&
              u.itemsHere &&
              JSON.stringify(unfilled(u.recipe)) === JSON.stringify(recipe),
          ),
        )!;
        expect(user.build!.weaponId).toBe(s.step.prepare!.weaponId);
        expect(chapterOf(c, s.guide, user.id)).toBeGreaterThan(s.chapter);
        expect(deriveBuild(g).steps.get(user.id)!.cost.gilda).toBeGreaterThan(0);
      }
      // It takes only what no step could use: every step of the plans is where it was.
      for (const g of set)
        for (const step of fitted(plain, g).steps)
          expect(chapterOf(c, g, step.id), `${name} ${step.id}`).toBe(chapterOf(plain, g, step.id));
      // Within the story and the buffer, as before.
      for (const ch of c.chapters.slice(0, -1)) {
        expect(ch.spentAbs).toBeLessThanOrEqual(ch.storyAbs * 1.3 + 1);
        expect(ch.spentGilda).toBeLessThanOrEqual(ch.storyGilda * 1.3 + 1);
      }
      for (const g of set) {
        // The same build with the same items at the same cost.
        const before = deriveBuild(g);
        const after = deriveBuild(fitted(c, g));
        expect([...after.errors, ...[...after.steps.values()].flatMap((x) => x.errors)]).toEqual(
          [],
        );
        // (The abilities in any order: a coin placed later adds its ability later.)
        const sorted = (f: typeof before.final) =>
          f && { ...f, abilities: [...f.abilities].sort() };
        expect(sorted(after.final)).toEqual(sorted(before.final));
        expect([after.total.abs, after.total.gilda]).toEqual([
          before.total.abs,
          before.total.gilda,
        ]);
        expect(itemsOf(fitted(c, g))).toEqual(itemsOf(g));
      }
    }
  });

  test("the weapon furthest behind gets the side weapon", () => {
    // What a chapter has left when no step fits pays for a side weapon of the plan that has had
    // the least of what it costs (its ABS and gilda), of those whose next step is due: one further
    // behind is passed over only when what is left doesn't pay for its side weapon, which can't be
    // told from outside. So: the first set of three where several plans are due and the side
    // weapon goes to the one furthest behind.
    const shares = (c: CombinedPlan, set: Guide[]) => {
      const [first] = made(c);
      const share = (g: Guide) => {
        const total = deriveBuild(g).total;
        const had = c.chapters
          .filter((ch) => ch.chapter <= first.chapter)
          .flatMap((ch) => ch.steps)
          .filter((s) => s.guide === g && !s.step.prepare)
          .reduce((n, s) => n + s.abs + s.gilda, 0);
        return had / (total.abs + total.gilda || 1);
      };
      // Due: its next step placed later than its own chapter.
      const due = set.filter((g) =>
        c.chapters.some(
          (ch) =>
            ch.chapter > first.chapter &&
            ch.steps.some((s) => s.guide === g && !s.step.prepare && s.from <= first.chapter),
        ),
      );
      return { first, due: due.map((g) => ({ g, share: share(g) })) };
    };
    const { made: c, set } = findSet(3, makes, (c, set) => {
      if (!made(c).length) return false;
      const { first, due } = shares(c, set);
      const least = Math.min(...due.map((d) => d.share));
      return due.length >= 2 && due.find((d) => d.g === first.guide)?.share === least;
    });
    const { first, due } = shares(c, set);
    expect(due.length).toBeGreaterThanOrEqual(2);
    for (const d of due)
      expect(due.find((x) => x.g === first.guide)!.share, d.g.title).toBeLessThanOrEqual(d.share);
  });

  test("a prepared side weapon without its prepare step, or the other way round, is an error", () => {
    const c = combinePlans(sets.two, { buffer: 0.3, makeAhead: true });
    const [prep] = made(c);
    const g = fitted(c, prep.guide);
    const errors = (x: Guide) => {
      const d = deriveBuild(x);
      return [...d.errors, ...[...d.steps.values()].flatMap((s) => s.errors)];
    };
    expect(errors({ ...g, steps: g.steps.filter((s) => s.id !== prep.step.id) })).toEqual([
      expect.stringMatching(/no earlier step prepares it/),
    ]);
    const unmarked = g.steps.map((s) =>
      s.build
        ? {
            ...s,
            build: {
              ...s.build,
              synths: s.build.synths.map((u) =>
                u.kind === "sphere" ? { kind: "sphere" as const, recipe: u.recipe } : u,
              ),
            },
          }
        : s,
    );
    expect(errors({ ...g, steps: unmarked })).toEqual([
      expect.stringMatching(/never used as spheres/),
    ]);
  });

  test("saved and fitted again, the plans are where they were; one already made stays made", () => {
    const opts = { buffer: 0.3, makeAhead: true };
    const c = combinePlans(sets.two, opts);
    let n = 0;
    const copies = combinedCopies(c, { name: "Two", taken: [], newId: () => `id-${n++}` });
    for (const { guide } of copies) expect(guideSchema.safeParse(guide).success).toBe(true);
    const where = (x: CombinedPlan, g: Guide) =>
      x.chapters.flatMap((ch) =>
        ch.steps.filter((s) => s.guide === g).map((s) => `${s.step.id}@${ch.chapter}`),
      );
    const again = combinePlans(
      copies.map((x) => x.guide),
      opts,
    );
    copies.forEach(({ guide, source }) => expect(where(again, guide)).toEqual(where(c, source)));
    // Without the option the side weapon goes back into its step, as the plan had it.
    const back = combinePlans(
      copies.map((x) => x.guide),
      { buffer: 0.3 },
    );
    expect(made(back)).toEqual([]);
    expect(back.chapters.map((ch) => [ch.spentAbs, ch.spentGilda])).toEqual(
      combinePlans(sets.two, { buffer: 0.3 }).chapters.map((ch) => [ch.spentAbs, ch.spentGilda]),
    );
    // Ticked, it was bought and levelled: it stays a step of its own, in its chapter.
    const [prep] = made(c);
    const owner = copies.find((x) => x.source === prep.guide)!.guide;
    const kept = combinePlans(
      copies.map((x) => x.guide),
      { buffer: 0.3, isDone: (g, s) => g === owner && s.id === prep.step.id },
    );
    expect(made(kept).map((s) => [s.step.id, s.chapter, s.done])).toEqual([
      [prep.step.id, prep.chapter, true],
    ]);
  });
});

describe("a saved combined plan fitted again", () => {
  test("comes out the same, for every pair of plans and every way of fitting", () => {
    // What "Edit combined plan" does: the saved copies fitted again with the fit they were saved
    // with. Two of a plan's steps joined into one would claim the later one's work can be done
    // as early as the first, and fitted again it was pulled there.
    const all = weaponGuides.filter((g) => planVariant(g.id) === "balanced");
    const where = (x: CombinedPlan, g: Guide) =>
      x.chapters.flatMap((ch) =>
        ch.steps.filter((s) => s.guide === g).map((s) => `${s.step.id}@${ch.chapter}`),
      );
    const fits = [
      { buffer: 0 },
      { buffer: 0.3 },
      { buffer: 0.3, makeAhead: true },
      { buffer: 0.3, levelAhead: true, makeAhead: true },
    ];
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++)
        for (const fit of fits) {
          const c = combinePlans([all[i], all[j]], fit);
          let n = 0;
          const copies = combinedCopies(c, { name: "Two", taken: [], newId: () => `id-${n++}` });
          const again = combinePlans(
            copies.map((x) => x.guide),
            fit,
          );
          for (const { guide, source } of copies)
            expect(where(again, guide), `${source.title} ${JSON.stringify(fit)}`).toEqual(
              where(c, source),
            );
        }
    // (Some 220 fits: more than the default time when the tests run side by side.)
  }, 60_000);
});

describe("saving a combined plan", () => {
  const combined = combinePlans(five, { buffer: 0.3 });
  const ids = ["c", "a", "b", "d", "e", "f"];
  const copies = combinedCopies(combined, {
    name: "Combined: five weapons",
    taken: [five[0].title],
    versionOf: (g) => planVersion(g.id),
    newId: () => ids.shift()!,
  });

  test("makes one plan of the user's own per weapon, all in one collection", () => {
    expect(copies.map((c) => c.source)).toEqual(five);
    for (const { guide, source } of copies) {
      expect(guide.kind).toBe("custom");
      expect(guide.collection).toEqual({ id: "c", name: "Combined: five weapons" });
      // A built-in plan's copy remembers the plan it came from, as a started plan does.
      expect(guide.from).toEqual({ id: source.id, version: planVersion(source.id) });
      expect(newerPlan(guide)).toBeUndefined();
      expect(guideSchema.safeParse(guide).success, guide.title).toBe(true);
    }
    expect(new Set(copies.map((c) => c.guide.id)).size).toBe(5);
    // A title already among the user's guides gets a number.
    expect(copies[0].guide.title).toBe(`${five[0].title} (2)`);
  });

  test("puts every step, split ones too, in the chapter the combined plan gave it", () => {
    for (const { guide, source } of copies) {
      const plan = combined.plans.find((p) => p.source === source)!.guide;
      expect(guide.steps.map((s) => s.id)).toEqual(plan.steps.map((s) => s.id));
      guide.steps.forEach((step, i) => {
        const at = combined.chapters.find((c) =>
          c.steps.some((s) => s.guide === source && s.step.id === step.id),
        )!;
        expect(step.chapterId, `${guide.title} ${step.id}`).toBe(String(at.chapter));
        // A step that moved is no longer tied to a section of its old chapter.
        const before = plan.steps[i];
        if (before.chapterId === step.chapterId) expect(step.sectionId).toBe(before.sectionId);
        else expect(step.sectionId).toBeUndefined();
        expect(step.notes).not.toMatch(/more than the story/);
      });
      // Still the same build: valid, at the same cost.
      const d = deriveBuild(guide);
      expect([...d.errors, ...[...d.steps.values()].flatMap((s) => s.errors)]).toEqual([]);
      const whole = deriveBuild(source).total;
      expect([d.total.abs, d.total.gilda]).toEqual([whole.abs, whole.gilda]);
      expect(isStoryPlan(guide)).toBe(true);
    }
  });

  test("together the saved plans stay within the story and the buffer until the last chapter", () => {
    const load = plansLoad(copies.map((c) => c.guide));
    // (Chapter 7 is the plans' last: it takes what is left, with the grinding.)
    for (const row of load.filter((r) => r.chapter < 7)) {
      expect(row.abs, `chapter ${row.chapter}`).toBeLessThanOrEqual(row.storyAbs * 1.3 + 1);
      expect(row.gilda, `chapter ${row.chapter}`).toBeLessThanOrEqual(row.storyGilda * 1.3 + 1);
    }
  });

  test("an edited combined plan stays the collection it was, and remembers how it was fitted", () => {
    const fit = { buffer: 0.5, ahead: false };
    const first = combinedCopies(combinePlans(five.slice(0, 2), { buffer: 0.5 }), {
      name: "Two",
      taken: [],
      fit,
    });
    const guides = first.map((c) => c.guide);
    for (const g of guides) {
      expect(g.collection).toEqual({ id: guides[0].collection!.id, name: "Two", fit });
      expect(guideSchema.safeParse(g).success).toBe(true);
    }
    // The link to edit it: its plans, the collection to save over, and what differs from the start.
    expect(editCombinedHref(guides)).toBe(
      `/tools/combine?plans=${guides.map((g) => g.id).join(",")}&replace=${guides[0].collection!.id}&buffer=50&ahead=off`,
    );
    // One saved before the fit was kept opens with the tab's own start.
    const older = guides.map((g) => ({ ...g, collection: { id: "c", name: "Two" } }));
    expect(editCombinedHref(older)).toBe(
      `/tools/combine?plans=${guides.map((g) => g.id).join(",")}&replace=c`,
    );
    const again = combinedCopies(combinePlans(guides, { buffer: 0.3 }), {
      name: "Two, with less grinding",
      taken: [],
      collectionId: guides[0].collection!.id,
    });
    for (const { guide } of again)
      expect(guide.collection).toEqual({
        id: guides[0].collection!.id,
        name: "Two, with less grinding",
      });
  });

  test("a plan of the user's own keeps its origin, and plans without a version get none", () => {
    const mine = startedCopy(five[1], "an-older-version", []);
    const own = combinedCopies(combinePlans([mine, five[0]], { buffer: 0 }), {
      name: "Two",
      taken: [],
    });
    expect(own.find((c) => c.source === mine)!.guide.from).toEqual(mine.from);
    expect(own.find((c) => c.source === five[0])!.guide.from).toBeUndefined();
  });
});

describe("coins float", () => {
  test("a coin a plan leaves for a later chapter goes on the weapon once the story has paid for it", () => {
    let earlier = 0;
    for (const g of weaponGuides.filter((g) => planVariant(g.id) === "balanced")) {
      // The plan with its first coin moved to its next work step in a later chapter.
      const i = g.steps.findIndex((s) => s.build?.synths.some(isCoin));
      if (i < 0) continue;
      const coin = g.steps[i].build!.synths.find(isCoin)!;
      if (coin.kind !== "item") continue;
      const j = g.steps.findIndex(
        (x, n) => n > i && !!x.build && Number(x.chapterId) > Number(g.steps[i].chapterId),
      );
      if (j < 0) continue;
      const steps = g.steps.map((x, n) =>
        n === i
          ? { ...x, build: { ...x.build!, synths: x.build!.synths.filter((y) => y !== coin) } }
          : n === j
            ? { ...x, build: { ...x.build!, synths: [...x.build!.synths, coin] } }
            : x,
      );
      const late: Guide = { ...g, steps };
      if (deriveBuild(late).errors.length) continue;
      const c = combinePlans([late], { buffer: 0.3, coinsAhead: true });
      expect(deriveBuild(fitted(c, late)).errors, g.id).toEqual([]);
      const at = c.chapters.find((ch) =>
        ch.steps.some(
          (x) =>
            x.guide === late &&
            x.step.build?.synths.some((y) => y.kind === "item" && y.name === coin.name),
        ),
      )!.chapter;
      expect(at, g.id).toBeLessThanOrEqual(Number(steps[j].chapterId));
      if (at < Number(steps[j].chapterId)) earlier++;
    }
    expect(earlier).toBeGreaterThan(0);
  });
});
