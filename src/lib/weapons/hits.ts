// The game's damage formula on plain data, with no game data of its own: `damage.ts` applies it to
// the bestiary, and the game-data export (`cli/db/export.ts`) works out the Attack each
// chapter's first floor calls for (`attackGoals`), so that the planner, which runs in the browser,
// needs a small table rather than the bestiary. Imports are types only: the export runs this file
// in Node as it is.
import type { Enemy, Section } from "../gamedata/types.ts";
import type { DamageStatKey, Stats } from "./schemas.ts";

/** Each point of an element or monster stat adds this share of damage, times the enemy's weakness. */
export const BONUS_PER_POINT = 2 / 255;
/** Hits counted at most against one enemy: a weapon that barely scratches it. */
export const MOST_HITS = 99;
/** Full combos an enemy should take at most: more is a slog (the measure of a weapon's strength). */
export const COMBOS = 3;
/**
 * Full combos the planner's Attack goal allows the median enemy of the next chapter's first floor
 * (`firstFloorGoal`): one more than the measure's, so that a chapter that pays little ABS (chapter
 * 3, whose next floor calls for twice the Attack) need not spend most of it (asked 2026-12-11).
 */
export const GOAL_COMBOS = 4;

type Effectiveness = Extract<keyof Enemy, `effectiveness${string}`>;
/** The enemy effectiveness that applies to a weapon's attack; "plain" for a weapon with none (100%). */
export type DamageKind = Effectiveness | "plain";
/** What the damage formula reads of an enemy: its hit points, defense and effectiveness. */
export type DamageTarget = Pick<Enemy, "hp" | "defense" | Effectiveness>;

export const DAMAGE_KINDS: readonly DamageKind[] = [
  "effectivenessWrench",
  "effectivenessSword",
  "effectivenessMagic",
  "effectivenessGun",
  "effectivenessBeam",
  "effectivenessGrenade",
  "plain",
];

const STAT_EFFECTIVENESS: Record<Exclude<DamageStatKey, "at">, Effectiveness> = {
  fl: "effectivenessFlame",
  ch: "effectivenessChill",
  li: "effectivenessLightning",
  cy: "effectivenessCyclone",
  sm: "effectivenessSmash",
  ex: "effectivenessExorcism",
  be: "effectivenessBeast",
  sc: "effectivenessScale",
};

/** A weapon's damage kind, by its type and sub-type. */
export function damageKind(weapon: { type?: string | null; subType?: string | null }): DamageKind {
  if (weapon.type === "wrench") return "effectivenessWrench";
  if (weapon.type === "sword") return "effectivenessSword";
  if (weapon.type === "armband") return "effectivenessMagic";
  if (weapon.type === "gun")
    return weapon.subType === "beam"
      ? "effectivenessBeam"
      : weapon.subType === "grenade"
        ? "effectivenessGrenade"
        : "effectivenessGun";
  return "plain";
}

/** Hits in a weapon's full combo (its `combo`, e.g. "5F"); 5 for guns and armbands, which have none. */
export const comboHitsOf = (combo: string | null | undefined): number =>
  Number.parseInt(combo ?? "", 10) || 5;

/** The damage of one plain hit with `stats` on `enemy`, from a weapon of damage kind `kind`. */
export function kindDamage(kind: DamageKind, stats: Stats, enemy: DamageTarget): number {
  const weaponPct = kind === "plain" ? 100 : Number(enemy[kind] ?? 100);
  const base = Math.ceil(Math.max(0, stats.at - Number(enemy.defense ?? 0)) * (weaponPct / 100));
  let bonus = 1;
  for (const [k, field] of Object.entries(STAT_EFFECTIVENESS) as [
    Exclude<DamageStatKey, "at">,
    Effectiveness,
  ][])
    bonus += stats[k] * BONUS_PER_POINT * ((Number(enemy[field] ?? 100) - 100) / 100);
  return Math.max(0, base * bonus);
}

export type Met = { enemy: Enemy; count: number }[];

/** How many plain hits `enemy` takes from a weapon of damage kind `kind` with `stats` (at most `MOST_HITS`). */
export const hitsOn = (kind: DamageKind, stats: Stats, enemy: DamageTarget): number => {
  const dmg = kindDamage(kind, stats, enemy);
  return dmg > 0 ? Math.min(MOST_HITS, Math.ceil(Number(enemy.hp ?? 0) / dmg)) : MOST_HITS;
};

/** How many plain hits the enemies `met` take on average (at most `MOST_HITS` an enemy). */
export function averageKindHits(kind: DamageKind, stats: Stats, met: Met): number {
  let hits = 0;
  let n = 0;
  for (const { enemy, count } of met) {
    hits += hitsOn(kind, stats, enemy) * count;
    n += count;
  }
  return n ? hits / n : 0;
}

/**
 * How many plain hits the middle enemy of `met` takes (each enemy as often as it is there; the
 * lower middle of an even count; at most `MOST_HITS`): a few tough enemies don't move it.
 */
export function medianKindHits(kind: DamageKind, stats: Stats, met: Met): number {
  const each = met
    .map(({ enemy, count }) => ({ h: hitsOn(kind, stats, enemy), count }))
    .sort((a, b) => a.h - b.h);
  const n = each.reduce((m, x) => m + x.count, 0);
  let seen = 0;
  for (const { h, count } of each) {
    seen += count;
    if (seen * 2 >= n) return h;
  }
  return 0;
}

const PLAIN: Stats = { at: 0, du: 0, fl: 0, ch: 0, li: 0, cy: 0, sm: 0, ex: 0, be: 0, sc: 0 };

/**
 * The least Attack at which `of` (average or median hits) of the enemies `met` is at most `hits`
 * plain hits from a weapon of damage kind `kind`, with no element or monster stats (999 at most).
 */
export function leastKindAttack(
  kind: DamageKind,
  met: Met,
  hits: number,
  of: typeof averageKindHits = averageKindHits,
): number {
  let lo = 0;
  let hi = 999;
  if (of(kind, { ...PLAIN, at: hi }, met) > hits) lo = hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (of(kind, { ...PLAIN, at: mid }, met) <= hits) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** The enemies of one floor (a dungeon section), each with how many of it there are; no bosses. */
export function floorEnemiesIn(enemies: readonly Enemy[], sectionId: string): Met {
  const out: Met = [];
  for (const enemy of enemies) {
    if (enemy.type === "boss" || enemy.type === "sub-boss") continue;
    const count = enemy.sections
      .filter((s) => s.sectionId === sectionId)
      .reduce((n, s) => n + s.count, 0);
    if (count) out.push({ enemy, count });
  }
  return out;
}

/**
 * The first floor of `chapter`'s dungeons with enemies on it (its section id); none: undefined.
 * A story section's fight (the opening's) is no floor.
 */
export function firstFloorIn(
  sections: readonly Pick<Section, "id" | "chapterNumber" | "type">[],
  enemies: readonly Enemy[],
  chapter: number,
): string | undefined {
  return sections.find(
    (s) =>
      s.chapterNumber === chapter && s.type !== "story" && floorEnemiesIn(enemies, s.id).length,
  )?.id;
}

/**
 * The Attack each chapter's first floor calls for, by chapter, damage kind and the hits allowed
 * (`COMBOS` and `GOAL_COMBOS` full combos of each combo length `comboLengths`): its middle enemy (the median) within
 * that many plain hits, Attack alone. Chapters with no floor are left out (a goal of 0).
 */
export type AttackGoals = Record<string, Partial<Record<DamageKind, Record<string, number>>>>;

export function firstFloorGoals(
  sections: readonly Pick<Section, "id" | "chapterNumber" | "type">[],
  enemies: readonly Enemy[],
  comboLengths: readonly number[],
): AttackGoals {
  const out: AttackGoals = {};
  for (const chapter of [...new Set(sections.map((s) => s.chapterNumber))].sort((a, b) => a - b)) {
    const floor = firstFloorIn(sections, enemies, chapter);
    if (!floor) continue;
    const met = floorEnemiesIn(enemies, floor);
    out[chapter] = Object.fromEntries(
      DAMAGE_KINDS.map((kind) => [
        kind,
        Object.fromEntries(
          comboLengths.flatMap((n) =>
            [COMBOS * n, GOAL_COMBOS * n].map((hits) => [
              hits,
              leastKindAttack(kind, met, hits, medianKindHits),
            ]),
          ),
        ),
      ]),
    );
  }
  return out;
}
