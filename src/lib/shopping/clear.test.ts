// Clearing the shopping list (the Clear list button).
import { describe, expect, test } from "vitest";
import { createProfile, STATE_VERSION, type Profile } from "../state/profiles";
import { $profile, $state, clearShopping } from "../state/store";

const use = (...profiles: Profile[]) =>
  $state.set({
    version: STATE_VERSION,
    activeProfile: profiles[0].id,
    profiles: Object.fromEntries(profiles.map((p) => [p.id, p])),
  });

describe("clearing the shopping list", () => {
  const base = createProfile("Playthrough 1");
  const full: Profile = {
    ...base,
    checks: { "chest:1": true },
    shopping: {
      goals: [
        { id: "g1", kind: "invention", name: "Aquarium", qty: 2 },
        { id: "g2", kind: "item", name: "Flour", qty: 5 },
      ],
      have: { "Water Element": 15, "Rolling Log": 1 },
      invent: ["Aquarium"],
      group: "az",
    },
  };

  test("leaves nothing to make, no item counted as carried and nothing invented instead", () => {
    use(full);
    clearShopping();
    const p = $profile.get();
    expect(p.shopping).toEqual({ goals: [], have: {}, invent: [], group: "az" });
    // Only the list: ticks and everything else stay.
    expect({ ...p, shopping: full.shopping }).toEqual(full);
  });

  test("can be undone, for the profile it was cleared in", () => {
    const other = { ...createProfile("Playthrough 2"), shopping: full.shopping };
    use(full, other);
    const undo = clearShopping();
    expect($profile.get().shopping.goals).toEqual([]);
    undo();
    expect($profile.get().shopping).toEqual(full.shopping);
    // After a switch of profile the undo does nothing to the profile now in use.
    const again = clearShopping();
    $state.set({ ...$state.get(), activeProfile: other.id });
    again();
    expect($profile.get().shopping).toEqual(full.shopping);
    expect($state.get().profiles[full.id].shopping.goals).toEqual([]);
  });
});
