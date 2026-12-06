// The order of a profile's guides, as My guides lists them and as the dashboard shows the
// switched-on ones: which guides are on (`profile.activeGuides`) says nothing about order.
// The profile's own guides are in the order of `profile.guides`, the plans of a combined plan (a
// collection) kept together where the first of them is. The main walkthrough is not one of them:
// `profile.walkthroughAfter` names the guides listed before it (none: it is first).
import { MAIN_GUIDE_ID, type Guide } from "./types";

/** One entry of the profile's own guides: a guide of its own, or a collection with its plans. */
export interface GuideUnit {
  collection?: NonNullable<Guide["collection"]>;
  guides: Guide[];
}

/** One entry of My guides: the main walkthrough, or one of the profile's own. */
export type GuideEntry = GuideUnit | typeof MAIN_GUIDE_ID;

/** The part of a profile that holds the order. */
export interface GuideOrder {
  guides: Guide[];
  walkthroughAfter?: string[];
}

export function guideUnits(guides: Guide[]): GuideUnit[] {
  const units: GuideUnit[] = [];
  const collections = new Map<string, GuideUnit>();
  for (const g of guides) {
    if (!g.collection) {
      units.push({ guides: [g] });
      continue;
    }
    let unit = collections.get(g.collection.id);
    if (!unit) {
      unit = { collection: g.collection, guides: [] };
      collections.set(g.collection.id, unit);
      units.push(unit);
    }
    unit.guides.push(g);
  }
  return units;
}

/**
 * The entries of My guides in order. The walkthrough comes after the last entry that holds a
 * guide named in `walkthroughAfter`: ids of guides that are gone are ignored, and a guide added
 * later is listed after it, so deleting and adding guides never moves it past one that is left.
 */
export function guideEntries({ guides, walkthroughAfter = [] }: GuideOrder): GuideEntry[] {
  const units = guideUnits(guides);
  const before = new Set(walkthroughAfter);
  const at = units.findLastIndex((u) => u.guides.some((g) => before.has(g.id))) + 1;
  return [...units.slice(0, at), MAIN_GUIDE_ID, ...units.slice(at)];
}

/** The ids of the switched-on guides in the order the dashboard shows them in. */
export function activeOrder(order: GuideOrder, active: readonly string[]): string[] {
  const on = new Set(active);
  return guideEntries(order)
    .flatMap((e) => (e === MAIN_GUIDE_ID ? [e] : e.guides.map((g) => g.id)))
    .filter((id) => on.has(id));
}

function swapped<T>(xs: T[], at: number, by: -1 | 1): T[] | undefined {
  const to = at + by;
  if (at < 0 || to < 0 || to >= xs.length) return undefined;
  const next = [...xs];
  [next[at], next[to]] = [next[to], next[at]];
  return next;
}

/** The order with the entry at `at` moved a place; the same object when it can't move. */
function movedEntry(order: GuideOrder, at: number, by: -1 | 1): GuideOrder {
  const entries = swapped(guideEntries(order), at, by);
  if (!entries) return order;
  const main = entries.indexOf(MAIN_GUIDE_ID);
  const own = (es: GuideEntry[]) => es.flatMap((e) => (e === MAIN_GUIDE_ID ? [] : e.guides));
  return {
    guides: own(entries),
    walkthroughAfter: own(entries.slice(0, main)).map((g) => g.id),
  };
}

/**
 * The order with a guide moved a place up (-1) or down (1): the main walkthrough or a guide of
 * its own among the entries of My guides, a plan of a collection among that collection's plans.
 * The same object when it is already first or last, or not there.
 */
export function movedGuide(order: GuideOrder, id: string, by: -1 | 1): GuideOrder {
  const entries = guideEntries(order);
  const at = entries.findIndex((e) =>
    e === MAIN_GUIDE_ID ? id === MAIN_GUIDE_ID : e.guides.some((g) => g.id === id),
  );
  const entry = entries[at];
  if (!entry) return order;
  if (entry === MAIN_GUIDE_ID || !entry.collection) return movedEntry(order, at, by);
  const inside = swapped(
    entry.guides,
    entry.guides.findIndex((g) => g.id === id),
    by,
  );
  if (!inside) return order;
  return {
    guides: guideUnits(order.guides).flatMap((u) =>
      u.collection?.id === entry.collection!.id ? inside : u.guides,
    ),
    walkthroughAfter: order.walkthroughAfter,
  };
}

/** The order with a whole collection moved a place up or down among the entries of My guides. */
export function movedCollection(order: GuideOrder, collectionId: string, by: -1 | 1): GuideOrder {
  const at = guideEntries(order).findIndex(
    (e) => e !== MAIN_GUIDE_ID && e.collection?.id === collectionId,
  );
  return at < 0 ? order : movedEntry(order, at, by);
}
