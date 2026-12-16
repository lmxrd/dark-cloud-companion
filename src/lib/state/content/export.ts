// What an Export button writes: a content file with the guide, plan, collection or map it is on (a
// collection with its guides and plans), or everything of the profile's own.
import { contentFile, type ContentFile, type Plan } from "@/lib/content/schemas";
import { viewToGuide } from "@/lib/content/guide-view";
import { isWorkStep, viewToPlan } from "@/lib/content/plan-view";
import type { Guide as View } from "@/lib/guide/types";
import type { Profile } from "../profiles";
import { mapsLedTo } from "@/lib/maps/shapes";

type Own = Pick<Profile, "guides" | "plans" | "collections"> & Partial<Pick<Profile, "maps">>;

/** Everything of the profile's own: its guides, plans, collections and maps. */
export const allContent = (p: Own): ContentFile =>
  contentFile({ guides: p.guides, plans: p.plans, collections: p.collections, maps: p.maps });

/** One of the profile's maps, with the maps of the profile's it leads to, and those they lead to. */
export function mapContent(p: Own, mapId: string): ContentFile | undefined {
  const all = p.maps ?? [];
  const m = all.find((x) => x.id === mapId);
  if (!m) return undefined;
  const maps = [m];
  for (let i = 0; i < maps.length; i++)
    for (const id of mapsLedTo(maps[i]!.map)) {
      const next = all.find((x) => x.id === id);
      if (next && !maps.includes(next)) maps.push(next);
    }
  return contentFile({ maps });
}

/** A collection with the guides and plans it holds. */
export function collectionContent(p: Own, collectionId: string): ContentFile | undefined {
  const c = p.collections.find((x) => x.id === collectionId);
  if (!c) return undefined;
  return contentFile({
    guides: p.guides.filter((g) => c.guideIds.includes(g.id)),
    plans: p.plans.filter((x) => c.planIds.includes(x.id)),
    collections: [c],
  });
}

/**
 * The guide or plan shown as `v`: as stored when it is the profile's own or a built-in plan
 * (`builtin`), else (a guide being edited, not saved yet) as it would be saved.
 */
export function viewContent(
  p: Own,
  v: View,
  builtin: (id: string) => Plan | undefined = () => undefined,
): ContentFile {
  const guide = p.guides.find((g) => g.id === v.id);
  if (guide) return contentFile({ guides: [guide] });
  const plan = p.plans.find((x) => x.id === v.id) ?? builtin(v.id);
  if (plan) return contentFile({ plans: [plan] });
  const asPlan = v.steps.some(isWorkStep) ? viewToPlan(v) : undefined;
  return asPlan
    ? contentFile({ plans: [asPlan] })
    : contentFile({ guides: [viewToGuide(v).guide] });
}
