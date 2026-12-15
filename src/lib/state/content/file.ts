// The content file: guides, plans and collections to share (no progress), the only file the app
// imports and exports besides the profile file, which holds the same lists in each profile. A file
// of version 3 (guides of the old kind) is migrated when read.
import { freeTitle } from "@/lib/guide/edit/ops";
import { withMapIds } from "@/lib/maps/shapes";
import {
  ContentFile,
  contentFile,
  type Collection,
  type DrawnMap,
  type Guide,
  type Plan,
} from "@/lib/content/schemas";
import type { Profile } from "../profiles";
import { ContentFileV3 } from "../migrate/v3";
import { migrateGuide } from "../migrate/to-v4";

export { ContentFile, contentFile };

/** A content file read: version 4 as it is, version 3 migrated. Null when it is neither. */
export function readContentFile(data: unknown): ContentFile | null {
  const now = ContentFile.safeParse(data);
  if (now.success) return now.data;
  const old = ContentFileV3.safeParse(data);
  if (!old.success) return null;
  const guides: Guide[] = [];
  const plans: Plan[] = [];
  for (const g of old.data.guides) {
    const m = migrateGuide(g);
    if (m.plan) plans.push(m.plan);
    if (m.guide) guides.push(m.guide);
  }
  return contentFile({ guides, plans });
}

export interface MergeSummary {
  /** Guides, plans, collections and maps added as they are. */
  added: number;
  copied: number;
  skipped: number;
}

const sameContent = (a: unknown, b: unknown) => {
  const strip = (x: unknown) =>
    JSON.stringify(x, (k, v) => (k === "createdAt" || k === "updatedAt" ? undefined : v));
  return strip(a) === strip(b);
};

/**
 * Merges a content file into a profile. Same id and same content (of the same kind) is skipped;
 * an id taken by something else of the profile's (a guide, a plan, a collection or a map) is kept as a
 * copy under a fresh id and the next free number after its name (" (2)", " (3)", …), and its collections point at the copy. An id that is `reserved` (a
 * built-in plan's) is given a fresh one first. What is added is followed, switched
 * off: a collection's guides and plans with it, the others each on their own.
 */
export function mergeContent(
  p: Profile,
  file: ContentFile,
  makeId: (old: string) => string,
  reserved: (id: string) => boolean = () => false,
): { profile: Profile; summary: MergeSummary } {
  const summary: MergeSummary = { added: 0, copied: 0, skipped: 0 };
  const added = new Set<string>();
  // Every id the profile uses, whatever it names, and those given out here.
  const taken = new Set([
    ...p.guides.map((x) => x.id),
    ...p.plans.map((x) => x.id),
    ...p.collections.map((x) => x.id),
    ...p.maps.map((x) => x.id),
  ]);
  const fresh = (old: string) => {
    let id = makeId(old);
    while (taken.has(id)) id = makeId(old);
    taken.add(id);
    return id;
  };
  /** A copy's name: its own with the next number free among `out`'s, " (2)" first. */
  const numbered = (name: string, names: string[]) => freeTitle(name, names);
  const merge = <T extends Guide | Plan | DrawnMap>(
    list: T[],
    incoming: T[],
    renamed: Map<string, string>,
    key: T extends DrawnMap ? "name" : "title",
  ): T[] => {
    const out = [...list];
    const nameOf = (x: T) => (x as unknown as Record<string, string>)[key]!;
    for (const original of incoming) {
      if (reserved(original.id)) {
        const id = fresh(original.id);
        renamed.set(original.id, id);
        out.push({ ...original, id });
        added.add(id);
        summary.added++;
        continue;
      }
      const x = original;
      const same = list.find((y) => y.id === x.id);
      if (same && sameContent(same, x)) {
        summary.skipped++;
      } else if (!taken.has(x.id)) {
        taken.add(x.id);
        out.push(x);
        added.add(x.id);
        summary.added++;
      } else {
        const id = fresh(x.id);
        renamed.set(original.id, id);
        out.push({ ...x, id, [key]: numbered(nameOf(x), out.map(nameOf)) });
        added.add(id);
        summary.copied++;
      }
    }
    return out;
  };
  const guideIds = new Map<string, string>();
  const planIds = new Map<string, string>();
  const guides = merge(p.guides, file.guides ?? [], guideIds, "title");
  const plans = merge(p.plans, file.plans ?? [], planIds, "title");
  // Maps are not followed: they are only listed under Maps. Those added lead to each other by their
  // ids as added.
  const mapIds = new Map<string, string>();
  const maps = merge(p.maps, file.maps ?? [], mapIds, "name").map((m) =>
    added.has(m.id) && mapIds.size ? { ...m, map: withMapIds(m.map, mapIds) } : m,
  );
  const collections = [...p.collections];
  const addedCollections: string[] = [];
  for (const c of file.collections ?? []) {
    const moved: Collection = {
      ...c,
      guideIds: c.guideIds
        .map((id) => guideIds.get(id) ?? id)
        .filter((id) => guides.some((g) => g.id === id)),
      planIds: c.planIds
        .map((id) => planIds.get(id) ?? id)
        .filter((id) => plans.some((x) => x.id === id)),
    };
    const same = p.collections.find((x) => x.id === c.id);
    if (same && sameContent(same, moved)) {
      summary.skipped++;
      continue;
    }
    const clash = taken.has(c.id);
    const id = clash ? fresh(c.id) : c.id;
    taken.add(id);
    collections.push({
      ...moved,
      id,
      ...(clash
        ? {
            name: numbered(
              c.name,
              collections.map((x) => x.name),
            ),
          }
        : {}),
    });
    addedCollections.push(id);
    if (clash) summary.copied++;
    else summary.added++;
  }
  const held = new Set(
    collections
      .filter((c) => addedCollections.includes(c.id))
      .flatMap((c) => [...c.guideIds, ...c.planIds]),
  );
  const followed = [
    ...p.followed,
    ...addedCollections.map((id) => ({ kind: "collection" as const, id, on: false })),
    ...plans
      .filter((x) => added.has(x.id) && !held.has(x.id))
      .map((x) => ({ kind: "plan" as const, id: x.id, on: false })),
    ...guides
      .filter((x) => added.has(x.id) && !held.has(x.id))
      .map((x) => ({ kind: "guide" as const, id: x.id, on: false })),
  ];
  return { profile: { ...p, guides, plans, collections, maps, followed }, summary };
}

/**
 * The profile with guides and plans renamed (old id → new), their ticks, rows, collections and
 * shopping goals along with them. The same profile when there is nothing to rename.
 */
export function renameIds(p: Profile, renamed: Map<string, string>): Profile {
  if (!renamed.size) return p;
  const to = (id: string) => renamed.get(id) ?? id;
  const tick = (k: string) => {
    const m = /^([np]):([^:]+):(.*)$/.exec(k);
    return m && renamed.has(m[2]) ? `${m[1]}:${renamed.get(m[2])}:${m[3]}` : k;
  };
  return {
    ...p,
    guides: p.guides.map((g) => ({ ...g, id: to(g.id) })),
    plans: p.plans.map((g) => ({ ...g, id: to(g.id) })),
    collections: p.collections.map((c) => ({
      ...c,
      guideIds: c.guideIds.map(to),
      planIds: c.planIds.map(to),
    })),
    followed: p.followed.map((f) => (f.kind === "story" ? f : { ...f, id: to(f.id) })),
    checks: Object.fromEntries(
      Object.keys(p.checks).map((k) => [tick(k), true]),
    ) as Profile["checks"],
    shopping: {
      ...p.shopping,
      goals: p.shopping.goals.map((g) => (g.kind === "build" ? { ...g, planId: to(g.planId) } : g)),
    },
  };
}
