// Where an item on the shopping list can be found instead of bought: the dungeons whose chests can
// hold it and its best chance from breaking boxes, pots and rocks. Worked out at build time from the
// floor detail (server only, as `data.ts`) and handed to the shopping list as a prop.
import { withBase } from "@/lib/app/base";
import { byId, names, throwableDropsOf, withChests } from "./data";
import { items } from "@/lib/gamedata/items";
import { dbHref } from "./routes";

export interface ItemFinds {
  /** The item's id (its page). */
  id: string;
  /** Dungeons whose chests can hold it and the best chance a chest, best first. */
  chests: [dungeonId: string, percent: number][];
  /** Its best chance from breaking boxes, pots and rocks, in percent. */
  breakable?: number;
}

export interface Finds {
  /** By item name (the shopping list's key): only items found one of these ways. */
  items: Record<string, ItemFinds>;
  /** The dungeons they name: name and page. */
  dungeons: Record<string, { name: string; href: string }>;
}

export function itemFinds(): Finds {
  const out: Record<string, ItemFinds> = {};
  const dungeons: Finds["dungeons"] = {};
  for (const i of items.items) {
    const best = new Map<string, number>();
    for (const c of withChests("item", i.id, i.sources).chests ?? []) {
      const d = byId.section.get(c.sectionId)?.dungeonId;
      if (d) best.set(d, Math.max(best.get(d) ?? 0, c.percent));
    }
    const drops = throwableDropsOf.get(i.id) ?? [];
    if (!best.size && !drops.length) continue;
    for (const d of best.keys())
      dungeons[d] ??= { name: names.dungeons[d] ?? d, href: withBase(dbHref("dungeon", d)) };
    out[i.name] = {
      id: i.id,
      chests: [...best].sort((a, b) => b[1] - a[1]).map(([d, p]) => [d, Math.round(p * 10) / 10]),
      ...(drops.length ? { breakable: Math.max(...drops.map((d) => d.chancePercent)) } : {}),
    };
  }
  return { items: out, dungeons };
}
