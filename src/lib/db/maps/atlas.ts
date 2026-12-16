// The app's own maps of the game, linked to each other: the world, each area on it (a town, `TOWN_MAPS`)
// and each area's local maps (its Georama area, `GEORAMA_AREAS`, and its dungeons, made from the game
// data, `dungeonMap`). They are shown by the Compendium's Map (`/compendium/map`, a page each); a
// player's own maps may lead to them (`{ map, atlas: true }`). A map's doors and shapes lead to others
// of these by id (`ids.ts`).
import { getTranslations } from "@/i18n";
import { core } from "@/lib/gamedata";
import { floorDetail } from "@/lib/db/data";
import type { MapRef } from "@/lib/maps/shapes";
import { dungeonMap } from "./dungeon-maps";
import { GEORAMA_AREAS } from "./georama-areas";
import { WORLD, dungeonMapId, georamaMapId } from "./ids";
import type { TownMap } from "./shapes";
import { TOWN_MAPS } from "./town-maps";
import { world } from "./world";

export { WORLD };

export type AtlasMap = {
  /** Its id, its page's address under `/compendium/map/`; the world's is `world`. */
  id: string;
  /** What it is a map of: the world, an area on it, or one of an area's local maps. */
  kind: "world" | "area" | "georama" | "dungeon";
  /** Its name, as its page and the breadcrumbs give it. */
  name: string;
  /** The map it lies in, for the breadcrumbs. */
  parent?: string;
  /** The town whose things it pins and links (an area's, or its Georama area's). */
  town?: string;
  /** The dungeon it is a map of. */
  dungeon?: string;
  map: TownMap;
};

const t = getTranslations();
const townName = (id: string) => core.towns.find((x) => x.id === id)?.name ?? id;

/** The area a dungeon is entered from: its town's, or the place of its name (the Moon Flower Palace). */
export const dungeonArea = (d: { id: string; townId?: string | null }) =>
  d.townId ?? (TOWN_MAPS[d.id] ? d.id : undefined);

const areas: AtlasMap[] = Object.entries(TOWN_MAPS).flatMap(([town, map]) =>
  map ? [{ id: town, kind: "area" as const, name: townName(town), parent: WORLD, town, map }] : [],
);
const georamaAreas: AtlasMap[] = Object.entries(GEORAMA_AREAS).flatMap(([town, map]) =>
  map
    ? [
        {
          id: georamaMapId(town),
          kind: "georama" as const,
          name: t("map.georamaOf", { town: townName(town) }),
          parent: town,
          town,
          map,
        },
      ]
    : [],
);
const dungeons: AtlasMap[] = core.dungeons.flatMap((d) => {
  const area = dungeonArea(d);
  if (!area || !TOWN_MAPS[area]) return [];
  const floors = core.sections.filter((s) => s.dungeonId === d.id);
  return [
    {
      id: dungeonMapId(d.id, area),
      kind: "dungeon" as const,
      name: d.id === area ? t("map.dungeonOf", { place: d.name }) : d.name,
      parent: area,
      dungeon: d.id,
      map: dungeonMap(
        d,
        area,
        floors,
        floors.flatMap((f) =>
          (floorDetail[f.id]?.exits ?? []).map((e) => ({
            from: f.id,
            to: e.toSectionId,
            type: e.type,
          })),
        ),
      ),
    },
  ];
});

/** The app's maps: the world first, then each area followed by its local maps. */
export const ATLAS: AtlasMap[] = [
  { id: WORLD, kind: "world", name: t("map.world"), map: world },
  ...areas.flatMap((a) => [
    a,
    ...georamaAreas.filter((m) => m.parent === a.id),
    ...dungeons.filter((m) => m.parent === a.id),
  ]),
];

export const atlasMap = (id: string) => ATLAS.find((m) => m.id === id);

/** A map's page: the world's is the Map page itself. */
export const atlasHref = (id: string) =>
  id === WORLD
    ? "/compendium/map"
    : `/compendium/map/${id.split("/").map(encodeURIComponent).join("/")}`;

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
