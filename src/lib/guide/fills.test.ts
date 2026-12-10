import { describe, expect, test } from "vitest";
import { STAT_KEYS, type StatKey, type Stats } from "@/lib/schemas";
import { SPECTRUMIZE_KEEP, sphereFromWeapon } from "@/lib/weapons/mechanics";
import { ACROSS_ORDERS, packAcross, packFills, type FillItem } from "./fills";

const stats = (v: Partial<Stats> = {}): Stats =>
  ({ ...Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), ...v }) as Stats;
const item = (name: string, stat: StatKey, count: number, gain = 2): FillItem => ({
  name,
  count,
  gains: { [stat]: gain },
});
const text = (fills: Map<string, number>[]) =>
  fills.map((f) =>
    [...f]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([n, c]) => `${c} ${n}`)
      .join(", "),
  );

describe("packFills", () => {
  test("one material as far as it goes, the rest in one copy", () => {
    // Four Moon Armlets +5 (22 SP, no cap in the way).
    const open = stats({ fl: 125, ch: 26, li: 130, cy: 125, sm: 125, ex: 125, be: 125, sc: 65 });
    const fills = packFills(4, 22, open, [
      item("Gunpowder", "fl", 50),
      item("Scrap of Metal", "li", 30),
      item("Bundle of Hay", "cy", 4),
      item("Flour", "ex", 2),
    ]);
    expect(text(fills)).toEqual([
      "22 Gunpowder",
      "22 Gunpowder",
      "22 Scrap of Metal",
      "8 Scrap of Metal, 6 Gunpowder, 4 Bundle of Hay, 2 Flour",
    ]);
  });

  test("under stat caps a copy takes each material to its limit; the leftovers gather", () => {
    // Three True Battle Wrenches +5: 33 SP, stats cap at 19 (9 of an item; 8 Gunpowder, 7 Rolling Log).
    const wrench = stats({ fl: 17, ch: 19, li: 19, cy: 19, sm: 14, ex: 19, be: 19, sc: 19 });
    const fills = packFills(3, 33, wrench, [
      item("Rolling Log", "sm", 21),
      item("Flour", "ex", 18),
      item("Gunpowder", "fl", 12),
      item("Glass Material", "ch", 9),
      item("Antidote Drink", "sc", 5),
      item("Bundle of Hay", "cy", 3),
      item("Sturdy Cloth", "be", 2),
    ]);
    expect(text(fills)).toEqual([
      "9 Flour, 9 Glass Material, 7 Rolling Log",
      "9 Flour, 8 Gunpowder, 7 Rolling Log",
      "7 Rolling Log, 5 Antidote Drink, 4 Gunpowder, 3 Bundle of Hay, 2 Sturdy Cloth",
    ]);
  });

  test("a material that doesn't fill a copy still gets one of its own before the crumbs gather", () => {
    // Two Poison Wrenches +5 (27 SP) on the last step of LEGEND.
    const open = stats({ fl: 120, ch: 120, li: 120, cy: 120, sm: 120, ex: 120, be: 120, sc: 120 });
    const fills = packFills(2, 27, open, [
      item("Glass Material", "ch", 16),
      item("Gunpowder", "fl", 4),
      item("Scrap of Metal", "li", 4),
      item("Sturdy Cloth", "be", 4),
      item("Bundle of Hay", "cy", 4),
      item("Flour", "ex", 4),
      item("Antidote Drink", "sc", 1),
      item("Rolling Log", "sm", 1),
    ]);
    expect(text(fills)).toEqual([
      "16 Glass Material",
      "4 Bundle of Hay, 4 Flour, 4 Gunpowder, 4 Scrap of Metal, 4 Sturdy Cloth, 1 Antidote Drink, 1 Rolling Log",
    ]);
  });

  test("where gathering would push an item over a cap, every copy gets the same share", () => {
    // Two copies of 10 SP that hold 5 of A each: 10 A and 10 B only fit as 5 + 5 in both.
    const fills = packFills(2, 10, stats({ fl: 10, ch: 40 }), [
      item("A", "fl", 10),
      item("B", "ch", 10),
    ]);
    expect(text(fills)).toEqual(["5 A, 5 B", "5 A, 5 B"]);
  });

  test("no copies, or nothing to share out", () => {
    expect(packFills(0, 20, stats({ fl: 40 }), [item("A", "fl", 4)])).toEqual([]);
    expect(text(packFills(2, 20, stats({ fl: 40 }), [item("A", "fl", 0)]))).toEqual(["", ""]);
  });
});

/** A small repeatable random number generator (mulberry32). */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("packFills against the game's rules", () => {
  const keys = STAT_KEYS.filter((k) => k !== "at");

  test("any batch the model allows is shared out whole, within SP and caps, and passes on what the model counted", () => {
    const rnd = random(20261204);
    const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
    for (let n = 0; n < 400; n++) {
      const copies = int(1, 5);
      const sp = int(8, 35);
      const base = stats(Object.fromEntries(keys.map((k) => [k, int(0, 20)])));
      const max = stats(Object.fromEntries(keys.map((k) => [k, base[k] + int(0, 45)])));
      // What the model allows: per item whole units under the cap in every copy, and the copies' SP.
      const gain = rnd() < 0.2 ? 3 : 2;
      let spLeft = copies * sp;
      const items: FillItem[] = [];
      for (const k of keys) {
        const most = Math.min(spLeft, copies * Math.floor((max[k] - base[k]) / gain));
        const count = rnd() < 0.3 ? 0 : int(0, most);
        spLeft -= count;
        items.push(item(k, k, count, gain));
      }
      const room = stats(Object.fromEntries(keys.map((k) => [k, max[k] - base[k]])));
      const fills = packFills(copies, sp, room, items);
      const where = `case ${n}: ${copies} × ${sp} SP, ${JSON.stringify(items.map((i) => i.count))}`;

      expect(fills, where).toHaveLength(copies);
      for (const k of keys) {
        const it = items.find((i) => i.name === k)!;
        const held = fills.map((f) => f.get(k) ?? 0);
        // Nothing lost, nothing over a cap (the simulator would cut it).
        expect(
          held.reduce((a, b) => a + b, 0),
          where,
        ).toBe(it.count);
        for (const x of held) expect(base[k] + gain * x, where).toBeLessThanOrEqual(max[k]);
        // What the spheres pass on, by the game's own rule, against the model's count for the
        // batch: t ≤ 0.6·(points added) + (r − 0.8)·copies + 0.8 on top of the empty spheres'.
        const passed = held
          .map(
            (x) =>
              sphereFromWeapon(
                {
                  weaponId: "x",
                  level: 5,
                  abs: 0,
                  stats: { ...base, [k]: base[k] + gain * x },
                  du: 0,
                  sp: 0,
                  abilities: [],
                },
                Infinity,
              ).gains[k]!,
          )
          .reduce((a, b) => a + b, 0);
        const kept = SPECTRUMIZE_KEEP * base[k];
        const r = Math.round((kept - Math.floor(kept)) * 5) / 5;
        const counted =
          copies * Math.floor(kept) +
          Math.floor(SPECTRUMIZE_KEEP * gain * it.count + (r - 0.8) * copies + 0.8 + 1e-9);
        expect(passed, where).toBeGreaterThanOrEqual(counted);
      }
      for (const f of fills)
        expect(
          [...f.values()].reduce((a, b) => a + b, 0),
          where,
        ).toBeLessThanOrEqual(sp);
    }
  });
});

describe("sharing out a batch", () => {
  // Three copies with 20 SP whose Flame cap takes 6 Gunpowder each: 17 Gunpowder can't gather
  // one copy at a time and leave a remainder that fits, so every copy gets the same share.
  const capped = stats({ fl: 12, li: 100, cy: 100 });
  const batch = [
    item("Gunpowder", "fl", 17),
    item("Scrap of Metal", "li", 25),
    item("Bundle of Hay", "cy", 7),
  ];

  test("is the same whatever order the batch comes in", () => {
    const a = text(packFills(3, 20, capped, batch));
    const b = text(packFills(3, 20, capped, [...batch].reverse()));
    expect(b).toEqual(a);
  });
});

describe("packAcross", () => {
  const holders = [
    { sp: 18, room: stats({ fl: 16, li: 16, cy: 16, ex: 100 }) },
    { sp: 30, room: stats({ fl: 100, li: 100, cy: 100, ex: 100 }) },
  ];
  const items = [
    item("Gunpowder", "fl", 12),
    item("Scrap of Metal", "li", 12),
    item("Bundle of Hay", "cy", 8),
    item("Flour", "ex", 10),
  ];

  test("puts each material whole into one side weapon where it can", () => {
    const fills = packAcross(holders, items)!;
    // Every unit is placed, within each side weapon's SP and caps.
    for (const it of items)
      expect(
        fills.reduce((n, f) => n + (f.get(it.name) ?? 0), 0),
        it.name,
      ).toBe(it.count);
    fills.forEach((f, i) => {
      expect([...f.values()].reduce((n, c) => n + c, 0)).toBeLessThanOrEqual(holders[i].sp);
      for (const it of items)
        for (const [k, g] of Object.entries(it.gains))
          expect((f.get(it.name) ?? 0) * g).toBeLessThanOrEqual(holders[i].room[k as StatKey]);
    });
    // No material is in both side weapons unless a cap or the SP forces it: here none is.
    for (const it of items) expect(fills.filter((f) => f.has(it.name)).length, it.name).toBe(1);
  });

  test("an order either shares out the whole batch or says it can't", () => {
    const done = ACROSS_ORDERS.flatMap((order) => packAcross(holders, items, order) ?? []);
    // (Putting whole items in the roomiest side weapon first leaves no room under the small one's caps.)
    expect(done.length).toBeGreaterThan(0);
    expect(done.length % holders.length).toBe(0);
    const units = done.reduce((n, f) => n + [...f.values()].reduce((a, c) => a + c, 0), 0);
    expect(units).toBe((done.length / holders.length) * 42);
    expect(packAcross(holders, [item("Gunpowder", "fl", 200)])).toBeUndefined();
  });
});
