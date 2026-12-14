// A profile's own guides, plans and collections as the app shows them: each guide and plan seen as
// a shown guide (guide/types.ts), in the order the profile follows them (`profile.followed`), the
// plans of a collection that fits them to the story placed by its settings (never stored placed).
import { MAIN_GUIDE_ID, type Guide as View } from "@/lib/guide/types";
import type { Profile } from "@/lib/state/profiles";
import { guideView } from "./guide-view";
import { planView } from "./plan-view";
import type { Collection, Followed, Guide, Plan } from "./schemas";

/** Places the plans of a `fit` collection (set by the module that can, see `setFitter`). */
export type Fitter = (
  plans: View[],
  combine: Extract<Collection["combine"], { mode: "fit" }>,
) => View[];

let fitter: Fitter | undefined;
/**
 * Sets how a `fit` collection's plans are placed (`plans/combine/fit.ts`). Until it is set they
 * are shown as they are: the fitting needs the simulator, which pages without plans don't load.
 */
export function setFitter(f: Fitter) {
  fitter = f;
  fitted.clear();
}

const fitted = new Map<string, View[]>();
function fitCollection(c: Collection, plans: Plan[], views: View[]): View[] {
  if (c.combine.mode !== "fit" || !fitter || !views.length) return views;
  const key = JSON.stringify([c.combine, plans]);
  let out = fitted.get(key);
  if (!out) {
    out = fitter(views, c.combine);
    if (fitted.size > 20) fitted.clear();
    fitted.set(key, out);
  }
  return out;
}

/** One row of the profile's followed list, with what it holds as shown guides. */
export type OwnRow =
  | { kind: "story"; on: boolean }
  | { kind: "guide" | "plan"; on: boolean; view: View }
  | { kind: "collection"; on: boolean; collection: Collection; views: View[] };

interface Indexed {
  guides: Map<string, Guide>;
  plans: Map<string, Plan>;
}

const byId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));

function collectionViews(p: Indexed, c: Collection): View[] {
  const ref = { id: c.id, name: c.name };
  const plans = c.planIds.flatMap((id) => (p.plans.has(id) ? [p.plans.get(id)!] : []));
  const planViews = fitCollection(
    c,
    plans,
    plans.map((x) => planView(x)),
  ).map((v) => ({ ...v, collection: ref }));
  const guideViews = c.guideIds.flatMap((id) =>
    p.guides.has(id) ? [{ ...guideView(p.guides.get(id)!), collection: ref }] : [],
  );
  return [...planViews, ...guideViews];
}

/**
 * The rows the profile follows, in its order. A guide or plan of its own that no row names (and no
 * collection holds) is added at the end, switched off, so nothing it has is ever out of sight.
 */
export function ownRows(
  p: Pick<Profile, "guides" | "plans" | "collections" | "followed">,
): OwnRow[] {
  const idx: Indexed = { guides: byId(p.guides), plans: byId(p.plans) };
  const collections = byId(p.collections);
  const seen = new Set<string>();
  const rows: OwnRow[] = [];
  for (const f of p.followed) {
    if (f.kind === "story") {
      if (rows.some((r) => r.kind === "story")) continue;
      rows.push({ kind: "story", on: f.on });
      continue;
    }
    const key = `${f.kind}:${f.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (f.kind === "collection") {
      const c = collections.get(f.id);
      if (c)
        rows.push({ kind: "collection", on: f.on, collection: c, views: collectionViews(idx, c) });
    } else if (f.kind === "guide") {
      const g = idx.guides.get(f.id);
      if (g) rows.push({ kind: "guide", on: f.on, view: guideView(g) });
    } else {
      const x = idx.plans.get(f.id);
      if (x) rows.push({ kind: "plan", on: f.on, view: planView(x) });
    }
  }
  if (!rows.some((r) => r.kind === "story")) rows.unshift({ kind: "story", on: true });
  for (const c of p.collections)
    if (!seen.has(`collection:${c.id}`))
      rows.push({ kind: "collection", on: false, collection: c, views: collectionViews(idx, c) });
  const held = new Set(p.collections.flatMap((c) => [...c.guideIds, ...c.planIds]));
  for (const x of p.plans)
    if (!seen.has(`plan:${x.id}`) && !held.has(x.id))
      rows.push({ kind: "plan", on: false, view: planView(x) });
  for (const g of p.guides)
    if (!seen.has(`guide:${g.id}`) && !held.has(g.id))
      rows.push({ kind: "guide", on: false, view: guideView(g) });
  return rows;
}

const rowViews = (r: OwnRow): View[] =>
  r.kind === "story" ? [] : r.kind === "collection" ? r.views : [r.view];

/**
 * Every guide and plan of the profile's own as shown, once each, in the order followed: a plan in a
 * collection as that collection places it (the first one that holds it).
 */
export function ownViews(p: Parameters<typeof ownRows>[0]): View[] {
  const seen = new Set<string>();
  return ownRows(p)
    .flatMap(rowViews)
    .filter((v) => !seen.has(v.id) && !!seen.add(v.id));
}

/**
 * The ids of what is switched on, in the order followed: the story as `MAIN_GUIDE_ID`, then the
 * guides and plans, a collection's in its own order.
 */
export function activeIds(p: Parameters<typeof ownRows>[0]): string[] {
  const out: string[] = [];
  for (const r of ownRows(p)) {
    if (!r.on) continue;
    if (r.kind === "story") out.push(MAIN_GUIDE_ID);
    else for (const v of rowViews(r)) if (!out.includes(v.id)) out.push(v.id);
  }
  return out;
}

/** The followed row that switches `id` (a guide, plan or collection id, or `MAIN_GUIDE_ID`). */
export function followedOf(
  p: Pick<Profile, "followed" | "collections">,
  id: string,
): Followed | undefined {
  if (id === MAIN_GUIDE_ID) return p.followed.find((f) => f.kind === "story");
  return (
    p.followed.find((f) => f.kind !== "story" && f.id === id) ??
    p.followed.find(
      (f) =>
        f.kind === "collection" &&
        p.collections.some(
          (c) => c.id === f.id && (c.planIds.includes(id) || c.guideIds.includes(id)),
        ),
    )
  );
}
