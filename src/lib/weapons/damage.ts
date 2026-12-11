// What a weapon does to the enemies it meets: the game's damage formula and how many hits a
// chapter's enemies take. The formula is DragonBlood87's, worked out with a memory editor and
// checked against worked examples (GameFAQs, Dark Cloud 2 board, "The effects of durability",
// 2016): damage = ⌈(Attack − Defense) × weapon effectiveness⌉ × (1 + Σ stat × 2/255 × (stat
// effectiveness − 100%)). It leaves out what changes from swing to swing (combo hits, charging,
// a gun's distance, lunges) and the abilities (Dark, Critical), so it compares weapons of one kind
// at a point of the story, not exact hits.
import enemiesJson from "@/gamedata/enemies.json";
import { core } from "@/lib/gamedata";
import type { Enemies, Enemy } from "@/lib/gamedata/types";
import { weapons } from "@/lib/gamedata/weapons";
import type { StatKey, Stats } from "@/lib/schemas";

const enemies = (enemiesJson as unknown as Enemies).enemies;

/** Each point of an element or monster stat adds this share of damage, times the enemy's weakness. */
export const BONUS_PER_POINT = 2 / 255;
/** Hits counted at most against one enemy: a weapon that barely scratches it. */
export const MOST_HITS = 99;

type Effectiveness = Extract<keyof Enemy, `effectiveness${string}`>;

const STAT_EFFECTIVENESS: Record<Exclude<StatKey, "at">, Effectiveness> = {
  fl: "effectivenessFlame",
  ch: "effectivenessChill",
  li: "effectivenessLightning",
  cy: "effectivenessCyclone",
  sm: "effectivenessSmash",
  ex: "effectivenessExorcism",
  be: "effectivenessBeast",
  sc: "effectivenessScale",
};

/** The enemy effectiveness that applies to a weapon's attack, by its kind. */
function kindEffectiveness(weaponId: string): Effectiveness | undefined {
  const w = weapons.weapons.find((x) => x.id === weaponId);
  if (!w) return undefined;
  if (w.type === "wrench") return "effectivenessWrench";
  if (w.type === "sword") return "effectivenessSword";
  if (w.type === "armband") return "effectivenessMagic";
  if (w.type === "gun") {
    const sub = (w as { subType?: string }).subType;
    return sub === "beam"
      ? "effectivenessBeam"
      : sub === "grenade"
        ? "effectivenessGrenade"
        : "effectivenessGun";
  }
  return undefined;
}

/** The damage of one plain hit of `weaponId` with `stats` on `enemy`. */
export function hitDamage(weaponId: string, stats: Stats, enemy: Enemy): number {
  const kind = kindEffectiveness(weaponId);
  const weaponPct = kind ? Number(enemy[kind] ?? 100) : 100;
  const base = Math.ceil(Math.max(0, stats.at - Number(enemy.defense ?? 0)) * (weaponPct / 100));
  let bonus = 1;
  for (const [k, field] of Object.entries(STAT_EFFECTIVENESS) as [
    Exclude<StatKey, "at">,
    Effectiveness,
  ][])
    bonus += stats[k] * BONUS_PER_POINT * ((Number(enemy[field] ?? 100) - 100) / 100);
  return Math.max(0, base * bonus);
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
  return core.sections.find((s) => s.chapterNumber === chapter && floorEnemies(s.id).length)?.id;
}

/** The enemies of one floor (a dungeon section), each with how many of it there are. */
export function floorEnemies(sectionId: string): { enemy: Enemy; count: number }[] {
  const out: { enemy: Enemy; count: number }[] = [];
  for (const enemy of enemies) {
    if (enemy.type === "boss" || enemy.type === "sub-boss") continue;
    const count = enemy.sections
      .filter((s) => s.sectionId === sectionId)
      .reduce((n, s) => n + s.count, 0);
    if (count) out.push({ enemy, count });
  }
  return out;
}

/** How many plain hits the enemies `met` take on average (at most `MOST_HITS` an enemy). */
function averageHits(
  weaponId: string,
  stats: Stats,
  met: { enemy: Enemy; count: number }[],
): number {
  let hits = 0;
  let n = 0;
  for (const { enemy, count } of met) {
    const dmg = hitDamage(weaponId, stats, enemy);
    const h = dmg > 0 ? Math.min(MOST_HITS, Math.ceil(Number(enemy.hp ?? 0) / dmg)) : MOST_HITS;
    hits += h * count;
    n += count;
  }
  return n ? hits / n : 0;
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
  const each = met
    .map(({ enemy, count }) => {
      const dmg = hitDamage(weaponId, stats, enemy);
      const h = dmg > 0 ? Math.min(MOST_HITS, Math.ceil(Number(enemy.hp ?? 0) / dmg)) : MOST_HITS;
      return { h, count };
    })
    .sort((a, b) => a.h - b.h);
  const n = each.reduce((m, x) => m + x.count, 0);
  let seen = 0;
  for (const { h, count } of each) {
    seen += count;
    if (seen * 2 >= n) return h;
  }
  return 0;
}

/** Full combos an enemy should take at most: more is a slog (the measure of a weapon's strength). */
export const COMBOS = 3;

/** Hits in a weapon's full combo (its `combo`, e.g. "5F"); 5 for guns and armbands, which have none. */
export function comboHits(weaponId: string): number {
  const w = weapons.weapons.find((x) => x.id === weaponId) as { combo?: string } | undefined;
  return Number.parseInt(w?.combo ?? "", 10) || 5;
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
  return floor ? leastAttack(weaponId, floor, floorEnemies(floor), hits, medianHits) : 0;
}

function leastAttack(
  weaponId: string,
  where: string,
  met: { enemy: Enemy; count: number }[],
  hits: number,
  of: typeof averageHits = averageHits,
): number {
  const key = `${kindEffectiveness(weaponId)}:${where}:${hits}:${of === medianHits ? "median" : "average"}`;
  const known = averageMemo.get(key);
  if (known !== undefined) return known;
  const plain = { at: 0, fl: 0, ch: 0, li: 0, cy: 0, sm: 0, ex: 0, be: 0, sc: 0 };
  let lo = 0;
  let hi = 999;
  if (of(weaponId, { ...plain, at: hi }, met) > hits) lo = hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (of(weaponId, { ...plain, at: mid }, met) <= hits) hi = mid;
    else lo = mid;
  }
  averageMemo.set(key, hi);
  return hi;
}
