import { describe, expect, it } from "vitest";
import { sectionsOf } from "@/lib/gamedata/checklist/data";
import { planVariant, weaponGuides } from "../../plans/builtin";
import { mainWalkthrough } from "../main";
import { entryTickIds } from "../refs";
import { stepTickIds } from "./progress";
import type { StepFilters } from "./shown";
import { anytimeTimeline, chapterTimeline } from "./timeline";
import { guideView, viewToGuide } from "@/lib/content/guide-view";
import type { Place } from "@/lib/content/schemas";

const filters: StepFilters = { hideDone: false, hidePostgame: false, showFacts: false, needle: "" };
const plan = weaponGuides.find(
  (g) => g.id.startsWith("island-king-") && planVariant(g.id) === "balanced",
)!;
const guides = [mainWalkthrough, plan];

describe("a chapter as one line of moments", () => {
  const lines = chapterTimeline(guides, "2", {}, filters);
  const order = new Map(sectionsOf("2").map((s, i) => [s.id, i]));

  it("keeps the main walkthrough's cards in their order", () => {
    const main = lines.filter((l) => l.guide === mainWalkthrough).map((l) => l.index);
    expect(main).toEqual([...main].sort((a, b) => a - b));
    expect(main.length).toBeGreaterThan(5);
  });

  it("puts a plan's step after the moment it is placed at, before the next floor", () => {
    const work = lines.filter((l) => l.guide === plan);
    expect(work.length).toBeGreaterThan(0);
    for (const w of work) {
      const at = lines.indexOf(w);
      const place = w.section ? order.get(w.section.id)! : -1;
      for (const [i, l] of lines.entries()) {
        if (l.guide !== mainWalkthrough || !l.section) continue;
        const there = order.get(l.section.id)!;
        if (there <= place) expect(i, `${l.step.title} before ${w.step.title}`).toBeLessThan(at);
        if (there > place && (l.kind === "floor" || l.kind === "boss"))
          expect(i, `${l.step.title} after ${w.step.title}`).toBeGreaterThan(at);
      }
    }
  });

  it("says what each line is", () => {
    expect(lines.some((l) => l.kind === "floor")).toBe(true);
    expect(lines.some((l) => l.kind === "boss")).toBe(true);
    expect(lines.some((l) => l.kind === "between")).toBe(true);
    expect(lines.some((l) => l.kind === "work")).toBe(true);
    expect(lines.some((l) => l.kind === "buildUp")).toBe(true);
  });

  it("starts a later chapter with a plan's unfinished steps of earlier ones", () => {
    const later = chapterTimeline(guides, "3", {}, filters);
    const carried = later.filter((l) => l.carriedFrom !== undefined);
    expect(carried.length).toBeGreaterThan(0);
    expect(later.slice(0, carried.length)).toEqual(carried);
    expect(carried.every((l) => l.guide === plan && l.carriedFrom! < 3)).toBe(true);
  });

  it("leaves finished steps out under Hide completed, and shows one guide's lines on its own", () => {
    const first = lines.find((l) => l.guide === plan)!;
    const checks = Object.fromEntries(
      stepTickIds(plan, first.step).map((id) => [id, true as const]),
    );
    const hidden = chapterTimeline(guides, "2", checks, { ...filters, hideDone: true });
    expect(hidden.some((l) => l.key === first.key)).toBe(false);
    const only = chapterTimeline(guides, "2", {}, filters, plan.id);
    expect(only.every((l) => l.guide === plan)).toBe(true);
  });
});

describe("floors with only medals left", () => {
  it("are left out with that setting alone, finished things still shown", () => {
    const floor = chapterTimeline(guides, "2", {}, filters).find((l) => l.kind === "floor")!;
    const checks = Object.fromEntries(
      floor.step.entries
        .filter((e) => e.kind !== "section")
        .flatMap((e) => entryTickIds(mainWalkthrough, floor.step.id, e))
        .map((id) => [id, true as const]),
    );
    const keys = (f: StepFilters) => chapterTimeline(guides, "2", checks, f).map((l) => l.key);
    expect(keys(filters)).toContain(floor.key);
    expect(keys({ ...filters, hideMedalOnly: true })).not.toContain(floor.key);
  });
});

describe("steps without a chapter", () => {
  it("are lines of their own, from the guides that have them", () => {
    const own = {
      ...plan,
      id: "own",
      kind: "custom" as const,
      build: undefined,
      steps: [
        { id: "a", title: "Fish everywhere", notes: "", entries: [] },
        { id: "b", title: "Chapter one thing", notes: "", chapterId: "1", entries: [] },
      ],
    };
    const lines = anytimeTimeline([mainWalkthrough, plan, own], {}, filters);
    expect(lines.map((l) => [l.guide.id, l.step.title, l.kind])).toEqual([
      ["own", "Fish everywhere", "step"],
    ]);
  });
});

describe("a guide's notes before, on and after a floor", () => {
  const floor = sectionsOf("2").find((s) => s.kind === "dungeon")!;
  const note = (id: string, at: Place) => ({ id, title: id, text: "", at });
  const own = guideView({
    id: "g",
    title: "Notes",
    notes: [
      note("after", { afterSectionId: floor.id }),
      note("on", { sectionId: floor.id }),
      note("before", { beforeSectionId: floor.id }),
    ],
  });
  const lines = chapterTimeline([mainWalkthrough, own], "2", {}, filters);
  const at = (pred: (l: (typeof lines)[number]) => boolean) => lines.findIndex(pred);

  it("keeps the place through the view and back", () => {
    expect(viewToGuide(own).guide.notes.map((n) => n.at)).toEqual([
      { afterSectionId: floor.id },
      { sectionId: floor.id },
      { beforeSectionId: floor.id },
    ]);
  });

  it("puts a note before the floor's card, one on it after the card, one after it last", () => {
    const card = at((l) => l.guide === mainWalkthrough && l.section?.id === floor.id);
    const of = (id: string) => at((l) => l.guide === own && l.step.id === id);
    expect(of("before")).toBeLessThan(card);
    expect(of("before")).toBeGreaterThan(card - 2);
    expect(of("on")).toBeGreaterThan(card);
    expect(of("after")).toBeGreaterThan(of("on"));
    expect(lines[of("before")].kind).toBe("step");
    expect(lines[of("on")].kind).toBe("floor");
  });
});

describe("a note's blocks", () => {
  it("keeps text and code blocks through the view and back, leaving out empty ones", () => {
    const blocks = [
      { kind: "code" as const, text: " P-\nSP-P-S" },
      { kind: "text" as const, text: "Then the houses." },
    ];
    const view = guideView({
      id: "g",
      title: "Blocks",
      notes: [{ id: "n", text: "Lay the piers out so:", blocks }],
    });
    expect(view.steps[0].blocks).toEqual(blocks);
    view.steps[0].blocks = [...blocks, { kind: "code", text: "  " }];
    expect(viewToGuide(view).guide.notes[0].blocks).toEqual(blocks);
  });
});
