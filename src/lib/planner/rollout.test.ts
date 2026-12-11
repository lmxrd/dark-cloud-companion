import { describe, expect, test } from "vitest";
import { planWeapon } from "./plan-weapon";
import { SETUPS } from "./rollout";

describe("rollouts", () => {
  test("try every setup of the step solve once", () => {
    const keys = new Set(SETUPS.map((s) => JSON.stringify(s)));
    expect(keys.size).toBe(16);
  });

  test("never make a plan worse than the variant's one setup, and keep it valid", async () => {
    const one = await planWeapon({ target: "flamingo" });
    const rolled = await planWeapon({ target: "flamingo", rollout: true });
    expect(rolled.errors).toEqual([]);
    expect(rolled.grind.abs).toBeLessThanOrEqual(one.grind.abs);
    const abs = (r: typeof one) => r.spent.reduce((n, x) => n + x.abs, 0);
    expect(abs(rolled)).toBeLessThanOrEqual(abs(one));
  }, 300_000);
});
