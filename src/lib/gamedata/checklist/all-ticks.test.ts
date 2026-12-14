// A user's progress is stored under tick ids taken from the game data. The ids the app has been
// released with are kept in data/released-ticks.json; one of them may only disappear when it is
// listed as renamed (stored ticks then move to the new id) or as retired on purpose. New ids are
// added to the list with `pnpm cli db ticks`.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { allTickIds } from "./all-ticks";
import { renamedTicks, TICK_RENAMES, TICK_RETIRED } from "./ticks";
import { createProfile, STATE_VERSION } from "../../state/profiles";
import { loadState } from "../../state/load";

const released: string[] = JSON.parse(
  readFileSync(new URL("../../../../data/released-ticks.json", import.meta.url), "utf8"),
);
const now = new Set(allTickIds());

describe("released tick ids", () => {
  test("are all still there, renamed or retired on purpose", () => {
    expect(released.length).toBeGreaterThan(1000);
    const lost = released.filter(
      (id) => !now.has(id) && !(id in TICK_RENAMES) && !TICK_RETIRED.includes(id),
    );
    // A missing id would silently drop every user's tick for it: rename it in TICK_RENAMES (in
    // src/lib/gamedata/checklist/ticks.ts), or list it in TICK_RETIRED if the thing is gone for good.
    expect(lost).toEqual([]);
  });

  test("every id the app can record today is listed", () => {
    // Every push to main is a release: an id that is not listed is not guarded from then on.
    const listed = new Set(released);
    const unlisted = [...now].filter((id) => !listed.has(id));
    expect(unlisted, "run `pnpm cli db ticks` and commit data/released-ticks.json").toEqual([]);
  });

  test("a rename points at an id that exists, and nothing is renamed that is still there", () => {
    for (const [from, to] of Object.entries(TICK_RENAMES)) {
      expect(now.has(to), `${from} → ${to}`).toBe(true);
      expect(now.has(from), from).toBe(false);
    }
    for (const id of TICK_RETIRED) expect(now.has(id), id).toBe(false);
  });

  test("stored ticks under a renamed id move to the new id when the state is read", () => {
    const checks = { "photo:old": true as const, "photo:kept": true as const };
    // Nothing renamed: untouched.
    expect(renamedTicks(checks)).toBe(checks);
    TICK_RENAMES["photo:old"] = "photo:new";
    try {
      expect(renamedTicks(checks)).toEqual({ "photo:new": true, "photo:kept": true });
      const p = { ...createProfile("p"), checks };
      const state = { version: STATE_VERSION, activeProfile: p.id, profiles: { [p.id]: p } };
      const read = loadState(JSON.stringify(state));
      expect(read.problem).toBeUndefined();
      expect(read.state.profiles[p.id].checks).toEqual({ "photo:new": true, "photo:kept": true });
    } finally {
      delete TICK_RENAMES["photo:old"];
    }
  });
});
