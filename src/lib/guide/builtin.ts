// Built-in guides: the generated main walkthrough plus the weapon build guides — all of the
// latter are predefined plans, generated at build time from scripts/planner/plans.config.ts
// into src/data/plans.json (see scripts/planner/predefined.ts and integrations/plans.ts).
// The plans are a catalogue: read-only, never ticked or switched on. A user starts one, which
// copies it into their profile (`startedCopy`); that copy is theirs and never changes with the app.
import plansJson from "@/data/plans.json";
import { z } from "zod";
import { hasMessage, type Translate } from "@/i18n";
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
/**
 * A built-in plan's variant, from its plan file ("balanced", "gilda-max", "junglejim" or any
 * other); nothing for a guide that is not a built-in plan, or a plan file without one.
 */
export const planVariant = (id: string): string | undefined => plans.variants[id];
/** The variants listed first, in this order; any others follow by name. */
const FIRST_VARIANTS = ["balanced", "gilda-max"];
const variantRank = (v: string) => {
  const i = FIRST_VARIANTS.indexOf(v);
  return i < 0 ? FIRST_VARIANTS.length : i;
};
/** Sorts variants: Balanced, Gilda max, then the others by name. */
export const byVariant = (a: string, b: string) =>
  variantRank(a) - variantRank(b) || a.localeCompare(b);
/** Every variant the built-in plans have, in the order they are listed (a column each). */
export const PLAN_VARIANTS: readonly string[] = [...new Set(Object.values(plans.variants))].sort(
  byVariant,
);
/** A variant's name: its string (`guides.kind.<variant>`) where it has one, else the variant itself. */
export const variantName = (t: Translate, variant: string): string => {
  const key = `guides.kind.${variant}`;
  return hasMessage(key) ? t(key) : variant;
};
/**
 * The variant of JungleJim's plans: the recipes of JungleJim's Weapon FAQ written down by hand
 * (data/manual/plans/), the baseline the other plans are compared with.
 */
export const BASELINE_VARIANT = "junglejim";
/** JungleJim's Weapon FAQ on GameFAQs, where the JungleJim plans' recipes are from. */
export const JUNGLEJIM_FAQ = "https://gamefaqs.gamespot.com/ps2/561438-dark-cloud-2/faqs/22089";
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
