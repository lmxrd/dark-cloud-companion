import { collectables } from "@/lib/gamedata";
import { tick } from "@/lib/gamedata/checklist/ticks";
import { allMedals } from "@/lib/gamedata/checklist/data";
import { badgeState } from "@/lib/minigames/monsters";
import type { BadgeProgress } from "@/lib/state/profiles";

/** Tracker progress shown on the database home: the active profile's ticks. */

export type Progress = { done: number; total: number };

/** Spheda medals: every section's first-win prize, as the Spheda tracker lists them. */
export const sphedaMedals = allMedals.filter((m) => m.kind === "spheda");

const count = (ids: string[], checks: Record<string, true>): Progress => ({
  done: ids.filter((id) => checks[id]).length,
  total: ids.length,
});

/**
 * Monster badges owned and mastered: a badge is mastered once its evolution path (kept in the
 * profile) reaches a form that evolves no further, or by its "mastered" tick. `done` counts both, as
 * the Monsters page does per badge.
 */
export function monsterProgress(
  checks: Record<string, true>,
  saved: Record<string, BadgeProgress | undefined> = {},
): Progress & { owned: number; mastered: number } {
  const classes = collectables.monsterClasses;
  const owned = classes.filter((c) => checks[tick.badge(c.id)]);
  const mastered = owned.filter(
    (c) => checks[tick.mastered(c.id)] || badgeState(c.id, saved[c.id])?.mastered,
  ).length;
  return {
    owned: owned.length,
    mastered,
    done: owned.length + mastered,
    total: classes.length * 2,
  };
}

export const sphedaProgress = (checks: Record<string, true>) =>
  count(
    sphedaMedals.map((m) => m.id),
    checks,
  );
