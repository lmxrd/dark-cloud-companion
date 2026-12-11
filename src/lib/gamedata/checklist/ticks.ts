/**
 * Tick ids: how a profile records that something is done. `<kind>:<database id>`, so they stay
 * stable as long as the database ids do. Guide steps and text entries use `g:…` (see guide/types).
 */
export const tick = {
  photo: (id: string) => `photo:${id}`,
  invention: (id: string) => `invention:${id}`,
  pickup: (id: number) => `pickup:${id}`,
  recruit: (npcId: string) => `recruit:${npcId}`,
  georamaGoal: (id: number) => `georama-goal:${id}`,
  georamaTask: (id: number) => `georama-task:${id}`,
  badge: (classId: string) => `badge:${classId}`,
  /** A monster class evolved into a final form. */
  mastered: (classId: string) => `mastered:${classId}`,
  medal: (sectionId: string, kind: "time-attack" | "clear-goal" | "fishing" | "spheda") =>
    `medal:${sectionId}:${kind}`,
  ridepodPart: (id: string) => `part:${id}`,
  ridepodCore: (id: string) => `core:${id}`,
  /** Owning a weapon (the Spheda clubs). */
  weapon: (id: string) => `weapon:${id}`,
} as const;

/**
 * Tick ids that have changed since they were released: old id → new id. A user's ticks are stored
 * under these ids, so an id that is renamed in the game data must be listed here; stored ticks are
 * moved to the new id when they are read (`renamedTicks`). ticks.test.ts fails when a released id
 * disappears without being listed here or in `TICK_RETIRED`.
 */
export const TICK_RENAMES: Record<string, string> = {
  // The photo is the Peeping Pole (it was entered as "Peeping Hole").
  "photo:peeping-hole": "photo:peeping-pole",
};

/** Released tick ids that no longer exist on purpose (the thing was removed from the data). */
export const TICK_RETIRED: readonly string[] = [];

/** Stored ticks with renamed ids moved to their new ids (the same object when none is renamed). */
export function renamedTicks(checks: Record<string, true>): Record<string, true> {
  const old = Object.keys(checks).filter((id) => id in TICK_RENAMES);
  if (!old.length) return checks;
  const next = { ...checks };
  for (const id of old) {
    delete next[id];
    next[TICK_RENAMES[id]] = true;
  }
  return next;
}
