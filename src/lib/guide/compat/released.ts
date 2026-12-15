// The built-in plans as the app first shipped them, when a plan was followed in place: ticks, the
// dashboard switch and shopping goals pointed at the built-in plan's id. Plans are now copied into
// the profile when started (see `startedCopy`), so profiles saved by that release get a copy of
// each plan they were using, made from this set, because that is the content their ticks belong to
// (`adoptPlans`). The set never grows: later versions of a plan need no entry here.
// Temporary: to be removed once those profiles have had time to load the app, from June 2027
// (https://github.com/lmxrd/dark-cloud-companion/issues/35).
import releasedJson from "../../../../data/generated/released-plans.json";
import * as z from "zod/mini";
import { GuideV3 as Guide } from "../../state/migrate/v3";

const released = z
  .object({ guides: z.array(Guide), versions: z.record(z.string(), z.string()) })
  .parse(releasedJson);
const byId = new Map(released.guides.map((g) => [g.id, g]));

/** The released content of a built-in plan and its version, if it was part of that release. */
export function releasedPlan(id: string): { guide: Guide; version: string } | undefined {
  const g = byId.get(id);
  return g ? { guide: g, version: released.versions[id] } : undefined;
}
export const releasedPlans: Guide[] = released.guides;
