import { describe, expect, test } from "vitest";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { freshState } from "@/lib/weapons/mechanics";
import {
  AppState,
  createProfile,
  importProfiles,
  importProfilesAsCopies,
  isUntouched,
  Profile,
} from "./profiles";
import { loadState, parseState } from "./load";
import { stateToBuildStart } from "@/lib/planner/to-guide/from-stages";

describe("planner inputs", () => {
  test("are optional, validated and round-trip through state", async () => {
    const p = createProfile("p");
    expect(p.planner).toBeUndefined();
    const { stateToBuildStart } = await import("@/lib/planner/to-guide/from-stages");
    const { acquire: _a, ...start } = stateToBuildStart(freshState(getWeapon("battle-wrench")), 1);
    const withInputs = {
      ...p,
      planner: {
        targetId: "grade-zero",
        objective: "abs" as const,
        maxChapter: 7,
        budget: "15000",
        abilities: ["poison" as const],
        itemSets: ["everyday" as const, "gems" as const],
        solveTime: "quick" as const,
        story: false,
        abilitySource: "spheres" as const,
        customStart: false,
        endStats: { at: 0, du: 0, fl: 0, ch: 0, li: 0, cy: 0, sm: 0, ex: 0, be: 0, sc: 0 },
        endLevel: 0,
        start,
      },
    };
    const state = { version: 4, activeProfile: p.id, profiles: { [p.id]: withInputs } };
    const planner = parseState(JSON.stringify(state)).profiles[p.id].planner;
    expect(planner?.targetId).toBe("grade-zero");
    expect(planner?.customStart).toBe(false);
    expect(planner?.itemSets).toEqual(["everyday", "gems"]);
    // Inputs and views saved before the item sets (an item pool, the found-only switch) still read.
    const { itemSets: _s, ...older } = withInputs.planner;
    const old = {
      ...state,
      profiles: {
        [p.id]: {
          ...withInputs,
          view: { ...withInputs.view, buyableOnly: false },
          planner: { ...older, itemPool: "crystals" },
        },
      },
    };
    const read = parseState(JSON.stringify(old)).profiles[p.id];
    expect(read.planner?.targetId).toBe("grade-zero");
    expect(read.planner?.itemSets).toBeUndefined();
    expect(read.view).not.toHaveProperty("buyableOnly");
    // Invalid inputs make the whole state fall back rather than corrupt the planner.
    const bad = {
      ...state,
      profiles: { [p.id]: { ...withInputs, planner: { ...withInputs.planner, maxChapter: 99 } } },
    };
    expect(parseState(JSON.stringify(bad)).profiles[p.id]?.planner).toBeUndefined();
  });
});

describe("durability saved beside the stats", () => {
  test("planner inputs and guides saved before it was one of the stats read with it in them", () => {
    const p = createProfile("p");
    const nine = { at: 50, fl: 1, ch: 2, li: 3, cy: 4, sm: 5, ex: 6, be: 7, sc: 8 };
    const oldStart = {
      weaponId: "battle-wrench",
      level: 3,
      abs: 0,
      stats: nine,
      du: 12,
      sp: 4,
      abilities: [],
      spBonus: 1,
    };
    const old = {
      ...p,
      planner: {
        targetId: "grade-zero",
        maxChapter: 7,
        abilities: [],
        customStart: true,
        endStats: nine,
        endDu: 99,
        start: oldStart,
      },
    };
    const state = { version: 4, activeProfile: p.id, profiles: { [p.id]: old } };
    const read = parseState(JSON.stringify(state)).profiles[p.id];
    expect(read.planner?.endStats).toEqual({ ...nine, du: 99 });
    expect(read.planner).not.toHaveProperty("endDu");
    expect(read.planner?.start.stats).toEqual({ ...nine, du: 12 });
    expect(read.planner?.start).not.toHaveProperty("du");
    // No durability saved for the target: none.
    const { endDu: _d, ...noDu } = old.planner;
    const none = { ...state, profiles: { [p.id]: { ...old, planner: noDu } } };
    expect(parseState(JSON.stringify(none)).profiles[p.id].planner?.endStats.du).toBe(0);
  });
});

describe("view settings", () => {
  test('a profile saved before "Hide floors with only medals" reads it as off', () => {
    const p = createProfile("p");
    const { hideMedalOnly: _drop, ...oldView } = p.view;
    const state = {
      version: 4,
      activeProfile: p.id,
      profiles: { [p.id]: { ...p, view: oldView } },
    };
    expect(parseState(JSON.stringify(state)).profiles[p.id]?.view.hideMedalOnly).toBe(false);
  });
});

describe("Steve's build", () => {
  test("is optional, round-trips through state and is dropped when it doesn't parse", () => {
    const p = createProfile("p");
    expect(p.ridepod).toBeUndefined();
    const ridepod = {
      arm: "samurai-arm-iv",
      body: "drum-can-body",
      legs: "jet-hover",
      pack: "energy-pack",
      kits: 4,
      core: "core-ii",
    };
    const state = { version: 4, activeProfile: p.id, profiles: { [p.id]: { ...p, ridepod } } };
    expect(parseState(JSON.stringify(state)).profiles[p.id]?.ridepod).toEqual(ridepod);
    const bad = {
      ...state,
      profiles: { [p.id]: { ...p, ridepod: { ...ridepod, kits: -1 } } },
    };
    const read = parseState(JSON.stringify(bad)).profiles[p.id];
    expect(read?.name).toBe("p");
    expect(read?.ridepod).toBeUndefined();
  });
});

describe("monster badges", () => {
  test("are optional, round-trip, and a class that doesn't parse is dropped alone", () => {
    const p = createProfile("p");
    expect(p.monsters).toBeUndefined();
    const monsters = {
      aquatic: { level: 40, forms: ["geron"] },
      beast: { level: 0, forms: [] },
    };
    const state = { version: 4, activeProfile: p.id, profiles: { [p.id]: { ...p, monsters } } };
    expect(parseState(JSON.stringify(state)).profiles[p.id]?.monsters).toEqual({
      aquatic: { level: 40, forms: ["geron"] },
    });
  });
});

describe("fishing", () => {
  const good = {
    id: "c1",
    at: 1,
    fishId: "nonky",
    centimeters: 42,
    fp: 57,
    rod: "bait",
    tackleId: "battan",
    stats: { flight: 12, strength: 6, resilience: 10, grip: 1, luck: 6 },
  };
  test("is optional, round-trips, and a catch that doesn't parse is dropped alone", () => {
    const p = createProfile("p");
    expect(p.fishing).toBeUndefined();
    const fishing = {
      rods: { bait: { luck: 12 }, lure: { luck: 120 } },
      catches: [good, { ...good, id: "c2", centimeters: -3 }],
    };
    const state = { version: 4, activeProfile: p.id, profiles: { [p.id]: { ...p, fishing } } };
    const read = parseState(JSON.stringify(state)).profiles[p.id]?.fishing;
    expect(read?.catches).toEqual([good]);
    // A rod past the game's cap makes the rods unreadable, not the log.
    expect(read?.rods).toEqual({});
  });
});

describe("loadState", () => {
  const valid = () => {
    const p = createProfile("Alpha");
    return { version: 4, activeProfile: p.id, profiles: { [p.id]: p } };
  };

  test("nothing stored is a fresh state without a problem", () => {
    expect(loadState(null).problem).toBeUndefined();
  });

  test("valid state loads as is", () => {
    const s = valid();
    expect(loadState(JSON.stringify(s))).toEqual({ state: s });
  });

  test("corrupt JSON and unknown shapes are reported, not silently replaced", () => {
    expect(loadState("{ nope").problem).toBe("corrupt");
    expect(loadState(JSON.stringify({ version: 2, profiles: "x" })).problem).toBe("corrupt");
  });

  test("data from a newer version is reported so it is never overwritten", () => {
    const r = loadState(JSON.stringify({ ...valid(), version: 99 }));
    expect(r.problem).toBe("newer");
  });

  test("a missing active profile is repaired instead of discarding everything", () => {
    const s = valid();
    const r = loadState(JSON.stringify({ ...s, activeProfile: "gone" }));
    expect(r.problem).toBeUndefined();
    expect(r.state.activeProfile).toBe(Object.keys(s.profiles)[0]);
    expect(r.state.profiles).toEqual(s.profiles);
  });

  test("one unreadable profile costs only itself; the rest load and the problem is reported", () => {
    const s = valid();
    const ok = Object.values(s.profiles)[0];
    const bad = { ...createProfile("Broken"), checks: "nope" };
    const r = loadState(
      JSON.stringify({ ...s, activeProfile: bad.id, profiles: { ...s.profiles, [bad.id]: bad } }),
    );
    expect(r.problem).toBe("partial");
    expect(Object.keys(r.state.profiles)).toEqual([ok.id]);
    expect(r.state.activeProfile).toBe(ok.id);
  });

  test("a weapon build is read whole: its side weapons' stages are checked too", () => {
    const s = valid();
    const p = Object.values(s.profiles)[0];
    const stage = { weaponId: "battle-wrench", levelTo: 3, synths: [] };
    const start = stateToBuildStart(freshState(getWeapon("battle-wrench")), 1);
    const withSphere = (inner: object) => ({
      ...p,
      plans: [
        {
          id: "mine",
          title: "Mine",
          target: "battle-wrench",
          start,
          steps: [
            {
              id: "s1",
              chapterId: "1",
              work: {
                kind: "build",
                stage: {
                  ...stage,
                  synths: [
                    { kind: "item", name: "Gunpowder", count: 2 },
                    { kind: "sphere", recipe: { acquire: { kind: "have" }, stages: [inner] } },
                  ],
                },
              },
            },
          ],
        },
      ],
    });
    // A whole one round-trips as it is.
    const good = { ...s, profiles: { [p.id]: withSphere(stage) } };
    expect(loadState(JSON.stringify(good))).toEqual({ state: good });
    // One whose side weapon has a stage without its synths costs its profile, not the others.
    const other = createProfile("Other");
    const r = loadState(
      JSON.stringify({
        ...s,
        profiles: {
          [p.id]: withSphere({ weaponId: "battle-wrench", levelTo: 3 }),
          [other.id]: other,
        },
      }),
    );
    expect(r.problem).toBe("partial");
    expect(Object.keys(r.state.profiles)).toEqual([other.id]);
  });

  test("remembered planner inputs that don't parse are dropped, the profile is kept", () => {
    const s = valid();
    const p = Object.values(s.profiles)[0];
    const r = loadState(
      JSON.stringify({ ...s, profiles: { [p.id]: { ...p, planner: { endStats: { fl: -5 } } } } }),
    );
    expect(r.problem).toBeUndefined();
    expect(r.state.profiles[p.id].planner).toBeUndefined();
  });

  test("data from before version 3 is unreadable (kept as a backup by the store)", () => {
    const s = valid();
    expect(loadState(JSON.stringify({ ...s, version: 2 })).problem).toBe("corrupt");
  });

  test("data of version 3 is migrated, and the old state handed back to keep", () => {
    const { guides: _g, plans: _p, collections: _c, followed: _f, ...rest } = createProfile("Old");
    const old = {
      version: 3,
      activeProfile: rest.id,
      profiles: { [rest.id]: { ...rest, activeGuides: ["main"], guides: [] } },
    };
    const r = loadState(JSON.stringify(old));
    expect(r.problem).toBeUndefined();
    expect(r.from3).toBeDefined();
    expect(r.state.version).toBe(4);
    expect(r.state.profiles[rest.id].followed).toEqual([{ kind: "story", on: true }]);
  });
});

describe("profile import", () => {
  const state = () => {
    const p = createProfile("Alpha");
    return { version: 4 as const, activeProfile: p.id, profiles: { [p.id]: p } };
  };

  test("replace overwrites the profile with the same id", () => {
    const s = state();
    const mine = s.profiles[s.activeProfile];
    const fromFile = { ...mine, name: "Older backup", checks: {} };
    const next = importProfiles(s, {
      app: "dark-chronicle-companion",
      version: 4,
      profiles: [fromFile],
    });
    expect(Object.keys(next.profiles)).toHaveLength(1);
    expect(next.profiles[mine.id].name).toBe("Older backup");
  });

  test("copies keep the existing profile and add the file's under a new id", () => {
    const s = state();
    const mine = { ...s.profiles[s.activeProfile], checks: { a: true as const } };
    s.profiles[mine.id] = mine;
    const fromFile = { ...mine, checks: {} };
    const next = importProfilesAsCopies(
      s,
      { app: "dark-chronicle-companion", version: 4, profiles: [fromFile] },
      () => "new-id",
      (n) => `${n} (imported)`,
    );
    expect(next.profiles[mine.id].checks).toEqual({ a: true });
    expect(next.profiles["new-id"]).toMatchObject({ name: "Alpha (imported)", checks: {} });
    expect(next.activeProfile).toBe("new-id");
  });
});

describe("shopping list state", () => {
  test("new profiles start empty; goals round-trip", () => {
    expect(createProfile("New").shopping.goals).toEqual([]);
    const p = createProfile("Shopper");
    p.shopping = {
      goals: [
        { id: "a", kind: "georama", name: "River", qty: 15 },
        { id: "b", kind: "build", planId: "x", stepIds: ["s1"] },
      ],
      have: { "Water Element": 3 },
      invent: ["Bomb"],
      group: "az",
    };
    const state = { version: 4 as const, activeProfile: p.id, profiles: { [p.id]: p } };
    expect(AppState.parse(JSON.parse(JSON.stringify(state)))).toEqual(state);
    // A broken goal makes the state fall back instead of reaching the UI.
    const bad = JSON.stringify({
      ...state,
      profiles: {
        [p.id]: {
          ...p,
          shopping: { ...p.shopping, goals: [{ id: "c", kind: "item", name: "X", qty: 0 }] },
        },
      },
    });
    expect(parseState(bad).profiles[p.id]).toBeUndefined();
  });
});

describe("an untouched profile", () => {
  test("is one nothing was done with, whatever its name and however it was stored", () => {
    const fresh = createProfile("Playthrough 1");
    expect(isUntouched(fresh)).toBe(true);
    expect(isUntouched({ ...fresh, name: "Mine", createdAt: 1 })).toBe(true);
    // As read back from storage: the same values, the keys in another order.
    const stored = Profile.parse(JSON.parse(JSON.stringify(fresh)));
    expect(isUntouched(stored)).toBe(true);
  });

  test("is not one with a tick, a guide or a changed setting", () => {
    const fresh = createProfile("Playthrough 1");
    expect(isUntouched({ ...fresh, checks: { "scoop:x": true } })).toBe(false);
    expect(isUntouched({ ...fresh, followed: [{ kind: "story", on: false }] })).toBe(false);
    expect(isUntouched({ ...fresh, view: { ...fresh.view, hideDone: true } })).toBe(false);
  });
});
