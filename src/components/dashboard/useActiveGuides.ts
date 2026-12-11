import { useChecks, useProfile } from "@/lib/state/use-app-store";
import { useMemo } from "react";
import { findGuide, isCataloguePlan } from "@/lib/plans/builtin";
import { activeOrder } from "@/lib/guide/view/order";
import type { Guide } from "@/lib/guide/types";

/**
 * The profile's switched-on guides in the order of My guides (missing ids are ignored), plus the
 * profile and ticks. A built-in plan is never followed itself, only
 * the copy made by starting it.
 */
export function useActiveGuides() {
  const profile = useProfile();
  const checks = useChecks();
  const guides = useMemo(
    () =>
      activeOrder(profile, profile.activeGuides)
        .map((id) => findGuide(id, profile.guides))
        .filter((g): g is Guide => !!g && !isCataloguePlan(g)),
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [profile.activeGuides, profile.guides, profile.walkthroughAfter],
  );
  return {
    profile,
    checks,
    guides,
  };
}
