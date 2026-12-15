// What the Maps pages are given at build time (they load no game data of their own): the towns, in
// story order by area as on Places; the things each town's map can pin and its Georama parts a stamp
// can stand for; and the maps the app has drawn, to start a new one from. Reads `db/data.ts`, so only
// pages use it, never an island.
import { core } from "@/lib/db/data";
import { placesByArea, townPinThings, townStampThings } from "@/lib/db/places";
import { partStamp } from "@/lib/db/maps/shapes";
import { GEORAMA_LAYOUTS, TOWN_MAPS } from "@/lib/db/maps/town-maps";
import { constName } from "@/lib/maps/export";
import type {
  EditorPlace,
  EditorPreset,
  PinChoice,
  StampChoice,
} from "@/components/maps/MapEditor";

/** The towns maps can be drawn of, a town of the present and its futures under its area. */
export const mapPlaces = (): EditorPlace[] =>
  placesByArea().flatMap((area) =>
    area.places
      .filter((p) => p.kind !== "dungeon")
      .map((p) => ({ id: p.id, name: p.name, group: area.name })),
  );

/** The things of each town a pin can be the spot of, by town id. */
export const mapPinChoices = (): Record<string, PinChoice[]> =>
  Object.fromEntries(
    core.towns.map((x) => [
      x.id,
      townPinThings(x.id).map((c): PinChoice => {
        const choice: PinChoice & { href?: string } = { ...c };
        delete choice.href;
        return choice;
      }),
    ]),
  );

/** The Georama parts of each town a stamp can stand for, by town id, each with its stamp. */
export const mapStampChoices = (): Record<string, StampChoice[]> =>
  Object.fromEntries(
    core.towns.map((x) => [
      x.id,
      townStampThings(x.id).map(({ kind, id, name, category }) => ({
        kind,
        id,
        name,
        stamp: partStamp(name, category),
      })),
    ]),
  );

/** The maps the app has drawn, a town's map and its Georama layout, to start a new map from. */
export function mapPresets(layoutName: string): EditorPreset[] {
  const places = mapPlaces();
  const townName = (id: string) => core.towns.find((x) => x.id === id)?.name ?? id;
  const order = (id: string) => places.findIndex((p) => p.id === id);
  return [
    ...Object.entries(TOWN_MAPS).map(([id, map]) => ({
      id: constName(id),
      name: townName(id),
      place: id,
      map: map!,
    })),
    ...Object.entries(GEORAMA_LAYOUTS).map(([id, map]) => ({
      id: `${constName(id)}Georama`,
      name: `${townName(id)} · ${layoutName}`,
      place: id,
      map: { ...map!, pins: [] },
      withoutPins: true,
    })),
  ].sort((a, b) => order(a.place) - order(b.place));
}
