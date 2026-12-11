// Schema and expansion for the built-in plans. The plans themselves are declared in
// plans.config.ts (typed via `PlansConfigInput`); this module validates that declaration at
// runtime and turns it into one plan spec per target × variant.
import * as z from "zod/mini";
import type { AbilityId } from "../../src/lib/weapons/schemas.ts";
import { finalWeaponIds } from "../../src/lib/planner/inputs/graph.ts";
import { VARIANT_RULES, type Variant } from "../../src/lib/planner/variants.ts";

const PlanVariantConfig = z.object({
  /** With the target, the plan's config key <targetId>/<id> (unique; the guide id is a hash, see plan-files.ts). */
  id: z.string().check(z.minLength(1)),
  label: z.string().check(z.minLength(1)),
});
type PlanVariantConfig = z.infer<typeof PlanVariantConfig>;

const PlanGroupConfig = z.object({
  /** Weapon ids to plan for; the entry "finals" expands to every final-tier weapon and can be mixed with ids. */
  targets: z
    .array(z.union([z.literal("finals"), z.string().check(z.minLength(1))]))
    .check(z.minLength(1)),
  variants: z.array(PlanVariantConfig).check(z.minLength(1)),
  /** The build-up route (first weapon … target) of every variant of the group. */
  route: z.optional(z.array(z.string())),
  /** The chapter the target is finished by (default 7). */
  toChapter: z.optional(z.int().check(z.minimum(2), z.maximum(8))),
  /** The highest level of a weapon on the way (default +6, `MAX_WAY_LEVEL`). */
  maxLevel: z.optional(z.int().check(z.minimum(1), z.maximum(99))),
});
type PlanGroupConfig = z.infer<typeof PlanGroupConfig>;

const PlansConfig = z.object({
  groups: z.array(PlanGroupConfig).check(z.minLength(1)),
});

/** What plans.config.ts must satisfy (editor-checked), before defaults are filled in. */
export type PlansConfigInput = z.input<typeof PlansConfig>;
type PlansConfig = z.infer<typeof PlansConfig>;

/** Runtime check of the config — the static type does not catch everything (e.g. a bad merge). */
export function parsePlansConfig(config: unknown): PlansConfig {
  return PlansConfig.parse(config);
}

/** One plan per target × variant. */
export interface PlanSpec {
  /** Config key: <targetId>/<variant id>. */
  id: string;
  targetId: string;
  label: string;
  /** The abilities the finished weapon carries: its variant's (`VARIANT_RULES`). */
  abilities: AbilityId[];
  /** The build-up route (first weapon … target). */
  route?: string[];
  toChapter?: number;
  maxLevel?: number;
}

export function expandPlans(config: PlansConfig): PlanSpec[] {
  const out: PlanSpec[] = [];
  const seen = new Set<string>();
  for (const group of config.groups) {
    // "finals" expands to every final-tier weapon and can sit alongside explicit ids;
    // duplicates (e.g. "finals" plus an id that is already final) collapse to one plan.
    const targets = [
      ...new Set(group.targets.flatMap((t) => (t === "finals" ? finalWeaponIds : [t]))),
    ];
    for (const targetId of targets) {
      for (const v of group.variants) {
        const id = `${targetId}/${v.id}`;
        if (seen.has(id)) throw new Error(`duplicate plan id: ${id}`);
        seen.add(id);
        out.push({
          id,
          targetId,
          label: v.label,
          abilities: (VARIANT_RULES[v.id as Variant] ?? VARIANT_RULES.balanced).abilities,
          ...(group.route ? { route: group.route } : {}),
          ...(group.toChapter ? { toChapter: group.toChapter } : {}),
          ...(group.maxLevel ? { maxLevel: group.maxLevel } : {}),
        });
      }
    }
  }
  return out;
}
