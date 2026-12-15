import { useChecks, useProfile } from "@/lib/state/use-app-store";
import { useActiveIds, useOwnViews } from "@/lib/state/use-own";
import { useMemo } from "react";
import { findGuide, isCataloguePlan } from "@/lib/plans/builtin";
import type { Guide } from "@/lib/guide/types";

/**
 * The profile's switched-on guides and plans (the story among them) in the order followed, plus
 * the profile and ticks. A built-in plan is never followed itself, only the copy made by starting it.
 */
export function useActiveGuides() {
  const profile = useProfile();
  const checks = useChecks();
  const own = useOwnViews();
  const ids = useActiveIds();
  const guides = useMemo(
    () => ids.map((id) => findGuide(id, own)).filter((g): g is Guide => !!g && !isCataloguePlan(g)),
    [ids, own],
  );
  return {
    profile,
    checks,
    guides,
  };
}
