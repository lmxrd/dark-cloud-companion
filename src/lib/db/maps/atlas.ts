// The app's own maps of the game, linked to each other: the world, and a map for each town that has
// one (`TOWN_MAPS`). They are shown by the Compendium's Map (`/compendium/map`, a page each); a
// player's own maps may lead to them (`{ map, atlas: true }`). A map's doors and shapes lead to others
// of these by id.
import type { MapRef } from "@/lib/maps/shapes";
import type { TownMap } from "./shapes";
import { TOWN_MAPS } from "./town-maps";
import { world } from "./world";

export type AtlasMap = {
  /** Its id, its page's address under `/compendium/map/`; the world's is `world`. */
  id: string;
  /** The map it lies in, for the breadcrumbs. */
  parent?: string;
  /** The town it is a map of, which names it. */
  town?: string;
  map: TownMap;
};

export const WORLD = "world";

/** The app's maps: the world first, then the towns' in the order of `TOWN_MAPS`. */
export const ATLAS: AtlasMap[] = [
  { id: WORLD, map: world },
  ...Object.entries(TOWN_MAPS).flatMap(([town, map]) =>
    map ? [{ id: town, parent: WORLD, town, map }] : [],
  ),
];

export const atlasMap = (id: string) => ATLAS.find((m) => m.id === id);

/** A map's page: the world's is the Map page itself. */
export const atlasHref = (id: string) =>
  id === WORLD ? "/compendium/map" : `/compendium/map/${encodeURIComponent(id)}`;

/** The pages of the app's maps by id, for a map's links (`mapLinks`); `atlas:` marks them for a player's map. */
export const atlasLinks = (prefix = "") =>
  Object.fromEntries(ATLAS.map((m) => [prefix + m.id, atlasHref(m.id)]));

/** Every map a door or a shape of one of the app's maps leads to, to check that it is there. */
export const atlasRefs = (m: AtlasMap): MapRef[] => [
  ...m.map.shapes.flatMap((s) => (s.to ? [s.to] : [])),
  ...(m.map.doors ?? []).flatMap((d) => (d.to ? [d.to] : [])),
];

/** The maps a map lies in, the world first, and the map itself last. */
export function atlasTrail(id: string): AtlasMap[] {
  const trail: AtlasMap[] = [];
  for (let m = atlasMap(id); m && !trail.includes(m); m = m.parent ? atlasMap(m.parent) : undefined)
    trail.unshift(m);
  return trail;
}
