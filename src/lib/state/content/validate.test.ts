import { expect, test } from "vitest";
import plansJson from "@/data/plans.json";
import { releasedPlans } from "@/lib/guide/compat/released";
import { planView } from "@/lib/content/plan-view";
import type { Plan } from "@/lib/content/schemas";
import { validateContent, validateGuide } from "./validate";

// A started plan is a copy of one of these in a profile, and a profile export is validated when it
// is imported: a rule that refused any of them would refuse people's own backups.
test("every built-in plan passes, as it is and as first released", () => {
  const plans = plansJson.plans as unknown as Plan[];
  expect(validateContent({ plans })).toEqual([]);
  for (const p of plans) expect(validateGuide(planView(p)), p.id).toEqual([]);
  for (const g of releasedPlans) expect(validateGuide(g), g.id).toEqual([]);
});
