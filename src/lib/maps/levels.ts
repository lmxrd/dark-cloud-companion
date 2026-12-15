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
 * Things in drawing order for a view, the hidden ones left out: those on every level first, then each
 * level's from the bottom up (so that a faded floor above the front one still shows over it).
 */
export function inDrawingOrder<T extends { level?: string }>(
  things: T[],
  view: LevelView,
  front: string | undefined,
  levels: { id: string }[],
): { thing: T; index: number; look: LevelLook }[] {
  const rank = new Map(levels.map((l, i) => [l.id, i + 1]));
  return things
    .map((thing, index) => ({ thing, index, look: levelLook(thing.level, view, front) }))
    .filter((x) => x.look !== "hidden")
    .sort(
      (a, b) =>
        (rank.get(a.thing.level ?? "") ?? 0) - (rank.get(b.thing.level ?? "") ?? 0) ||
        a.index - b.index,
    );
}

// ─── changing levels ──────────────────────────────────────────────────────────────────────────────

/** A thing on `level`, or on none. */
export const withLevel = <T extends { level?: string }>(x: T, level: string | undefined): T => {
  const { level: _, ...rest } = x;
  return (level ? { ...rest, level } : rest) as T;
};

/** The map with every thing's level changed by `f`. */
export const relevel = (m: MapDrawing, f: (level?: string) => string | undefined): MapDrawing => ({
  ...m,
  shapes: m.shapes.map((x) => withLevel(x, f(x.level))),
  stamps: (m.stamps ?? []).map((x) => withLevel(x, f(x.level))),
  labels: m.labels.map((x) => withLevel(x, f(x.level))),
  pins: m.pins.map((x) => withLevel(x, f(x.level))),
});

/** The map with a new level on top, named by its number; a map's first level takes what is drawn. */
export function addLevel(m: MapDrawing, name: (n: number) => string) {
  const levels = m.levels ?? [];
  let n = levels.length + 1;
  while (levels.some((l) => l.id === `l${n}`)) n++;
  const id = `l${n}`;
  const map = {
    ...(levels.length ? m : relevel(m, (lv) => lv ?? id)),
    levels: [...levels, { id, name: name(n) }],
  };
  return { map, id };
}

/** The map with level `i` moved up (`d` 1) or down (-1) past the next one; levels are lowest first. */
export function moveLevel(m: MapDrawing, i: number, d: 1 | -1): MapDrawing {
  const levels = [...(m.levels ?? [])];
  if (!levels[i] || !levels[i + d]) return m;
  [levels[i], levels[i + d]] = [levels[i + d]!, levels[i]!];
  return { ...m, levels };
}
