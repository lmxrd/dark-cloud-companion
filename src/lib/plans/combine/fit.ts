// How a collection that fits its plans to the story (`combine: { mode: "fit" }`) places them: the
// same fit as Combine plans makes, from the plans and the settings alone (no progress, so the
// steps stay where they are as they are ticked). Loaded by the pages that show a profile's plans.
import { setFitter } from "@/lib/content/own";
import { derivedFor } from "@/lib/guide/view/use-derived";
import type { Guide } from "@/lib/guide/types";
import { combinePlans, placedPlans } from "./combined";

export function fitPlans(
  plans: Guide[],
  combine: { grinding: number; useLeftover: boolean },
): Guide[] {
  const combined = combinePlans(plans, {
    buffer: combine.grinding,
    levelAhead: combine.useLeftover,
    makeAhead: combine.useLeftover,
    coinsAhead: combine.useLeftover,
    derive: derivedFor,
  });
  const fittedOf = new Map(placedPlans(combined).map((c) => [c.source, c.guide]));
  // Each plan keeps its own id, title and ticks; only its steps are placed.
  return plans.map((p) => {
    const f = fittedOf.get(p);
    return f ? { ...p, steps: f.steps } : p;
  });
}

setFitter((plans, combine) => fitPlans(plans, combine));
