// Monica's monster badges: how a badge levels and evolves. A badge starts at level 1 in its first
// form, gains a level from ABS like a weapon does (its own curve, below), and at levels 26, 51 and 76
// can evolve into a next form; where there are two, the choice is for good. All its forms share the
// level. Every evolution gives a Monster Drop, the last one gemstones too (`levelRewards`).
import type { Translate } from "@/i18n";
import { collectables, type MonsterForm } from "@/lib/gamedata";
import { monsters } from "@/lib/gamedata/monsters";
import type { BadgeProgress } from "@/lib/state/profiles";

export const MAX_MONSTER_LEVEL = 99;

/**
 * ABS a badge needs to go from level L to L + 1: (L − 1) × 100, at least 100, up to level 51; from
 * there 125 more each level (5,125 from 52 to 53).
 */
export const monsterAbsForNextLevel = (level: number) =>
  level <= 51 ? Math.max(100, (level - 1) * 100) : 5000 + (level - 51) * 125;

/** ABS from level `from` to level `to` (503,600 from 1 to 99). */
export function monsterAbsBetween(from: number, to: number): number {
  let sum = 0;
  for (let l = Math.max(1, from); l < Math.min(to, MAX_MONSTER_LEVEL); l++)
    sum += monsterAbsForNextLevel(l);
  return sum;
}

const formById = new Map(monsters.forms.map((f) => [f.id, f]));
export const monsterForm = (id: string) => formById.get(id);

/**
 * A form's Attack and Defense at level 1, from the level 99 values the data keeps: by the game's
 * rule Attack ends at three times its first value, and Defense 30 above its first (from level
 * 90). How they grow between isn't known.
 */
export const formFirstStats = (f: Pick<MonsterForm, "attack" | "defense">) => ({
  attack: Math.round(f.attack / 3),
  defense: f.defense - 30,
});

/** "Atk 7–21 · Def 3–33": a form's stats from level 1 to the most they reach. */
export const formStatsText = (t: Translate, f: Pick<MonsterForm, "attack" | "defense">) => {
  const first = formFirstStats(f);
  return t("monsters.stats", {
    atk1: first.attack,
    atk: f.attack,
    def1: first.defense,
    def: f.defense,
  });
};
const evolvedInto = new Set(monsters.forms.flatMap((f) => f.evolvesInto.map((e) => e.toId)));

/** The form a class's badge starts as. */
export const firstForm = (classId: string): MonsterForm | undefined =>
  monsters.forms.find((f) => f.classId === classId && !evolvedInto.has(f.id));

/** The forms a badge has been, first form first, keeping only evolutions the data allows. */
export function badgePath(classId: string, forms: readonly string[]): MonsterForm[] {
  const first = firstForm(classId);
  if (!first) return [];
  const path = [first];
  for (const id of forms) {
    const next = path.at(-1)!.evolvesInto.find((e) => e.toId === id);
    const form = next && monsterForm(next.toId);
    if (!form) break;
    path.push(form);
  }
  return path;
}

/** The level a badge evolved into each form of its path at (the first form: 1). */
export const pathLevels = (path: MonsterForm[]) =>
  path.map((f, i) =>
    i === 0 ? 1 : (path[i - 1]!.evolvesInto.find((e) => e.toId === f.id)?.level ?? 1),
  );

export interface BadgeState {
  path: MonsterForm[];
  /** The badge's level: never below the level of the last evolution. */
  level: number;
  form: MonsterForm;
  /** Its path has reached a form that evolves no further. */
  mastered: boolean;
  /** What the current form can evolve into next, and at what level. */
  next: { form: MonsterForm; level: number; itemId?: string; quantity?: number }[];
  /** The level of the next evolution, if any. */
  nextLevel?: number;
  /** ABS from the start of the current level to the next evolution's level (0 once reached). */
  absToNext?: number;
}

/** Where a badge stands, from its stored progress. */
export function badgeState(
  classId: string,
  progress: BadgeProgress | undefined,
): BadgeState | undefined {
  const path = badgePath(classId, progress?.forms ?? []);
  const form = path.at(-1);
  if (!form) return undefined;
  const reached = pathLevels(path).at(-1) ?? 1;
  const level = Math.min(MAX_MONSTER_LEVEL, Math.max(reached, Math.round(progress?.level ?? 1)));
  const next = form.evolvesInto.flatMap((e) => {
    const f = monsterForm(e.toId);
    return f
      ? [{ form: f, level: e.level, itemId: e.requiredItemId, quantity: e.requiredQuantity }]
      : [];
  });
  const nextLevel = next.length ? Math.min(...next.map((n) => n.level)) : undefined;
  return {
    path,
    level,
    form,
    mastered: next.length === 0,
    next,
    nextLevel,
    absToNext: nextLevel === undefined ? undefined : monsterAbsBetween(level, nextLevel),
  };
}

/** What evolving a class at a level gives (a Monster Drop; at the last evolution gemstones too). */
export const levelRewards = (classId: string, level: number) =>
  monsters.levelRewards.filter((r) => r.classId === classId && r.level === level);

/** The levels a class evolves at, in order (26, 51, 76). */
/** The title a class's badge shows at a level: the last one it has reached. */
export const badgeTitle = (classId: string, level: number): string | undefined =>
  monsters.titles.findLast((x) => x.classId === classId && x.level <= level)?.title;

export const rewardLevels = (classId: string) =>
  [...new Set(monsters.levelRewards.filter((r) => r.classId === classId).map((r) => r.level))].sort(
    (a, b) => a - b,
  );

/** Gemstones a mastered class gives (the rewards of its last evolution that aren't Monster Drops). */
export const gemstonesOf = (classId: string) => {
  const last = rewardLevels(classId).at(-1);
  return last === undefined
    ? []
    : levelRewards(classId, last).filter((r) => !r.itemId.includes("monster-drop"));
};

export const monsterClasses = collectables.monsterClasses;
