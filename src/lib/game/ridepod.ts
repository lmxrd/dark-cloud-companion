import { ridepod } from "@/lib/game/data/ridepod";
import type { RidepodCore, RidepodPart } from "@/lib/game/data";

/** Steve's slots: one part in each (the arm part is both arms). */
export const SLOTS = ["arm", "body", "legs", "pack"] as const;
export type Slot = (typeof SLOTS)[number];

/** Each Shield Kit adds this much to the core's defense, up to the core's armor capacity. */
export const SHIELD_KIT_ARMOR = 4;

export const slotOf = (p: RidepodPart): Slot =>
  p.type === "weapon" ? "arm" : p.type === "body" ? "body" : p.type === "legs" ? "legs" : "pack";

const partById = new Map(ridepod.parts.map((p) => [p.id, p]));
export const ridepodPart = (id: string) => partById.get(id);

/** Cores in the order Cedric sells them (each after the one before is bought). */
export const cores: RidepodCore[] = [...ridepod.cores].sort((a, b) => a.position - b.position);

/** The parts Steve starts with, one per slot. */
export const startingParts = Object.fromEntries(
  ridepod.parts
    .filter((p) => p.sources.startingEquipment?.includes("ridepod"))
    .map((p) => [slotOf(p), p.id]),
) as Record<Slot, string>;

/** The most Shield Kits that can be bought. */
export const maxShieldKits = ridepod.shieldKitCosts.length;

/** Steve's XP price of a core or part at a shop, when it can be bought. */
export const xpPrice = (sources: RidepodPart["sources"]) => sources.shops?.[0]?.price;

/** XP for Shield Kits `have + 1` to `have + n`: each one costs more than the one before. */
export const shieldKitsXp = (n: number, have = 0) =>
  ridepod.shieldKitCosts
    .filter((k) => k.purchase > have && k.purchase <= have + n)
    .reduce((sum, k) => sum + k.cost, 0);

export interface RidepodBuild {
  parts: RidepodPart[];
  /** Capacity the parts use. */
  capacity: number;
  /** Defense from the Shield Kits (the body's armor adds to it). */
  kitArmor: number;
  /** Body armor plus Shield Kits. */
  armor: number;
  /** The first core with room for the parts and the Shield Kits; none when even the last can't. */
  core?: RidepodCore;
  /** XP for the cores after `have` up to `core` (cores are bought in order). */
  coresXp: number;
  /** XP for the Shield Kits. */
  kitsXp: number;
  /** XP for the chosen parts Cedric sells, if bought instead of invented. */
  partsXp: number;
}

/**
 * What a set of parts and Shield Kits needs: the smallest core that carries them, and the XP to buy
 * the cores up to it from the one Steve has.
 */
export function ridepodBuild(
  partIds: string[],
  { kits = 0, have = cores[0]!.id }: { kits?: number; have?: string } = {},
): RidepodBuild {
  const parts = partIds.map(ridepodPart).filter((p) => p !== undefined);
  const capacity = parts.reduce((sum, p) => sum + p.capacity, 0);
  const kitArmor = kits * SHIELD_KIT_ARMOR;
  const armor = kitArmor + parts.reduce((sum, p) => sum + (p.body?.armor ?? 0), 0);
  const haveAt = Math.max(
    0,
    cores.findIndex((c) => c.id === have),
  );
  const at = cores.findIndex(
    (c, i) => i >= haveAt && c.capacity >= capacity && c.armorCapacity >= kitArmor,
  );
  const core = at < 0 ? undefined : cores[at];
  const coresXp = core
    ? cores.slice(haveAt + 1, at + 1).reduce((sum, c) => sum + (xpPrice(c.sources) ?? 0), 0)
    : 0;
  const partsXp = parts.reduce((sum, p) => sum + (xpPrice(p.sources) ?? 0), 0);
  return { parts, capacity, kitArmor, armor, core, coresXp, kitsXp: shieldKitsXp(kits), partsXp };
}
