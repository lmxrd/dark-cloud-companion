/**
 * Showing a map of several levels: one level at a time, or all of them in their real places one over
 * the other, the front one solid and the rest faded.
 */
import type { MapDrawing } from "./shapes";

/** The view of every level at once. */
export const ALL_LEVELS = "*";

/** What is shown: a level's id, or `ALL_LEVELS`. */
export type LevelView = string;

/** How a thing on `level` is drawn in a view: solid, faded, or not at all. */
export type LevelLook = "solid" | "faded" | "hidden";

/** Whether a map has levels to choose between. */
export const hasLevels = (map: Pick<MapDrawing, "levels">) => (map.levels?.length ?? 0) > 1;

/**
 * How a thing on `level` looks when `view` is shown, `front` being the level in front when all are.
 * A thing on no level is on every one.
 */
export function levelLook(level: string | undefined, view: LevelView, front?: string): LevelLook {
  if (!level || view === level) return "solid";
  if (view !== ALL_LEVELS) return "hidden";
  return level === front ? "solid" : "faded";
}

/** The view that shows the spots of some things: their one level, or all when they are on several. */
export function viewFor(
  levels: (string | undefined)[],
  map: Pick<MapDrawing, "levels">,
): LevelView {
  if (!hasLevels(map)) return ALL_LEVELS;
  const on = new Set(levels.filter(Boolean));
  return on.size === 1 ? [...on][0]! : on.size ? ALL_LEVELS : map.levels![0].id;
}

/**
 * Things in drawing order for a view, the hidden ones left out: those on every level first, then the
 * faded ones, then the solid ones over them (each group in its own order).
 */
export function inDrawingOrder<T extends { level?: string }>(
  things: T[],
  view: LevelView,
  front?: string,
): { thing: T; index: number; look: LevelLook }[] {
  const all = things.map((thing, index) => ({
    thing,
    index,
    look: levelLook(thing.level, view, front),
  }));
  return [
    ...all.filter((x) => !x.thing.level),
    ...all.filter((x) => x.look === "faded"),
    ...all.filter((x) => x.thing.level && x.look === "solid"),
  ];
}
