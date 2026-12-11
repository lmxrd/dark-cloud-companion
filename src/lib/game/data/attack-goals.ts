import data from "@/gamedata/attackGoals.json";
import type { AttackGoals } from "@/lib/game/weapons/hits";

/**
 * `attackGoals.json` from the game-data export: the Attack each chapter's first floor calls for, by
 * damage kind and hits allowed (`firstFloorGoals`), worked out from the bestiary when it is exported.
 */
export const attackGoals = data as unknown as AttackGoals;
