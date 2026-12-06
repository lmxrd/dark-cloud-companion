// The main walkthrough's layout: a card for each moment, everything listed once, and nothing
// listed before it can be had.
import { describe, expect, test } from "vitest";
import { checklist, ITEM_GROUP_OF, ITEM_GROUPS, sectionById } from "@/lib/data";
import { collectables, core } from "@/lib/gamedata";
import { tick } from "@/lib/gamedata/ticks";
import { mainWalkthrough } from "./main";

const byId = new Map(checklist.map((i) => [i.id, i]));
const itemsOf = (step: (typeof mainWalkthrough.steps)[number]) =>
  step.entries.flatMap((e) => (e.kind === "item" ? [byId.get(e.ref)!] : []));
const at = new Map(mainWalkthrough.steps.map((s, i) => [s.id, i]));
/** The card an item is listed on. */
const cardOf = new Map(mainWalkthrough.steps.flatMap((s) => itemsOf(s).map((i) => [i.id, s])));

describe("the main walkthrough", () => {
  test("lists every item once", () => {
    const listed = mainWalkthrough.steps.flatMap((s) => itemsOf(s).map((i) => i.id));
    expect(listed.length).toBe(new Set(listed).size);
    expect(new Set(listed)).toEqual(new Set(checklist.map((i) => i.id)));
  });

  test("a floor's card holds what is there during it, and the card after it the rest", () => {
    for (const step of mainWalkthrough.steps) {
      const section = step.sectionId ? sectionById.get(step.sectionId) : undefined;
      const facts = step.entries.some((e) => e.kind === "section");
      if (!section || section.kind === "story") {
        expect(facts, step.id).toBe(false);
        continue;
      }
      // A floor has its own card, and at most one card after it, right behind.
      if (facts)
        expect(
          itemsOf(step).some((i) => i.after),
          step.id,
        ).toBe(false);
      else {
        expect(step.id).toBe(`sec-${section.id}-after`);
        expect(
          itemsOf(step).every((i) => i.after),
          step.id,
        ).toBe(true);
        expect(at.get(step.id)).toBe(at.get(`sec-${section.id}`)! + 1);
      }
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
