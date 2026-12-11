// Saved guides from before durability was one of the stats (2026-12-11) kept their build start's
// durability beside its stats. No imports: the plans integration uses it too.

/**
 * A build start saved before durability was one of the stats (`du` beside `stats`): its
 * durability moved into the stats. Kept so saved guides, profiles, exports and plan files read.
 */
export function durabilityInStats(v: unknown): unknown {
  if (typeof v !== "object" || v === null || !("du" in v)) return v;
  const { du, ...rest } = v as { du: unknown; stats?: unknown };
  if (typeof rest.stats !== "object" || rest.stats === null || "du" in rest.stats) return rest;
  // Durability after Attack, in the stats' own order (so a plan's version stays its hash as read).
  const { at, ...others } = rest.stats as { at?: unknown };
  return { ...rest, stats: { at, du, ...others } };
}

/** A guide with its build start in today's shape (`durabilityInStats`). */
export function guideInStats<G>(guide: G): G {
  const g = guide as { build?: unknown };
  return g.build === undefined ? guide : ({ ...g, build: durabilityInStats(g.build) } as G);
}
