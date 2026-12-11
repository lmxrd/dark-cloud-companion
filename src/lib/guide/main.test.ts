// The main walkthrough's layout: a card for each moment, everything listed once, and nothing
// listed before it can be had.
import { describe, expect, test } from "vitest";
import {
  checklist,
  ITEM_GROUP_OF,
  ITEM_GROUPS,
  sectionById,
  sectionsOf,
} from "@/lib/gamedata/checklist/data";
import { collectables, core } from "@/lib/gamedata";
import { tick } from "@/lib/gamedata/checklist/ticks";
import { mainWalkthrough } from "./main";

const byId = new Map(checklist.map((i) => [i.id, i]));
/** The items a card lists to be ticked (not those it only warns to leave for now). */
const itemsOf = (step: (typeof mainWalkthrough.steps)[number]) =>
  step.entries.flatMap((e) => (e.kind === "item" && !e.notYet ? [byId.get(e.ref)!] : []));
/** A dungeon floor's or boss fight's own card (the one with its facts). */
const isFloor = (step: (typeof mainWalkthrough.steps)[number]) =>
  step.entries.some((e) => e.kind === "section");
const at = new Map(mainWalkthrough.steps.map((s, i) => [s.id, i]));
/** The card an item is listed on. */
const cardOf = new Map(mainWalkthrough.steps.flatMap((s) => itemsOf(s).map((i) => [i.id, s])));

describe("the main walkthrough", () => {
  test("lists every item once", () => {
    const listed = mainWalkthrough.steps.flatMap((s) => itemsOf(s).map((i) => i.id));
    expect(listed.length).toBe(new Set(listed).size);
    expect(new Set(listed)).toEqual(new Set(checklist.map((i) => i.id)));
  });

  test("a thing to be left for now is listed where it is first there, before it is ticked", () => {
    const early = mainWalkthrough.steps.flatMap((s) =>
      s.entries.flatMap((e) => (e.kind === "item" && e.notYet ? [{ step: s, ref: e.ref }] : [])),
    );
    expect(early.map((e) => e.ref)).toEqual(checklist.filter((i) => i.thereFrom).map((i) => i.id));
    for (const { step, ref } of early) {
      // (The card is named after every moment it covers.)
      expect(step.title, ref).toContain(sectionById.get(byId.get(ref)!.thereFrom!)!.title);
      expect(at.get(step.id)!, ref).toBeLessThan(at.get(cardOf.get(ref)!.id)!);
    }
  });

  test("a floor's card holds what is there during it, and the card after it the rest", () => {
    // A floor has its own card, with its facts and nothing that comes once it is cleared.
    for (const step of mainWalkthrough.steps.filter(isFloor)) {
      expect(step.id).toBe(`sec-${step.sectionId}`);
      expect(sectionById.get(step.sectionId!)!.kind, step.id).not.toBe("story");
      expect(step.entries.filter((e) => e.kind === "section")).toEqual([
        { kind: "section", ref: step.sectionId },
      ]);
      expect(
        itemsOf(step).some((i) => i.after),
        step.id,
      ).toBe(false);
    }
    // What comes once it is cleared is on the card right behind it.
    for (const item of checklist.filter((i) => i.after))
      expect(at.get(cardOf.get(item.id)!.id), item.name).toBe(at.get(`sec-${item.sectionId}`)! + 1);
  });

  test("everything between two floors is one card, named after the moments it covers", () => {
    const { steps } = mainWalkthrough;
    for (const [i, step] of steps.entries()) {
      if (isFloor(step)) continue;
      const next = steps[i + 1];
      if (next && next.chapterId === step.chapterId) expect(isFloor(next), step.id).toBe(true);
      // The floor before it and each point in the story it has things of.
      const floor =
        i > 0 && isFloor(steps[i - 1]) ? sectionById.get(steps[i - 1].sectionId!) : null;
      const after = floor && itemsOf(step).some((item) => item.sectionId === floor.id);
      const story = sectionsOf(step.chapterId!).filter(
        (s) => s.kind === "story" && itemsOf(step).some((item) => item.sectionId === s.id),
      );
      const moments = [...(after ? [`After ${floor.title}`] : []), ...story.map((s) => s.title)];
      for (const moment of moments) expect(step.title, step.id).toContain(moment);
      expect(step.title.split(" · ").length, step.title).toBe(Math.max(moments.length, 1));
    }
  });

  test("a card lists its items kind by kind, in the order of the kinds", () => {
    for (const step of mainWalkthrough.steps) {
      const groups = itemsOf(step).map((i) => ITEM_GROUPS.indexOf(ITEM_GROUP_OF[i.category]));
      expect(groups, step.id).toEqual([...groups].sort((a, b) => a - b));
    }
  });

  test("an invention is not listed before a photo of its recipe", () => {
    for (const item of checklist.filter((i) => i.category === "invention")) {
      for (const part of item.recipe ?? []) {
        const photo = cardOf.get(tick.photo(part.id))!;
        expect(
          at.get(photo.id)! <= at.get(cardOf.get(item.id)!.id)!,
          `${item.name} is listed before ${part.name}`,
        ).toBe(true);
      }
    }
  });

  test("nothing in a future area is listed before its Time Gate opens", () => {
    const order = (id: string) => {
      const s = sectionById.get(id)!;
      return Number(s.chapterId) * 1000 + s.position;
    };
    for (const future of core.towns.filter((t) => t.presentTownId)) {
      const start = core.towns.find((t) => t.id === future.presentTownId)!.georamaSectionId!;
      for (const item of checklist.filter((i) => i.townId === future.id && i.sectionId))
        expect(order(item.sectionId!), `${item.name} (${future.name})`).toBeGreaterThanOrEqual(
          order(start),
        );
    }
  });

  test("a photo of something a Georama task restores is listed where the task can first be done", () => {
    const tasks = new Map(collectables.georamaTasks.map((t) => [t.id, t]));
    // The last card a task's goals (and the tasks it needs) are on.
    const done = (id: number): number =>
      Math.max(
        ...tasks
          .get(id)!
          .goals.map((g) =>
            g.type === "task-completed"
              ? done(g.requiredTaskId!)
              : (at.get(cardOf.get(tick.georamaGoal(g.id))?.id ?? "") ?? -1),
          ),
      );
    for (const p of collectables.photos.filter((p) => p.afterGeoramaTaskId))
      expect(at.get(cardOf.get(tick.photo(p.id))!.id), p.name).toBe(done(p.afterGeoramaTaskId!));
  });

  test("no monster badge is listed before the first one can be had", () => {
    const badges = collectables.monsterClasses.map((c) =>
      at.get(cardOf.get(tick.badge(c.id))!.id)!,
    );
    // The Flora Badge is bought once Jurak has given Monica the Badge Box.
    expect(Math.min(...badges)).toBe(at.get(cardOf.get(tick.badge("flora"))!.id));
  });

  test("the notes name no guide and use none of their map labels", () => {
    const notes = checklist.flatMap((i) => i.notes ?? []);
    for (const n of notes) {
      expect(n, n).not.toMatch(/\bguides?\b|\bfaq\b|walkthrough/i);
      expect(n, n).not.toMatch(/\b[A-Z]\d\b|\b(TG|GT|GP|GW|OR|J[NESW]|CCW|CW)\b|\b[A-Z]\.[A-Z]/);
    }
  });
});
