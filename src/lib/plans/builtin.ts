// Built-in guides: the generated main walkthrough (the story) plus the built-in weapon plans, which
// are committed content files assembled at build time into src/data/plans.json (see
// integrations/plans.ts and docs/planning.md).
// The plans are a catalogue: read-only, never ticked or switched on. A user starts one, which
// copies it into their profile's plans (`startPlan`); that copy is theirs and never changes with
// the app.
import plansJson from "@/data/plans.json";
import * as z from "zod/mini";
import { hasMessage, type Translate } from "@/i18n";
import { VARIANTS } from "@/lib/planner/variants";
import { Plan } from "@/lib/content/schemas";
import { planView } from "@/lib/content/plan-view";
import { mainWalkthrough } from "../guide/main";
import { MAIN_GUIDE_ID, type Guide } from "../guide/types";

const plans = z.object({ plans: z.array(Plan) }).parse(plansJson);
/** The built-in plans as stored (content files' plans), by id. */
export const builtinPlanById = new Map(plans.plans.map((p) => [p.id, p]));
/** The built-in plans as shown. */
export const weaponGuides: Guide[] = plans.plans.map((p) => planView(p, "builtin"));
const variants: Record<string, string> = Object.fromEntries(
  plans.plans.flatMap((p) => (p.variant ? [[p.id, p.variant]] : [])),
);
/**
 * A built-in plan's variant, from its plan file ("balanced", "gilda-max", "junglejim" or any
 * other); nothing for a guide that is not a built-in plan, or a plan file without one.
 */
export const planVariant = (id: string): string | undefined => variants[id];
/** The planner's variants are listed first, in its order; any others follow by name. */
const variantRank = (v: string) => {
  const i = (VARIANTS as readonly string[]).indexOf(v);
  return i < 0 ? VARIANTS.length : i;
};
/** Sorts variants: Balanced, Gilda max, then the others by name. */
export const byVariant = (a: string, b: string) =>
  variantRank(a) - variantRank(b) || a.localeCompare(b);
/** Every variant the built-in plans have, in the order they are listed (a column each). */
export const PLAN_VARIANTS: readonly string[] = [...new Set(Object.values(variants))].sort(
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
