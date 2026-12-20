// Where to grind: the floors open at a point of the story where a weapon earns the most ABS (or
// gilda) for the time a visit takes. On plain data, so that the page gets a small table of floors and enemies
// worked out at build time (`lib/db/grind.ts`) rather than the bestiary.
import { COMBOS, hitsOn, MOST_HITS, type DamageKind, type DamageTarget } from "./hits";
import type { Stats } from "./schemas";

/** An enemy as the ranking needs it: what the damage formula reads, its name and its rewards. */
export type GrindEnemy = DamageTarget & { name: string; abs: number; gilda: number };

/** A dungeon floor: its enemies (by index into the enemy table) outside its Star Key area. */
export interface GrindFloor {
  id: string;
  title: string;
  floorNumber?: number;
  dungeon: string;
  chapter: number;
  /** Its play order within its chapter. */
  position: number;
  /** The section after which it can no longer be played, if any: its chapter and play order. */
  closedAfter?: { chapter: number; position: number };
  /** The time to beat for its time-attack medal, in seconds (a few floors have none). */
  medalSeconds?: number;
  enemies: { enemy: number; count: number }[];
}

export interface GrindData {
  enemies: GrindEnemy[];
  floors: GrindFloor[];
}

export type Reward = "abs" | "gilda";

// A visit to a floor takes its time-attack medal's time, a quick run through it, plus the time the
// weapon's hits take on the enemies it beats, so that a floor of tough enemies takes longer.

/** Seconds a hit takes: a shot of a gun or an armband, which fire one at a time. */
export const SECONDS_PER_SHOT = 1;
/** Seconds a hit of a combo takes: a combo's hits follow each other quickly. */
export const SECONDS_PER_COMBO_HIT = 0.5;

export interface GrindOptions {
  kind: DamageKind;
  /** Hits in the weapon's full combo; 1 for a weapon without combos (guns, armbands), scored per hit. */
  comboHits: number;
  stats: Stats;
  /** The chapter the player is in: floors of it and earlier chapters are open. */
  chapter: number;
  /**
   * The play order (`position`) of the furthest floor of `chapter` the player has reached: the
   * chapter's later floors are not open yet. None: the whole chapter.
   */
  reached?: number;
  /**
   * Full combos an enemy may take at most for the weapon to count as beating it (hits, with a
   * `comboHits` of 1).
   */
  combos?: number;
  reward?: Reward;
  /** Seconds a hit takes (`SECONDS_PER_SHOT`, `SECONDS_PER_COMBO_HIT`); a shot's by default. */
  secondsPerHit?: number;
  /** How many floors to return. */
  limit?: number;
}

export interface EnemyResult {
  name: string;
  count: number;
  /** Plain hits to defeat one (`MOST_HITS` for one the weapon can't hurt). */
  hits: number;
  /** Whole combos to defeat one, the last one perhaps cut short (`hits` over the combo's length). */
  combos: number;
  /** Whether the weapon beats it within the combos allowed. */
  beaten: boolean;
  /** ABS or gilda for defeating one. */
  reward: number;
}

export interface FloorScore {
  floor: GrindFloor;
  /** Reward a minute of a visit, times the share of the floor's reward the weapon earns. */
  score: number;
  /** ABS or gilda a minute: a visit's, over the time it takes (`minutes`). */
  perMinute: number;
  /** About how long a visit takes, in minutes: the medal's time and `hitSeconds`. */
  minutes?: number;
  /** Seconds the hits on the enemies the weapon beats take, `secondsPerHit` each. */
  hitSeconds: number;
  /** ABS or gilda a visit gives the weapon: the enemies it beats. */
  kept: number;
  /** ABS or gilda of all the floor's enemies. */
  total: number;
  /** The share of the floor's enemies the weapon beats. */
  beatenShare: number;
  /** Full combos an enemy it beats takes on average (a combo at least, however few hits it takes). */
  combos: number;
  enemies: EnemyResult[];
}

/**
 * Whether `floor` can be played in `chapter`, once the player has reached the floor of it at play
 * order `reached` (none: anywhere in the chapter, a floor closed later in it still open).
 */
export function floorOpen(floor: GrindFloor, chapter: number, reached?: number): boolean {
  const passed = (at: { chapter: number; position: number }) =>
    at.chapter < chapter ||
    (at.chapter === chapter && reached !== undefined && at.position < reached);
  if (floor.chapter > chapter) return false;
  if (floor.chapter === chapter && reached !== undefined && floor.position > reached) return false;
  return !floor.closedAfter || !passed(floor.closedAfter);
}

/** How a weapon fares on one floor. */
export function scoreFloor(
  data: GrindData,
  floor: GrindFloor,
  {
    kind,
    comboHits,
    stats,
    combos = COMBOS,
    reward = "abs",
    secondsPerHit = SECONDS_PER_SHOT,
  }: GrindOptions,
): FloorScore {
  const most = combos * comboHits;
  let total = 0;
  let kept = 0;
  let swung = 0;
  let hits = 0;
  let n = 0;
  let beatenN = 0;
  const enemies: EnemyResult[] = [];
  for (const { enemy: i, count } of floor.enemies) {
    const enemy = data.enemies[i]!;
    const h = enemy.hp ? hitsOn(kind, stats, enemy) : MOST_HITS;
    const beaten = h < MOST_HITS && h <= most;
    const combos = Math.ceil(h / comboHits);
    const r = enemy[reward];
    total += r * count;
    n += count;
    if (beaten) {
      kept += r * count;
      swung += combos * count;
      hits += h * count;
      beatenN += count;
    }
    enemies.push({ name: enemy.name, count, hits: h, combos, beaten, reward: r });
  }
  const hitSeconds = hits * secondsPerHit;
  const minutes = floor.medalSeconds ? (floor.medalSeconds + hitSeconds) / 60 : undefined;
  const perMinute = minutes ? kept / minutes : 0;
  return {
    floor,
    score: total ? perMinute * (kept / total) : 0,
    perMinute,
    ...(minutes !== undefined ? { minutes } : {}),
    hitSeconds,
    kept,
    total,
    beatenShare: n ? beatenN / n : 0,
    combos: beatenN ? swung / beatenN : 0,
    enemies: enemies.sort((a, b) => Number(b.beaten) - Number(a.beaten) || a.hits - b.hits),
  };
}

/**
 * The floors open in the chapter where the weapon earns the most for the time, best first: the ABS
 * (or gilda) of the enemies it beats within `combos` full combos a minute of a visit (the floor's
 * medal time and the time the weapon's hits on those enemies take, so that tough enemies cost the
 * time they take and a floor that gives more a visit is not left as often), times the share of the floor's ABS those enemies hold, so that a floor whose
 * other enemies call for another weapon (which then takes their ABS) ranks lower. Floors where the
 * weapon beats nothing, and the few with no medal time, are left out.
 */
export function bestFloors(data: GrindData, options: GrindOptions): FloorScore[] {
  return data.floors
    .filter((f) => floorOpen(f, options.chapter, options.reached))
    .map((f) => scoreFloor(data, f, options))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || b.kept - a.kept || a.floor.chapter - b.floor.chapter)
    .slice(0, options.limit ?? 3);
}
