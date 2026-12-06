// Built-in guides: the generated main walkthrough plus the weapon build guides — all of the
// latter are predefined plans, generated at build time from scripts/planner/plans.config.ts
// into src/data/plans.json (see scripts/planner/predefined.ts and integrations/plans.ts).
// The plans are a catalogue: read-only, never ticked or switched on. A user starts one, which
// copies it into their profile (`startedCopy`); that copy is theirs and never changes with the app.
import plansJson from "@/data/plans.json";
import { z } from "zod";
import { mainWalkthrough } from "./main";
import { guide, MAIN_GUIDE_ID, type Guide } from "./types";

const plans = z
  .object({
    guides: z.array(guide),
    variants: z.record(z.string(), z.string()),
    versions: z.record(z.string(), z.string()),
  })
  .parse(plansJson);
export const weaponGuides: Guide[] = plans.guides;
/** A built-in plan's variant from its config key ("balanced", "earliest", "gilda-max"). */
export const planVariant = (id: string): string | undefined => plans.variants[id];
/** The kinds of built-in plan in the order they are listed, by variant. */
const KIND_OF_VARIANT = {
  balanced: "balanced",
  earliest: "earliest",
  "gilda-max": "gildaMax",
} as const;
type PlanKind = (typeof KIND_OF_VARIANT)[keyof typeof KIND_OF_VARIANT];
export const PLAN_KINDS: readonly PlanKind[] = Object.values(KIND_OF_VARIANT);
/** A built-in plan's kind; nothing for a guide that is not one. */
export const planKind = (id: string): PlanKind | undefined =>
  KIND_OF_VARIANT[planVariant(id) as keyof typeof KIND_OF_VARIANT];
/** A built-in plan's version today (a hash of its content, see `planVersion` in integrations/plans.ts). */
export const planVersion = (id: string): string | undefined => plans.versions[id];
const builtinGuides: Guide[] = [mainWalkthrough, ...weaponGuides];
export const builtinGuideById = new Map(builtinGuides.map((g) => [g.id, g]));

/** The weapon a build guide ends in: its last build step's weapon or build-up target. */
export function buildTarget(g: Guide): string | undefined {
  const last = g.steps.findLast((s) => s.build || s.buildUp);
  return last?.buildUp?.weaponId ?? last?.build?.weaponId;
}

/** Built-in guides followed by the profile's own guides. */
export const allGuides = (own: Guide[]): Guide[] => [...builtinGuides, ...own];

export function findGuide(id: string, own: Guide[]): Guide | undefined {
  return builtinGuideById.get(id) ?? own.find((g) => g.id === id);
}

/** A built-in plan: shown as a catalogue entry to start, not followed itself (the walkthrough is). */
export const isCataloguePlan = (g: Guide): boolean =>
  g.kind === "builtin" && g.id !== MAIN_GUIDE_ID;

/** A built-in plan to start (not the walkthrough) with its version today. */
export function cataloguePlan(id: string): { guide: Guide; version: string } | undefined {
  const g = builtinGuideById.get(id);
  const version = planVersion(id);
  return g && version && isCataloguePlan(g) ? { guide: g, version } : undefined;
}

/**
 * The built-in plan a started copy came from, when that plan has changed since (a newer version is
 * available). Nothing for other guides, for a copy of today's version and for a plan no longer built in.
 */
export function newerPlan(g: Guide): Guide | undefined {
  if (!g.from) return undefined;
  const plan = builtinGuideById.get(g.from.id);
  return plan && planVersion(plan.id) !== g.from.version ? plan : undefined;
}
