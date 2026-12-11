import { STAT_KEYS, type StatKey } from "@/lib/game/weapons/schemas";

/** The database column suffix of each stat (`baseFlame`, `synthFlame`, `maxFlame`). */
const STAT_COLUMN: Record<StatKey, string> = {
  at: "Attack",
  du: "Durability",
  fl: "Flame",
  ch: "Chill",
  li: "Lightning",
  cy: "Cyclone",
  sm: "Smash",
  ex: "Exorcism",
  be: "Beast",
  sc: "Scale",
};

/** The stats as the data names them (a Ridepod weapon's fields, an effect's element), with the app's key. */
export const STAT_BY_NAME = {
  attack: "at",
  flame: "fl",
  chill: "ch",
  lightning: "li",
  cyclone: "cy",
  smash: "sm",
  exorcism: "ex",
  beast: "be",
  scale: "sc",
} as const satisfies Record<string, StatKey>;
export const STAT_NAMES = Object.keys(STAT_BY_NAME) as (keyof typeof STAT_BY_NAME)[];

/** A row's stats with a column prefix (`base`, `max`, `synth`). */
export const statsOf = (row: object, prefix: string): Record<StatKey, number> =>
  Object.fromEntries(
    STAT_KEYS.map((k) => [k, (row as Record<string, number>)[`${prefix}${STAT_COLUMN[k]}`] ?? 0]),
  ) as Record<StatKey, number>;

/** The stats a row adds (non-zero only), in stat order. */
export const statGains = (row: object, prefix: string) => {
  const s = statsOf(row, prefix);
  return STAT_KEYS.filter((k) => s[k]).map((key) => ({ key, value: s[key] }));
};
