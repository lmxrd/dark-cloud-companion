// The nine weapon stats, apart from the zod schemas in `schemas.ts`, so that code which runs in the
// planner's web worker can list them without loading zod.

export const STAT_KEYS = ["at", "fl", "ch", "li", "cy", "sm", "ex", "be", "sc"] as const;
export type StatKey = (typeof STAT_KEYS)[number];
