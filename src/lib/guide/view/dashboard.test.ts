import { describe, expect, it } from "vitest";
import { checklist } from "@/lib/gamedata/checklist/data";
import { planVariant, weaponGuides } from "../../plans/builtin";
import {
  carriedSteps,
  chapterCategoryProgress,
  chapterProgressOfGuides,
  firstIncompleteChapter,
  lostByChapter,
  lostMissables,
  openMissable,
} from "./dashboard";
import { mainWalkthrough } from "../main";
import { stepTickIds } from "./progress";

describe("chapterCategoryProgress", () => {
  const guides = [mainWalkthrough];

  it("splits a chapter's collectables and medals by category", () => {
    const cats = chapterCategoryProgress(guides, "1", {});
    expect(cats.length).toBeGreaterThan(1);
    expect(cats.every((c) => c.done === 0 && c.total > 0)).toBe(true);
    expect(cats.map((c) => c.category)).toContain("scoop");
    expect(cats.map((c) => c.category)).toContain("medal");
    // Every tick of the main walkthrough is a collectable or a medal.
    const total = cats.reduce((n, c) => n + c.total, 0);
    expect(total).toBe(chapterProgressOfGuides(guides, "1", {}).total);
  });

  it("counts ticked items in their category", () => {
    const scoop = checklist.find((i) => i.chapterId === "1" && i.category === "scoop")!;
    const cats = chapterCategoryProgress(guides, "1", { [scoop.id]: true });
    expect(cats.find((c) => c.category === "scoop")!.done).toBe(1);
  });

  it("is empty without switched-on guides", () => {
    expect(chapterCategoryProgress([], "1", {})).toEqual([]);
  });
});

describe("the missables still open", () => {
  const guides = [mainWalkthrough];

  it("leave out on request those lost only by finishing the story", () => {
    const all = openMissable(guides, {}, 6);
    const soon = openMissable(guides, {}, 6, { hideLate: true });
    expect(all.some((i) => i.lostAtEnd)).toBe(true);
    expect(soon.length).toBeGreaterThan(0);
    expect(soon.every((i) => !i.lostAtEnd)).toBe(true);
    expect(soon.length).toBe(all.filter((i) => !i.lostAtEnd).length);
  });

  it("show those lost at the end in the story's last chapter, where they are due", () => {
    const due = openMissable(guides, {}, 7, { hideLate: true });
    expect(due.filter((i) => i.lostAtEnd).length).toBeGreaterThan(50);
  });

  it("leave out those lost in an earlier chapter", () => {
    const linda = checklist.find((i) => i.name === "Brave Little Linda")!;
    expect(linda.chapterId).toBe("1");
    expect(linda.untilChapter).toBeUndefined();
    expect(openMissable(guides, {}, 1)).toContain(linda);
    expect(openMissable(guides, {}, 3)).not.toContain(linda);
    expect(openMissable(guides, {}, 3, { lost: true })).toContain(linda);
    // One open until a later chapter is still listed there.
    expect(openMissable(guides, {}, 7).some((i) => i.chapterId < "7" && i.untilChapter === 7)).toBe(
      true,
    );
  });
});

describe("the missables lost", () => {
  const guides = [mainWalkthrough];

  it("are those whose last chapter is behind the player's", () => {
    const linda = checklist.find((i) => i.name === "Brave Little Linda")!;
    expect(lostMissables(guides, {}, 1)).not.toContain(linda);
    expect(lostMissables(guides, {}, 2)).toContain(linda);
    expect(lostMissables(guides, { [linda.id]: true }, 2)).not.toContain(linda);
    // Lost only at the end: not before the post-game.
    expect(lostMissables(guides, {}, 7).some((i) => i.lostAtEnd)).toBe(false);
    expect(lostMissables(guides, {}, 8).some((i) => i.lostAtEnd)).toBe(true);
  });

  it("are counted by chapter, all or of one category", () => {
    const lost = lostMissables(guides, {}, 4);
    const all = lostByChapter(lost);
    expect([...all.values()].reduce((a, b) => a + b, 0)).toBe(lost.length);
    const scoops = lostByChapter(lost, "scoop");
    expect(scoops.get("1")).toBe(
      lost.filter((i) => i.chapterId === "1" && i.category === "scoop").length,
    );
  });
});

describe("the chapter the dashboard follows", () => {
  const plan = weaponGuides.find(
    (g) => g.id.startsWith("island-king-") && planVariant(g.id) === "balanced",
  )!;
  /** Every tick of the walkthrough up to and including a chapter. */
  const walkedTo = (chapter: number) =>
    Object.fromEntries(
      mainWalkthrough.steps
        .filter((s) => Number(s.chapterId) <= chapter)
        .flatMap((s) => stepTickIds(mainWalkthrough, s))
        .map((id) => [id, true as const]),
    );

  it("is the first chapter with something left in the walkthrough", () => {
    expect(firstIncompleteChapter([mainWalkthrough], {})).toBe("1");
    expect(firstIncompleteChapter([mainWalkthrough], walkedTo(4))).toBe("5");
  });

  it("is not held back by a weapon plan started later", () => {
    // The plan's first steps are recommended for chapter 2 and none is done.
    expect(firstIncompleteChapter([mainWalkthrough, plan], walkedTo(4))).toBe("5");
    // They show in the chapter the player is in instead.
    const carried = carriedSteps(plan, "5", () => false);
    expect(carried.length).toBeGreaterThan(0);
    expect(carried.every((p) => p.from < 5)).toBe(true);
  });

  it("follows the plan's own chapters when nothing else is on", () => {
    expect(firstIncompleteChapter([plan], {})).toBe("2");
    expect(firstIncompleteChapter([], {})).toBe("1");
  });
});
