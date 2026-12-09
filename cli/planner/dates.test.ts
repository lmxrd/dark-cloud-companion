import { describe, expect, it } from "vitest";
import { storyTotals } from "@/lib/planner/story";
import {
  everydayItemDates,
  firstSphere,
  killChapter,
  sphereDates,
  wayTo,
  weaponDates,
} from "./dates.ts";

describe("earliest dates", () => {
  it("has a weapon by building up once the build-up's kills are met", () => {
    expect(wayTo("true-battle-wrench")).toEqual(["battle-wrench", "true-battle-wrench"]);
    const cross = weaponDates().get("cross-heinder")!;
    expect(cross.chapter).toBeGreaterThanOrEqual(killChapter("cross-heinder"));
    expect(killChapter("cross-heinder")).toBe(6);
  });

  it("knows when each everyday item is first sold", () => {
    const items = everydayItemDates();
    expect(items).toHaveLength(9);
    expect(items.find((i) => i.name === "Power Crystal")).toMatchObject({
      chapter: 3,
      gains: { at: 2 },
    });
  });

  it("dates each sphere by when the story pays for it, never before it can be made", async () => {
    const spheres = await sphereDates(1);
    expect(spheres.some((x) => x.weaponId === "battle-wrench")).toBe(false);
    for (const x of spheres)
      if (x.affordable !== undefined) {
        expect(x.affordable).toBeGreaterThanOrEqual(x.made);
        expect(x.abs).toBeLessThanOrEqual(storyTotals.abs[x.affordable]);
        expect(x.gilda).toBeLessThanOrEqual(storyTotals.gilda[x.affordable]);
      }
    expect(firstSphere(spheres, (x) => x.weaponId === "true-battle-wrench")).toMatchObject({
      chain: ["battle-wrench", "true-battle-wrench"],
      level: 5,
      affordable: 2,
    });
    expect(firstSphere(spheres, (x) => x.abilities.includes("poison"))).toMatchObject({
      weaponId: "bone-rapier",
      affordable: 2,
    });
  });
});
