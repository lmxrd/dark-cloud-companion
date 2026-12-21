// The Attack goal the planner works to, from the table the game-data export works out
// (`attackGoals.json`), so that the planner, which runs in the browser, does not load the bestiary.
// `damage.ts` works the same goal out from the bestiary (`attackForFirstFloor`); a test keeps them
// equal.
import { attackGoals } from "@/lib/gamedata/attack-goals";
import { weapons } from "@/lib/gamedata/planner";
import { GOAL_COMBOS, comboHitsOf, damageKind, type DamageKind } from "./hits";

export { COMBOS, GOAL_COMBOS } from "./hits";

const byId = new Map(weapons.weapons.map((w) => [w.id, w]));

/** Hits in a weapon's full combo (its `combo`, e.g. "5F"); 5 for guns and armbands, which have none. */
export const comboHits = (weaponId: string): number =>
  comboHitsOf((byId.get(weaponId) as { combo?: string } | undefined)?.combo);

/**
 * Whether `weaponId` strikes in combos: guns and armbands fire single shots (Where to grind counts
 * them per hit; the planner's goals and the plan measure in groups of `comboHits`, 5).
 */
export const hasCombo = (weaponId: string): boolean => {
  const type = (byId.get(weaponId) as { type?: string } | undefined)?.type;
  return type !== "gun" && type !== "armband";
};

/** The damage kind of `weaponId`, by its type and sub-type. */
export const weaponDamageKind = (weaponId: string): DamageKind =>
  damageKind((byId.get(weaponId) as { type?: string; subType?: string } | undefined) ?? {});

/**
 * The least Attack at which the middle enemy (the median) of the first floor of `chapter` takes at
 * most `GOAL_COMBOS` of the full combos of a weapon of `weaponId`'s kind and combo, with no element or
 * monster stats; 0 for a chapter with no floor.
 */
export function firstFloorGoal(weaponId: string, chapter: number): number {
  return (
    attackGoals[chapter]?.[weaponDamageKind(weaponId)]?.[GOAL_COMBOS * comboHits(weaponId)] ?? 0
  );
}
