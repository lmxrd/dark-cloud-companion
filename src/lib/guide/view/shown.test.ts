// The cards a view shows: steps with nothing left to show are left out, and in the main
// walkthrough the cards between floors that end up next to each other are one card.
import { describe, expect, test } from "vitest";
import { checklist } from "@/lib/gamedata/checklist/data";
import { mainWalkthrough } from "../main";
import { isStepDone, stepTickIds } from "./progress";
import { shownSteps, type StepFilters } from "./shown";
import type { Guide, Step } from "../types";

const all: StepFilters = {
  hideDone: false,
  hidePostgame: false,
  showFacts: true,
  needle: "",
};
const chapter = (id: string) =>
  mainWalkthrough.steps.filter((s) => s.chapterId === id).map((step, index) => ({ step, index }));
const titles = (placed: { step: Step }[]) => placed.map((p) => p.step.title);
const ticks = (placed: { step: Step }[]) =>
  placed.flatMap((p) => stepTickIds(mainWalkthrough, p.step)).sort();
const named = (name: string) => checklist.find((i) => i.name === name)!.id;

describe("the cards a view shows", () => {
  test("with nothing hidden, the walkthrough's cards are shown as they are", () => {
    const placed = chapter("1");
    expect(shownSteps(mainWalkthrough, placed, {}, all)).toEqual(placed);
  });

  test("the cards before and after a finished floor that is hidden are one card", () => {
    // The boss's only tick; "Hide completed" then leaves its card out (as the dashboard does).
    const checks = { [named("Clown Robo's Attack")]: true as const };
    const hideDone = { ...all, hideDone: true };
    const open = chapter("1").filter((p) => !isStepDone(mainWalkthrough, p.step, checks));
    expect(titles(open)).not.toContain("Halloween the Clown Robo");
    const shown = shownSteps(mainWalkthrough, open, checks, hideDone);
    const last = shown.at(-1)!.step;
    expect(last.title).toBe(
      "After Sweet, Scary Treasure Chest · After Halloween the Clown Robo · End of chapter 1",
    );
    expect(last.id).toBe("sec-sweet-scary-treasure-chest-after");
    // By kind: the ideas, the inventions, then the power-up of the first card.
    const names = last.entries.map((e) =>
      e.kind === "item" ? checklist.find((i) => i.id === e.ref)?.name : undefined,
    );
    expect(names).toEqual([
      "Iron Bridge",
      "Waterfall",
      "Clown Hand",
      "Tasty Water",
      "Fruit of Eden",
    ]);
    // Nothing is lost or listed twice, and the floors still shown keep their cards apart.
    expect(ticks(shown)).toEqual(ticks(open));
    expect(titles(shown)).toContain("After Steve's Battle");
  });

  test("with hide completed, hiding floors with only medals leaves out those cards and joins their neighbours", () => {
    const placed = chapter("1");
    const medalOnly = (step: Step) =>
      step.entries.length > 0 && step.entries.every((e) => e.kind === "section");
    const before = placed.filter((p) => medalOnly(p.step));
    expect(before.length).toBeGreaterThan(0);
    const medalOnlyOn = { ...all, hideDone: true, hideMedalOnly: true };
    // Without "Hide completed" the setting does nothing.
    expect(shownSteps(mainWalkthrough, placed, {}, { ...all, hideMedalOnly: true })).toHaveLength(
      shownSteps(mainWalkthrough, placed, {}, all).length,
    );
    const shown = shownSteps(mainWalkthrough, placed, {}, medalOnlyOn);
    expect(shown.some((p) => medalOnly(p.step))).toBe(false);
    expect(shown.length).toBeLessThan(placed.length);
    // Nothing that can be ticked besides medals is lost.
    const items = (ps: { step: Step }[]) =>
      ps
        .flatMap((p) => p.step.entries)
        .filter((e) => e.kind === "item")
        .map((e) => (e.kind === "item" ? e.ref : ""))
        .sort();
    expect(items(shown)).toEqual(items(placed));
    // Floors with a scoop, a photo or a badge to take stay.
    const floorWithItem = placed.find(
      (p) => p.step.entries.some((e) => e.kind === "section") && !medalOnly(p.step),
    );
    if (floorWithItem) expect(titles(shown)).toContain(floorWithItem.step.title);
    // The medals chip still shows every floor's medals.
    const medals = { ...medalOnlyOn, category: "medal" as const };
    expect(shownSteps(mainWalkthrough, placed, {}, medals).length).toBe(
      shownSteps(
        mainWalkthrough,
        placed,
        {},
        { ...all, hideDone: true, category: "medal" as const },
      ).length,
    );
  });

  test("a floor whose other entries are all ticked counts as one with only medals", () => {
    const placed = chapter("1");
    const floor = placed.find(
      (p) =>
        p.step.entries.some((e) => e.kind === "section") &&
        p.step.entries.some((e) => e.kind === "item"),
    )!;
    expect(floor).toBeDefined();
    const ids = floor.step.entries.flatMap((e) => (e.kind === "item" ? [e.ref] : []));
    const f = { ...all, hideDone: true, hideMedalOnly: true };
    const ticked = Object.fromEntries(ids.map((id) => [id, true as const]));
    expect(titles(shownSteps(mainWalkthrough, placed, ticked, f))).not.toContain(floor.step.title);
    // One left to tick keeps it.
    const allButOne = Object.fromEntries(ids.slice(1).map((id) => [id, true as const]));
    expect(titles(shownSteps(mainWalkthrough, placed, allButOne, f))).toContain(floor.step.title);
  });

  test("under a category chip the cards left next to each other are one card", () => {
    const chip = { ...all, category: "powerup" as const };
    const shown = shownSteps(mainWalkthrough, chapter("1"), {}, chip);
    expect(titles(shown)).toEqual([
      "After Battle with Rats · After Steve's Battle · After Sweet, Scary Treasure Chest",
    ]);
  });

  test("a card of many moments is named after the first and the last", () => {
    const chip = { ...all, category: "powerup" as const };
    const placed = chapter("4");
    const shown = shownSteps(mainWalkthrough, placed, {}, chip);
    expect(shown).toHaveLength(1);
    const { title } = shown[0].step;
    expect(title).toMatch(/^[^·]+ – [^·]+$/);
    const [first, last] = title.split(" – ");
    const joined = placed.filter((p) =>
      p.step.entries.some(
        (e) => e.kind === "item" && checklist.find((i) => i.id === e.ref)!.category === "powerup",
      ),
    );
    expect(joined.length).toBeGreaterThan(3);
    expect(joined[0].step.title.startsWith(first)).toBe(true);
    expect(joined.at(-1)!.step.title.endsWith(last)).toBe(true);
  });

  test("another guide's steps are never joined, only left out when they show nothing", () => {
    const step = (id: string, text: string): Step => ({
      id,
      title: id,
      notes: "",
      chapterId: "1",
      entries: [{ kind: "text", id: "t", text }],
    });
    const guide: Guide = {
      id: "mine",
      title: "Mine",
      kind: "custom",
      steps: [step("a", "buy bread"), step("b", "sell bread"), step("c", "fish")],
    };
    const placed = guide.steps.map((s, index) => ({ step: s, index }));
    expect(shownSteps(guide, placed, {}, all)).toEqual(placed);
    expect(titles(shownSteps(guide, placed, {}, { ...all, needle: "bread" }))).toEqual(["a", "b"]);
  });
});
