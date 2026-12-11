import { describe, expect, it } from "vitest";
import { cores, maxShieldKits, ridepodBuild, shieldKitsXp, startingParts, SLOTS } from "./ridepod";

describe("ridepodBuild", () => {
  it("knows Steve's starting parts, which fit the first core", () => {
    expect(SLOTS.every((s) => startingParts[s])).toBe(true);
    const build = ridepodBuild(Object.values(startingParts));
    expect(build.capacity).toBe(50);
    expect(build.core?.id).toBe("core");
    expect(build.coresXp).toBe(0);
  });

  it("picks the smallest core with room and adds up the cores bought on the way", () => {
    // 110 + 10 + 10 + 15 = 145: Core III (160), after Improved Core and Core II.
    const build = ridepodBuild(["cannonball-arm-iv", "drum-can-body", "iron-leg", "energy-pack"]);
    expect(build.capacity).toBe(145);
    expect(build.core?.id).toBe("core-iii");
    expect(build.coresXp).toBe(900 + 1400 + 2000);
    expect(
      ridepodBuild(["cannonball-arm-iv", "drum-can-body", "iron-leg", "energy-pack"], {
        have: "improved-core",
      }).coresXp,
    ).toBe(1400 + 2000);
  });

  it("counts Shield Kits against the core's armor capacity and the body's armor on top", () => {
    const build = ridepodBuild(["drum-can-body"], { kits: 4 });
    expect(build.kitArmor).toBe(16);
    expect(build.armor).toBe(16 + 6);
    expect(build.core?.id).toBe("improved-core");
    expect(build.kitsXp).toBe(600 + 660 + 726 + 798);
    expect(shieldKitsXp(1, 3)).toBe(798);
  });

  it("has no core when nothing carries the build", () => {
    expect(ridepodBuild(["nova-cannon-iv"], { kits: maxShieldKits }).core?.id).toBe(
      cores.at(-1)!.id,
    );
    expect(ridepodBuild(["nova-cannon-iv", "laser-arm-iv"]).core).toBeUndefined();
  });

  it("adds up the XP for parts Cedric sells", () => {
    expect(ridepodBuild(["barrel-cannon", "roller-foot"]).partsXp).toBe(400 + 700);
  });
});

describe("ridepodMaterialCosts", () => {
  it("adds up the gilda for an invention's materials at the cheapest shop", async () => {
    const { ridepodMaterialCosts } = await import("./ridepod-materials");
    // Drum Can Body: 4 Glass Material (20), 5 Rolling Log (20), 40 Scrap of Metal (10).
    expect(ridepodMaterialCosts()["drum-can-body"]).toEqual({ gilda: 580, notSold: [] });
  });
});
