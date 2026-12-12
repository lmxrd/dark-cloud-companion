// The weapon stats' keys, apart from the schemas in `schemas.ts`.

/**
 * The ten weapon stats: Attack, Durability, the four elements and the four monster types. A
 * weapon's base durability is 0; a level adds one, and spheres pass it on as they do the elements.
 */
export const STAT_KEYS = ["at", "du", "fl", "ch", "li", "cy", "sm", "ex", "be", "sc"] as const;
export type StatKey = (typeof STAT_KEYS)[number];

/**
 * The nine stats a hit's damage uses: every stat but durability. The planner's stat points are
 * these; it plans durability by a rule of its own.
 */
export const DAMAGE_STAT_KEYS = ["at", "fl", "ch", "li", "cy", "sm", "ex", "be", "sc"] as const;
export type DamageStatKey = (typeof DAMAGE_STAT_KEYS)[number];
