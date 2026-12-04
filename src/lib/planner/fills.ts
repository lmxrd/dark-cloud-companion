// Sharing a batch of synth items out over the copies of one side weapon in a step. The solver only
// chooses the batch; any split within each copy's SP and stat caps passes on at least what the
// model counted, so the split is free to be the one that is easiest to follow.
import { STAT_KEYS, type Stats } from "@/lib/schemas";

export interface FillItem {
  name: string;
  /** Units of the item in the batch. */
  count: number;
  /** Stat points one unit adds. */
  gains: Partial<Stats>;
}

interface Copy {
  sp: number;
  room: Stats;
  items: Map<string, number>;
}

const fresh = (copies: number, sp: number, room: Stats): Copy[] =>
  Array.from({ length: copies }, () => ({ sp, room: { ...room }, items: new Map() }));

/** How many units of an item a copy still takes: its SP left, and its room under each stat cap. */
function fits(copy: Copy, gains: Partial<Stats>): number {
  let n = copy.sp;
  for (const k of STAT_KEYS) {
    const g = gains[k] ?? 0;
    if (g > 0) n = Math.min(n, Math.floor(copy.room[k] / g));
  }
  return Math.max(0, n);
}

function put(copy: Copy, it: FillItem, n: number) {
  copy.sp -= n;
  for (const k of STAT_KEYS) copy.room[k] -= (it.gains[k] ?? 0) * n;
  copy.items.set(it.name, (copy.items.get(it.name) ?? 0) + n);
}

const roomiest = (cs: Copy[]) => [...cs].sort((a, b) => b.sp - a.sp);

/**
 * Every copy the same share of every item, the odd units to the copies with the most SP left. It
 * fits whenever the batch does (the model allows a copy whole items under each cap), so it is what
 * the tidy split falls back on.
 */
function even(copies: number, sp: number, room: Stats, items: FillItem[]): Copy[] {
  const all = fresh(copies, sp, room);
  for (const it of [...items].sort((a, b) => b.count - a.count)) {
    const each = Math.floor(it.count / copies);
    if (each > 0) for (const c of all) put(c, it, each);
    for (let left = it.count - each * copies; left > 0; left--) {
      const takes = roomiest(all.filter((c) => fits(c, it.gains) > 0));
      put(takes[0] ?? roomiest(all)[0], it, 1);
    }
  }
  return all;
}

/**
 * The split a person would make: each item goes in as far as one side weapon takes it (its SP and
 * its stat caps), copy after copy, so the copies come out full of a few materials and often
 * identical, and what is left of every item gathers in one last copy. Nothing is spread thin.
 *
 * Full helpings go to the roomiest copy that doesn't hold the item yet (the last copy is kept for
 * the leftovers and takes a helping only when the others are full). A copy still empty then takes
 * the biggest leftover on its own: "16 Glass Material" is a sphere, not a crumb. The other
 * leftovers go whole to the last copy, or whole to the roomiest other one, and are divided only
 * when no copy takes them whole.
 *
 * Returns undefined when that leaves units no copy can hold under its caps.
 */
function tidy(copies: number, sp: number, room: Stats, items: FillItem[]): Copy[] | undefined {
  const all = fresh(copies, sp, room);
  const rest = all[copies - 1];
  const clean = all.slice(0, -1);
  // A full helping: as much of the item as one empty copy takes.
  const empty = fresh(1, sp, room)[0];
  const helping = new Map(items.map((it) => [it.name, fits(empty, it.gains)]));
  const left = new Map(items.map((it) => [it.name, it.count]));
  const biggestLeft = () =>
    items
      .filter((it) => left.get(it.name)! > 0)
      .sort((a, b) => left.get(b.name)! - left.get(a.name)!);

  for (const it of [...items].sort((a, b) => helping.get(b.name)! - helping.get(a.name)!)) {
    const full = helping.get(it.name)!;
    if (full <= 0) continue;
    while (left.get(it.name)! >= full) {
      const takes = (c: Copy) => !c.items.has(it.name) && fits(c, it.gains) >= full;
      const home = roomiest(clean.filter(takes))[0] ?? (takes(rest) ? rest : undefined);
      if (!home) break;
      put(home, it, full);
      left.set(it.name, left.get(it.name)! - full);
    }
  }
  for (const c of clean.filter((c) => c.items.size === 0)) {
    const [it, ...others] = biggestLeft();
    if (!it || !others.length) break;
    const n = left.get(it.name)!;
    if (fits(c, it.gains) < n) continue;
    const elsewhere = all.filter((o) => o !== c).reduce((sum, o) => sum + o.sp, 0);
    if (others.reduce((sum, o) => sum + left.get(o.name)!, 0) > elsewhere) break;
    put(c, it, n);
    left.set(it.name, 0);
  }
  for (const it of biggestLeft()) {
    let n = left.get(it.name)!;
    const order = [rest, ...roomiest(clean)];
    const whole = order.find((c) => fits(c, it.gains) >= n);
    for (const c of whole ? [whole] : order) {
      const take = Math.min(n, fits(c, it.gains));
      if (take > 0) {
        put(c, it, take);
        n -= take;
      }
    }
    if (n > 0) return undefined;
  }
  // Fullest first, the leftovers' copy last: identical copies end up next to each other.
  return [...clean.sort((a, b) => a.sp - b.sp), rest];
}

/**
 * Splits `items` over `copies` identical side weapons with `sp` SP and `room` under each stat cap:
 * one material as far as a copy takes it and the leftovers in one last copy (see `tidy`), or, where
 * that would push an item over a cap, every copy the same share.
 */
export function packFills(
  copies: number,
  sp: number,
  room: Stats,
  items: FillItem[],
): Map<string, number>[] {
  if (copies <= 0) return [];
  const used = items.filter((it) => it.count > 0);
  return (tidy(copies, sp, room, used) ?? even(copies, sp, room, used)).map((c) => c.items);
}
