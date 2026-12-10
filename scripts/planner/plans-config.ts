// Schema and expansion for the built-in plans. The plans themselves are declared in
// plans.config.ts (typed via `PlansConfigInput`); this module validates that declaration at
// runtime and turns it into one plan spec per target × variant.
import { z } from "zod";
import { type AbilityId, abilityId } from "../../src/lib/schemas.ts";
import { finalWeaponIds } from "../../src/lib/planner/graph.ts";

const variantSchema = z.object({
  /** With the target, the plan's config key <targetId>/<id> (unique; the guide id is a hash, see plan-files.ts). */
  id: z.string().min(1),
  label: z.string().min(1),
});

const groupSchema = z.object({
  /** Weapon ids to plan for; the entry "finals" expands to every final-tier weapon and can be mixed with ids. */
  targets: z.array(z.union([z.literal("finals"), z.string().min(1)])).min(1),
  variants: z.array(variantSchema).min(1),
  /** The build-up route (first weapon … target) of every variant of the group. */
  route: z.array(z.string()).optional(),
  /** The chapter the target is finished by (default 7). */
  toChapter: z.number().int().min(2).max(8).optional(),
  /**
   * The way up to the target, not a weapon used through the story (`PlanWeaponOptions.wayUp`):
   * no floor and no durability goal.
   */
  wayUp: z.boolean().optional(),
  /** The highest level of a weapon on the way (default +7). */
  maxLevel: z.number().int().min(1).max(99).optional(),
});

const configSchema = z.object({
  defaults: z.object({
    spBonus: z.number().default(1),
    abilities: z.array(abilityId).default([]),
  }),
  groups: z.array(groupSchema).min(1),
});

/** What plans.config.ts must satisfy (editor-checked), before defaults are filled in. */
export type PlansConfigInput = z.input<typeof configSchema>;
type PlansConfig = z.output<typeof configSchema>;

/** Runtime check of the config — the static type does not catch everything (e.g. a bad merge). */
export function parsePlansConfig(config: unknown): PlansConfig {
  return configSchema.parse(config);
}

/** One plan per target × variant. */
export interface PlanSpec {
  /** Config key: <targetId>/<variant id>. */
  id: string;
  targetId: string;
  label: string;
  spBonus: number;
  abilities: AbilityId[];
  /** The build-up route (first weapon … target). */
  route?: string[];
  toChapter?: number;
  wayUp?: boolean;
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
          spBonus: config.defaults.spBonus,
          abilities: config.defaults.abilities,
          ...(group.route ? { route: group.route } : {}),
          ...(group.toChapter ? { toChapter: group.toChapter } : {}),
          ...(group.wayUp ? { wayUp: true } : {}),
          ...(group.maxLevel ? { maxLevel: group.maxLevel } : {}),
        });
      }
    }
  }
  return out;
}
