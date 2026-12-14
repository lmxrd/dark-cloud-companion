// The migration from state version 3: every v3 guide becomes guides and plans that keep its
// content, and every tick a v3 guide had still has something to tick in version 4.
import { describe, expect, test } from "vitest";
import { createProfile } from "../profiles";
import { migrateGuide, migrateProfile, notesGuideId } from "./to-v4";
import type { GuideV3, ProfileV3 } from "./v3";
import { stateToBuildStart } from "@/lib/planner/to-guide/from-stages";
import { freshState } from "@/lib/weapons/mechanics";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { guideView } from "@/lib/content/guide-view";
import { planView } from "@/lib/content/plan-view";
import { stepTickIds } from "@/lib/guide/view/progress";
import { deriveBuild } from "@/lib/guide/derive";
import { releasedPlans } from "@/lib/guide/compat/released";

const start = stateToBuildStart(freshState(getWeapon("battle-wrench")), 1);

/** A v3 guide with notes of every kind: text lines, refs, sub-steps, an empty step. */
const notesGuide = (id = "route"): GuideV3 => ({
  id,
  title: "My route",
  kind: "custom",
  steps: [
    {
      id: "s1",
      title: "Photos",
      notes: "Take a picture of the clock.",
      chapterId: "1",
      sectionId: "battle-with-rats",
      entries: [
        { kind: "text", id: "i1", text: "Clock" },
        { kind: "item", ref: "photo:night-stalker" },
      ],
      substeps: [
        { id: "a", title: "Talk", notes: "To Cedric.", entries: [] },
        { id: "b", title: "", notes: "", entries: [{ kind: "text", id: "i2", text: "Fish" }] },
      ],
    },
    { id: "s2", title: "Anytime thing", notes: "", entries: [] },
    { id: "s3", title: "In chapter 2", notes: "", chapterId: "2", entries: [] },
  ],
});

/** A v3 weapon plan (two steps) with some notes on a work step. */
const workGuide = (id = "plan"): GuideV3 => ({
  id,
  title: "Mine",
  kind: "custom",
  build: start,
  steps: [
    {
      id: "w1",
      title: "Level",
      notes: "Grind a little.",
      chapterId: "1",
      sectionId: "battle-with-rats",
      entries: [{ kind: "text", id: "t1", text: "Buy gems" }],
      build: { weaponId: "battle-wrench", levelTo: 2, synths: [] },
    },
    {
      id: "w2",
      title: "Level more",
      notes: "",
      chapterId: "2",
      entries: [],
      build: { weaponId: "battle-wrench", levelTo: 3, synths: [] },
    },
  ],
});

/** Every tick a v3 guide can have, by its v3 id. */
const v3Ticks = (g: GuideV3) =>
  g.steps.flatMap((s) => stepTickIds(g, s)).filter((t) => t.startsWith("g:"));

describe("a v3 guide", () => {
  test("of notes becomes a guide: a note per step, checklist line and sub-step, placed as it was", () => {
    const m = migrateGuide(notesGuide());
    expect(m.plan).toBeUndefined();
    expect(m.guide?.notes).toEqual([
      {
        id: "s1",
        title: "Photos",
        text: "Take a picture of the clock.",
        refs: ["photo:night-stalker"],
        at: { afterSectionId: "battle-with-rats" },
      },
      { id: "s1.i1", text: "Clock", tickable: true, at: { afterSectionId: "battle-with-rats" } },
      {
        id: "s1.a",
        title: "Talk",
        text: "To Cedric.",
        tickable: true,
        at: { afterSectionId: "battle-with-rats" },
      },
      { id: "s1.b", text: "", at: { afterSectionId: "battle-with-rats" } },
      { id: "s1.i2", text: "Fish", tickable: true, at: { afterSectionId: "battle-with-rats" } },
      { id: "s2", title: "Anytime thing", text: "", tickable: true },
      { id: "s3", title: "In chapter 2", text: "", tickable: true, at: { chapterId: "2" } },
    ]);
  });

  test("of weapon work becomes a plan under the same id; its ticks are p:<plan>:…", () => {
    const g = workGuide();
    const m = migrateGuide(g);
    expect(m.guide).toBeUndefined();
    expect(m.plan?.id).toBe("plan");
    expect(m.plan?.target).toBe("battle-wrench");
    expect(m.plan?.steps.map((s) => [s.id, s.chapterId, s.sectionId])).toEqual([
      ["w1", "1", "battle-with-rats"],
      ["w2", "2", undefined],
    ]);
    expect(m.plan?.steps[0].notes).toEqual([
      { id: "notes", text: "Grind a little." },
      { id: "t1", text: "Buy gems", tickable: true },
    ]);
    expect(m.tick("g:plan:w1")).toBe("p:plan:w1");
    expect(m.tick("g:plan:w1:t1")).toBe("p:plan:w1:t1");
    expect(m.tick("g:plan:w1:synth-items")).toBe("p:plan:w1:synth-items");
  });

  test("mixed becomes a plan and a guide beside it", () => {
    const g: GuideV3 = {
      ...workGuide("mix"),
      steps: [...workGuide().steps, ...notesGuide().steps],
    };
    const m = migrateGuide(g);
    expect(m.plan?.id).toBe("mix");
    expect(m.plan?.steps.map((s) => s.id)).toEqual(["w1", "w2"]);
    expect(m.guide?.id).toBe(notesGuideId("mix"));
    expect(m.tick("g:mix:s1:i1")).toBe(`n:${notesGuideId("mix")}:s1.i1`);
  });

  test("every tick it had has a place to go, and that place is ticked as the step was", () => {
    for (const g of [
      notesGuide(),
      workGuide(),
      { ...workGuide("mix"), steps: [...workGuide().steps, ...notesGuide().steps] },
    ]) {
      const m = migrateGuide(g);
      const now = new Set([
        ...(m.plan ? planView(m.plan).steps.flatMap((s) => stepTickIds(planView(m.plan!), s)) : []),
        ...(m.guide
          ? guideView(m.guide).steps.flatMap((s) => stepTickIds(guideView(m.guide!), s))
          : []),
      ]);
      for (const t of v3Ticks(g)) {
        const next = m.tick(t);
        expect(next, t).toBeDefined();
        expect(now.has(next!), `${t} → ${next}`).toBe(true);
      }
    }
  });

  test("a released built-in plan migrates to a plan the simulator builds the same", () => {
    for (const g of releasedPlans) {
      const m = migrateGuide(g);
      expect(m.plan, g.id).toBeDefined();
      const before = deriveBuild(g);
      const after = deriveBuild(planView(m.plan!));
      expect(after.total, g.id).toEqual(before.total);
      expect(after.errors, g.id).toEqual(before.errors);
    }
  });
});

describe("a v3 profile", () => {
  const v3 = (over: Partial<ProfileV3>): ProfileV3 => {
    const {
      guides: _g,
      plans: _p,
      collections: _c,
      followed: _f,
      shopping,
      ...rest
    } = createProfile("Old");
    return {
      ...rest,
      shopping: { ...shopping, goals: [] },
      activeGuides: ["main"],
      guides: [],
      ...over,
    };
  };

  test("keeps the order and the switches, the walkthrough where it was", () => {
    const p = migrateProfile(
      v3({
        guides: [notesGuide("a"), workGuide("b"), notesGuide("c")],
        activeGuides: ["b", "main"],
        walkthroughAfter: ["a", "b"],
      }),
    );
    expect(p.followed).toEqual([
      { kind: "guide", id: "a", on: false },
      { kind: "plan", id: "b", on: true },
      { kind: "story", on: true },
      { kind: "guide", id: "c", on: false },
    ]);
  });

  test("makes a combined plan's guides a collection that keeps them as they are", () => {
    const collection = { id: "col", name: "Set", fit: { buffer: 0.3, ahead: true } };
    const p = migrateProfile(
      v3({
        guides: [
          { ...workGuide("x"), collection },
          { ...workGuide("y"), collection },
        ],
        activeGuides: ["x", "y"],
      }),
    );
    expect(p.collections).toEqual([
      { id: "col", name: "Set", guideIds: [], planIds: ["x", "y"], combine: { mode: "as-is" } },
    ]);
    expect(p.followed).toEqual([
      { kind: "story", on: false },
      { kind: "collection", id: "col", on: true },
    ]);
  });

  test("moves the ticks and the shopping goals; keeps the game's own ticks", () => {
    const p = migrateProfile(
      v3({
        guides: [workGuide("x"), notesGuide("n")],
        checks: {
          "g:x:w1": true,
          "g:n:s1:i1": true,
          "photo:night-stalker": true,
          "g:gone:s": true,
        },
        shopping: {
          goals: [
            { id: "1", kind: "build", guideId: "x", stepIds: ["w1"] },
            { id: "2", kind: "build", guideId: "n", stepIds: ["s1"] },
          ],
          have: {},
          invent: [],
          group: "stops",
        },
      }),
    );
    expect(p.checks).toEqual({
      "p:x:w1": true,
      "n:n:s1.i1": true,
      "photo:night-stalker": true,
      "g:gone:s": true,
    });
    expect(p.shopping.goals).toEqual([{ id: "1", kind: "build", planId: "x", stepIds: ["w1"] }]);
  });
});

describe("a v3 work step's notes", () => {
  test("keep its sub-steps and the story sections it lists, every tick with a place", () => {
    const g = workGuide();
    g.steps[0] = {
      ...g.steps[0],
      entries: [...g.steps[0].entries, { kind: "section", ref: "battle-with-rats" }],
      substeps: [
        { id: "a", title: "Talk", notes: "To Cedric.", entries: [] },
        { id: "b", title: "Shop", notes: "", entries: [{ kind: "text", id: "i2", text: "Fish" }] },
      ],
    };
    const { plan, tick } = migrateGuide(g);
    const view = planView(plan!);
    const ticks = new Set(view.steps.flatMap((s) => stepTickIds(view, s)));
    for (const t of v3Ticks(g)) expect(ticks, t).toContain(tick(t));
    expect(tick("g:plan:w1:a")).toBe("p:plan:w1:a");
    expect(tick("g:plan:w1:i2")).toBe("p:plan:w1:i2");
    // The section is shown as a section again, its facts and medals with it.
    expect(view.steps[0].entries).toContainEqual({ kind: "section", ref: "battle-with-rats" });
    expect(view.steps[0].entries).toContainEqual({
      kind: "text",
      id: "a",
      text: "Talk: To Cedric.",
    });
  });

  test("a long id still makes a valid id for the notes beside the plan", () => {
    expect(notesGuideId("x".repeat(200))).toHaveLength(200);
  });
});
