// What a weapon does to the enemies it meets: the game's damage formula and how many hits a
// chapter's enemies take. The formula is DragonBlood87's, worked out with a memory editor and
// checked against worked examples (GameFAQs, Dark Cloud 2 board, "The effects of durability",
// 2016): damage = ⌈(Attack − Defense) × weapon effectiveness⌉ × (1 + Σ stat × 2/255 × (stat
// effectiveness − 100%)). It leaves out what changes from swing to swing (combo hits, charging,
// a gun's distance, lunges) and the abilities (Dark, Critical), so it compares weapons of one kind
// at a point of the story, not exact hits.
import enemiesJson from "@/gamedata/enemies.json";
import { core } from "@/lib/game/data";
import type { Enemies, Enemy } from "@/lib/game/data/types";
import { weapons } from "@/lib/game/data/weapons";
import type { Stats } from "@/lib/game/weapons/schemas";
import {
  averageKindHits,
  COMBOS,
  damageKind,
  firstFloorIn,
  floorEnemiesIn,
  kindDamage,
  leastKindAttack,
  medianKindHits,
  type DamageKind,
} from "./hits";
import { comboHits } from "./goals";

// The formula itself is in `hits.ts`, on plain data; this module applies it to the bestiary. The
// planner reads its Attack goal from the table the export works out (`goals.ts`), not from here.
export { BONUS_PER_POINT, COMBOS, MOST_HITS } from "./hits";
export { comboHits } from "./goals";

const enemies = (enemiesJson as unknown as Enemies).enemies;

/** The damage kind of `weaponId` (its type and sub-type). */
function kindOf(weaponId: string): DamageKind {
  return damageKind(
    (weapons.weapons.find((x) => x.id === weaponId) as { type?: string; subType?: string }) ?? {},
  );
}

/** The damage of one plain hit of `weaponId` with `stats` on `enemy`. */
export function hitDamage(weaponId: string, stats: Stats, enemy: Enemy): number {
  return kindDamage(kindOf(weaponId), stats, enemy);
}

const chapterOfSection = new Map(core.sections.map((s) => [s.id, s.chapterNumber]));

/**
 * The enemies of a chapter's floors, each with how many of it there are: the ones met in its
 * dungeons, not its bosses.
 */
export function chapterEnemies(chapter: number): { enemy: Enemy; count: number }[] {
  const out: { enemy: Enemy; count: number }[] = [];
  for (const enemy of enemies) {
    if (enemy.type === "boss" || enemy.type === "sub-boss") continue;
    const count = enemy.sections
      .filter((s) => chapterOfSection.get(s.sectionId) === chapter)
      .reduce((n, s) => n + s.count, 0);
    if (count) out.push({ enemy, count });
  }
  return out;
}

/**
 * How many plain hits an enemy of `chapter`'s floors takes on average from `weaponId` with
 * `stats` (each enemy as often as it is there; at most `MOST_HITS` an enemy).
 */
export function hitsToKill(weaponId: string, stats: Stats, chapter: number): number {
  return averageHits(weaponId, stats, chapterEnemies(chapter));
}

/** The first floor of `chapter`'s dungeons with enemies on it (its section id); none: undefined. */
export function firstFloor(chapter: number): string | undefined {
  return firstFloorIn(core.sections, enemies, chapter);
}

/** The enemies of one floor (a dungeon section), each with how many of it there are. */
export function floorEnemies(sectionId: string): { enemy: Enemy; count: number }[] {
  return floorEnemiesIn(enemies, sectionId);
}

/** How many plain hits the enemies `met` take on average (at most `MOST_HITS` an enemy). */
function averageHits(weaponId: string, stats: Stats, met: { enemy: Enemy; count: number }[]) {
  return averageKindHits(kindOf(weaponId), stats, met);
}

/**
 * How many plain hits the middle enemy of `met` takes (each enemy as often as it is there; the
 * lower middle of an even count; at most `MOST_HITS`): a few tough enemies don't move it.
 */
export function medianHits(
  weaponId: string,
  stats: Stats,
  met: { enemy: Enemy; count: number }[],
): number {
  return medianKindHits(kindOf(weaponId), stats, met);
}

/**
 * The share of the enemies on the first floor of `chapter` (`firstFloor`; each as often as it is
 * there) that take more than `COMBOS` of the weapon's full combos of plain hits from `weaponId`
 * with `stats`, the enemies it cannot hurt included. The first floor alone (2026-12-11): a weapon
 * is strong enough for a chapter when it manages the chapter's start. 0 for a chapter with no floor.
 */
export function beyondCombos(weaponId: string, stats: Stats, chapter: number): number {
  const floor = firstFloor(chapter);
  if (!floor) return 0;
  const most = COMBOS * comboHits(weaponId);
  let beyond = 0;
  let n = 0;
  for (const { enemy, count } of floorEnemies(floor)) {
    const dmg = hitDamage(weaponId, stats, enemy);
    if (dmg <= 0 || Number(enemy.hp ?? 0) / dmg > most) beyond += count;
    n += count;
  }
  return n ? beyond / n : 0;
}

const averageMemo = new Map<string, number>();
/**
 * The least Attack at which an enemy of `chapter`'s floors takes at most `hits` plain hits on
 * average (`hitsToKill`) from a weapon of `weaponId`'s kind, with no element or monster stats
 * (999 at most).
 */
export function attackForHits(weaponId: string, chapter: number, hits: number): number {
  return leastAttack(weaponId, `${chapter}`, chapterEnemies(chapter), hits);
}

/**
 * The least Attack at which the middle enemy of the first floor of `chapter` (`firstFloor`,
 * `medianHits`; asked for 2026-12-11 in place of the average) takes at most `hits` plain hits from
 * a weapon of `weaponId`'s kind, with no element or monster stats (999 at most; 0 for a chapter with
 * no floor).
 */
export function attackForFirstFloor(weaponId: string, chapter: number, hits: number): number {
  const floor = firstFloor(chapter);
  return floor ? leastAttack(weaponId, floor, floorEnemies(floor), hits, "median") : 0;
}

function leastAttack(
  weaponId: string,
  where: string,
  met: { enemy: Enemy; count: number }[],
  hits: number,
  of: "average" | "median" = "average",
): number {
  const kind = kindOf(weaponId);
  const key = `${kind}:${where}:${hits}:${of}`;
  const known = averageMemo.get(key);
  if (known !== undefined) return known;
  const at = leastKindAttack(kind, met, hits, of === "median" ? medianKindHits : averageKindHits);
  averageMemo.set(key, at);
  return at;
}
