// Profiles saved before plans were copied when started (the first release) followed built-in plans
// in place. `adoptPlans` gives such a profile its own copy of each built-in plan it was using and
// points its ticks, dashboard switch and shopping goals at the copy.
// Only version 3 data has such profiles: this runs before it is migrated (`state/migrate/to-v4.ts`).
import type { GuideV3 as Guide, ProfileV3 as Profile } from "../../state/migrate/v3";
import { freeTitle, newGuideId } from "../edit/ops";
import { MAIN_GUIDE_ID } from "../types";

const TICK = /^g:([^:]+):/;

/**
 * The guides a profile uses that are not its own (and not the walkthrough): switched on, with step
 * ticks, or with a shopping goal. A cheap check that needs none of the built-in plans.
 */
export function foreignGuideIds(p: Profile): Set<string> {
  const own = new Set(p.guides.map((g) => g.id));
  const ids = new Set<string>();
  const add = (id: string) => {
    if (id !== MAIN_GUIDE_ID && !own.has(id)) ids.add(id);
  };
  p.activeGuides.forEach(add);
  for (const k of Object.keys(p.checks)) {
    const m = TICK.exec(k);
    if (m) add(m[1]);
  }
  for (const g of p.shopping.goals) if (g.kind === "build") add(g.guideId);
  return ids;
}

/** A built-in plan's content to copy and its version (the released one where there is one). */
type PlanSource = (id: string) => { guide: Guide; version: string } | undefined;

/**
 * Copies every built-in plan the profile was using in place into its own guides, moving the ticks,
 * the dashboard switch and the shopping goals to the copy. Ids `source` doesn't know are left as
 * they are. Returns the same profile when there is nothing to copy.
 */
export function adoptPlans(
  p: Profile,
  source: PlanSource,
  newId: () => string = newGuideId,
): Profile {
  const copies = new Map<string, Guide>();
  for (const id of foreignGuideIds(p)) {
    const plan = source(id);
    if (plan)
      copies.set(id, {
        ...structuredClone(plan.guide),
        id: newId(),
        title: freeTitle(
          plan.guide.title,
          [...p.guides, ...copies.values()].map((g) => g.title),
        ),
        kind: "custom",
        from: { id, version: plan.version },
      });
  }
  if (!copies.size) return p;
  const moved = (id: string) => copies.get(id)?.id ?? id;
  return {
    ...p,
    guides: [...p.guides, ...copies.values()],
    activeGuides: [...new Set(p.activeGuides.map(moved))],
    checks: Object.fromEntries(
      Object.keys(p.checks).map((k) => {
        const m = TICK.exec(k);
        return [m && copies.has(m[1]) ? `g:${moved(m[1])}:${k.slice(m[0].length)}` : k, true];
      }),
    ) as Profile["checks"],
    shopping: {
      ...p.shopping,
      goals: p.shopping.goals.map((g) =>
        g.kind === "build" && copies.has(g.guideId) ? { ...g, guideId: moved(g.guideId) } : g,
      ),
    },
  };
}
