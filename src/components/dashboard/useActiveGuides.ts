import { useChecks, useProfile } from "@/lib/useAppStore";
import { useMemo } from "react";
import { findGuide, isCataloguePlan } from "@/lib/guide/builtin";
import type { Guide } from "@/lib/guide/types";

/**
 * The profile's switched-on guides (missing ids are ignored), plus the profile and ticks. A
 * built-in plan is never followed itself, only the copy made by starting it.
 */
export function useActiveGuides() {
  const profile = useProfile();
  const checks = useChecks();
  const guides = useMemo(
    () =>
      profile.activeGuides
        .map((id) => findGuide(id, profile.guides))
        .filter((g): g is Guide => !!g && !isCataloguePlan(g)),
    [profile.activeGuides, profile.guides],
  );
  return {
    profile,
    checks,
    guides,
  };
}
