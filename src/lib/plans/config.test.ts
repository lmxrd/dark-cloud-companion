import { describe, expect, test } from "vitest";
import { finalWeaponIds } from "@/lib/planner/inputs/graph";
import { plansConfig } from "./builtin-config";
import { expandPlans, parsePlansConfig } from "./config";

const specs = expandPlans(parsePlansConfig(plansConfig));
const spec = (id: string) => specs.find((s) => s.id === id)!;

describe("the built-in plans' configuration", () => {
  test("a Balanced and a Gilda max plan for every final weapon", () => {
    for (const id of finalWeaponIds)
      for (const variant of ["balanced", "gilda-max"])
        expect(spec(`${id}/${variant}`), `${id}/${variant}`).toBeDefined();
    expect(specs).toHaveLength(2 * finalWeaponIds.length);
  });

  test("a Balanced plan's route ends on its target; Gilda max's have none", () => {
    for (const id of finalWeaponIds) {
      const route = spec(`${id}/balanced`).route;
      expect(route?.at(-1), id).toBe(id);
      expect(spec(`${id}/gilda-max`).route, id).toBeUndefined();
    }
  });
});
