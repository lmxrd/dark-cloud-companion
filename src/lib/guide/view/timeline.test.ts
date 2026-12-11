import { describe, expect, it } from "vitest";
import { sectionsOf } from "@/lib/gamedata/checklist/data";
import { planVariant, weaponGuides } from "../../plans/builtin";
import { mainWalkthrough } from "../main";
import { entryTickIds } from "../refs";
import { stepTickIds } from "./progress";
import type { StepFilters } from "./shown";
import { anytimeTimeline, chapterTimeline } from "./timeline";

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
        .flatMap((e) => entryTickIds(mainWalkthrough.id, floor.step.id, e))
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
