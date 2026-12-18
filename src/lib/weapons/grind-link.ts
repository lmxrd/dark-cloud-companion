// Where to grind's address: the weapon (`w`), its stats (`s`, in `STAT_KEYS` order, durability
// among them) and the furthest floor reached (`floor`), so that a weapon's stats anywhere in the app
// can open the tool set to them.
import { STAT_KEYS } from "./stat-keys";
import type { Stats } from "./schemas";

export const GRIND_PATH = "/tools/grind";

/** Stats as the address holds them: each in `STAT_KEYS` order, joined by dots. */
export const statsParam = (stats: Stats): string => STAT_KEYS.map((k) => stats[k] ?? 0).join(".");

/** The tool set to `weaponId` with `stats`, and `floor` as the furthest floor reached if given. */
export function grindHref(weaponId: string, stats: Stats, floor?: string): string {
  const q = new URLSearchParams({ w: weaponId, s: statsParam(stats) });
  if (floor) q.set("floor", floor);
  return `${GRIND_PATH}?${q}`;
}

/** Stats from the address's `s`, each at most the weapon's maximum; none when it doesn't read. */
export function parseStats(s: string, max: Stats): Stats | undefined {
  const parts = s.split(".");
  if (parts.length !== STAT_KEYS.length) return undefined;
  const out = {} as Stats;
  for (const [i, k] of STAT_KEYS.entries()) {
    const n = Number(parts[i]);
    if (!Number.isInteger(n) || n < 0) return undefined;
    out[k] = Math.min(n, max[k]);
  }
  return out;
}
