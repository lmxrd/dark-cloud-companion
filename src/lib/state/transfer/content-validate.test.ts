import { expect, test } from "vitest";
import plansJson from "@/data/plans.json";
import { releasedPlans } from "@/lib/guide/released";
import type { Guide } from "@/lib/guide/types";
import { validateGuide } from "./content-validate";

// A started plan is a copy of one of these in a profile, and a profile export is validated when it
// is imported: a rule that refused any of them would refuse people's own backups.
test("every built-in plan passes, as it is and as first released", () => {
  for (const g of [...(plansJson.guides as unknown as Guide[]), ...releasedPlans])
    expect(validateGuide(g), g.id).toEqual([]);
});
