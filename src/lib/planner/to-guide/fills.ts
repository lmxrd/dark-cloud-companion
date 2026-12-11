// Sharing a batch of synth items out over the copies of one side weapon in a step. A plan only
// chooses the batch; any split within each copy's SP and stat caps passes on at least what the
// model counted, so the split is free to be the one that is easiest to follow.
import { STAT_KEYS } from "@/lib/game/weapons/stat-keys";
import type { Stats } from "@/lib/game/weapons/schemas";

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

/** Most first, then by name: the same batch is always shared out the same way, whatever its order. */
const byCount = (count: (it: FillItem) => number) => (a: FillItem, b: FillItem) =>
  count(b) - count(a) || a.name.localeCompare(b.name);

/**
 * Every copy the same share of every item, and the odd units together in the last copy as far as
 * it takes them (then in the copies with the most SP left): identical copies and one with a little
 * more, not copies that each differ by a unit. It fits whenever the batch does (the model allows a
 * copy whole items under each cap), so it is what the tidy split falls back on.
 */
function even(copies: number, sp: number, room: Stats, items: FillItem[]): Copy[] {
  const all = fresh(copies, sp, room);
  const rest = all[copies - 1];
  const odd: FillItem[] = [];
  for (const it of [...items].sort(byCount((x) => x.count))) {
    const each = Math.floor(it.count / copies);
    if (each > 0) for (const c of all) put(c, it, each);
    if (it.count > each * copies) odd.push({ ...it, count: it.count - each * copies });
  }
  for (const it of odd)
    for (let left = it.count; left > 0; left--) {
      const takes =
        fits(rest, it.gains) > 0 ? rest : roomiest(all.filter((c) => fits(c, it.gains) > 0))[0];
      put(takes ?? roomiest(all)[0], it, 1);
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
    items.filter((it) => left.get(it.name)! > 0).sort(byCount((it) => left.get(it.name)!));

  for (const it of [...items].sort(byCount((x) => helping.get(x.name)!))) {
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

/** A side weapon to fill: its SP, and its room under each stat cap. */
interface Holder {
  sp: number;
  room: Stats;
}

/** A way of sharing out over different side weapons: which items first, and which holder gets a whole item. */
export interface AcrossOrder {
  /** The items with most units first, or with fewest. */
  items: "most" | "fewest";
  /** A whole item into the smallest side weapon that takes it, or the roomiest. */
  whole: "tight" | "roomy";
}
export const ACROSS_ORDERS: AcrossOrder[] = [
  { items: "most", whole: "tight" },
  { items: "most", whole: "roomy" },
  { items: "fewest", whole: "tight" },
  { items: "fewest", whole: "roomy" },
];

/**
 * Shares `items` out over side weapons that are not copies of each other, each with its own SP
 * and room: each item goes whole into one side weapon that takes all of it, or else as far as the
 * one that takes most of it does. So a side weapon holds few materials, not a little of each.
 * `order` picks one of a few ways of doing that (see `AcrossOrder`): they round differently, and
 * the caller keeps one the simulator accepts. Returns undefined when units are left that none can
 * hold.
 */
export function packAcross(
  holders: Holder[],
  items: FillItem[],
  order: AcrossOrder = ACROSS_ORDERS[0],
): Map<string, number>[] | undefined {
  const all: Copy[] = holders.map((h) => ({ sp: h.sp, room: { ...h.room }, items: new Map() }));
  const sorted = items.filter((x) => x.count > 0).sort(byCount((x) => x.count));
  for (const it of order.items === "most" ? sorted : sorted.reverse()) {
    let left = it.count;
    while (left > 0) {
      const takes = all.filter((c) => fits(c, it.gains) > 0);
      if (!takes.length) return undefined;
      const whole = takes
        .filter((c) => fits(c, it.gains) >= left)
        .sort(
          (a, b) =>
            (order.whole === "tight" ? a.sp - b.sp : b.sp - a.sp) || a.items.size - b.items.size,
        )[0];
      const home =
        whole ?? takes.sort((a, b) => fits(b, it.gains) - fits(a, it.gains) || b.sp - a.sp)[0];
      const n = Math.min(left, fits(home, it.gains));
      put(home, it, n);
      left -= n;
    }
  }
  return all.map((c) => c.items);
}
