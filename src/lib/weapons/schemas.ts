// Zod (mini) schemas and TypeScript types for the weapon planner: stats, abilities and the planner's view of
// a weapon and a synth item. Game data itself comes from drizzle/game.db (see lib/game/data); these
// shapes are what the verified mechanics and the solver work on, and what saved planner inputs use.
import * as z from "zod/mini";

// ---------- weapons ----------

import { STAT_KEYS, type StatKey } from "./stat-keys";

export { DAMAGE_STAT_KEYS, STAT_KEYS, type DamageStatKey, type StatKey } from "./stat-keys";

/** A stat's value: a whole number from 0 to 999. */
export const Stat = z.int().check(z.minimum(0), z.maximum(999));
export type Stat = z.infer<typeof Stat>;
export const Stats = z.object(
  Object.fromEntries(STAT_KEYS.map((k) => [k, Stat])) as Record<StatKey, typeof Stat>,
);
export type Stats = z.infer<typeof Stats>;

export const AbilityId = z.enum([
  "wealth",
  "poverty",
  "poison",
  "stop",
  "steal",
  "critical",
  "durable",
  "fragile",
  "absorb",
  "heal",
  "dark",
  "abs-up",
]);
export type AbilityId = z.infer<typeof AbilityId>;

export const WeaponType = z.enum(["wrench", "club", "gun", "sword", "armband"]);
export type WeaponType = z.infer<typeof WeaponType>;

export const Weapon = z.object({
  id: z.string(),
  name: z.string(),
  character: z.enum(["max", "monica"]),
  type: WeaponType,
  /** Gun damage type: N normal, M machine gun, G grenade, B beam. */
  gunType: z.optional(z.enum(["N", "M", "G", "B"])),
  /** Combo length as printed in the source (e.g. "5", "5F" fast, "5b" variant). */
  combo: z.optional(z.string()),
  /** In-game item description (from the walkthrough's weapon list). */
  description: z.optional(z.string()),
  /** ABS needed to reach +1 (B in the ABS formulas). May be .5 for some guns. */
  baseAbs: z.number(),
  /** Tier 1–9: the column on the build-up charts (game data; custom weapons have none). */
  tier: z.optional(z.int()),
  /** SP gained per level (3 low / 4 mid / 6 high tier). */
  spPerLevel: z.int(),
  abilities: z.array(AbilityId),
  /** Weapon ids this weapon can build up to. */
  buildsUpTo: z.array(z.string()),
  /** Enemy types that must have been killed before building up *to* this weapon. */
  requiresKills: z.array(z.string()),
  /**
   * The base stats build-up works from (requirement and bonus). Its Durability is 0: build-up
   * neither asks for Durability nor adds any.
   */
  baseStats: Stats,
  /** Its stats when bought or found: the base stats with the Durability it comes with. */
  startStats: Stats,
  baseSp: z.int(),
  /** The highest stats, durability included. */
  maxStats: Stats,
});
export type Weapon = z.infer<typeof Weapon>;

const SynthItem = z.object({
  name: z.string(),
  category: z.string(),
  /** Stat points gained when spectrumized. */
  gains: z.partial(Stats),
});
export type SynthItem = z.infer<typeof SynthItem>;
