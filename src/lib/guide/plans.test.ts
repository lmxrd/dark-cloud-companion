// Checks the committed plan files (the planner's in data/generated/plans/, the hand-written ones in
// data/manual/plans/, assembled into src/data/plans.json) for their form only: each passes the
// schema, guide ids are <target>-<6 hex digits>, and every configured plan has exactly one file.
// Whether a plan builds what it says is checked when it is made (the CLI planner writes only a plan
// the simulator agrees with); a hand-written plan the simulator disagrees with is still shown, with
// a warning.
import plansJson from "@/data/plans.json";
import { z } from "zod";
import { describe, expect, test } from "vitest";
import { plansConfig } from "../../../scripts/planner/plans.config";
import { expandPlans, parsePlansConfig } from "../../../scripts/planner/plans-config";
import { planKey, readAllPlanFiles } from "../../../scripts/planner/plan-files";
import { guide } from "./types";

const planFile = z
  .object({
    name: z.string().min(1),
    variant: z
      .string()
      .regex(/^[a-z0-9-]+$/)
      .optional(),
    guide,
    solution: z.unknown().optional(),
  })
  .strict();
const assembled = z.object({ guides: z.array(guide) }).parse(plansJson);
const specs = expandPlans(parsePlansConfig(plansConfig));
// Every plan file in both folders, found by reading them: a file added there is tested too.
const files = readAllPlanFiles();

describe("predefined plans (src/data/plans.json)", () => {
  test("there are plan files, each id once, all assembled", () => {
    expect(files.length).toBeGreaterThan(0);
    const ids = files.map((f) => f.guide.id);
    expect(new Set(ids).size, "unique ids").toBe(ids.length);
    expect(assembled.guides.map((g) => g.id).sort()).toEqual([...ids].sort());
  });

  test("every configured plan has exactly one file", () => {
    for (const s of specs)
      expect(
        files.filter((f) => planKey(f) === s.id),
        s.id,
      ).toHaveLength(1);
  });
});

describe.each(files.map((f) => [f.guide?.id ?? f.name, f] as const))("plan file %s", (_, f) => {
  test("passes the schema, with a hash id, as a built-in guide", () => {
    expect(planFile.safeParse(f).error).toBeUndefined();
    expect(f.guide.id).toMatch(/-[0-9a-f]{6}$/);
    expect(f.guide.kind).toBe("builtin");
  });
});
