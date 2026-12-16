// What the Maps pages are given at build time (they load no game data of their own): the towns, in
// story order by area as on Places; the things each town's map can pin and its Georama parts, each drawn
// as a shape of its own; and the app's linked maps, which a player's map may lead to. Reads `db/data.ts`, so only
// pages use it, never an island.
import { core } from "@/lib/db/data";
import { placesByArea, townPinThings, townShapeThings } from "@/lib/db/places";
import { ATLAS, WORLD, atlasHref } from "@/lib/db/maps/atlas";
import type { EditorPlace, PinChoice, ShapeChoice } from "@/components/maps/MapEditor";

/** The towns maps can be drawn of, a town of the present and its futures under its area; a town with
 * Georama parts marked, for a map of its Georama layout. */
export const mapPlaces = (): EditorPlace[] =>
  placesByArea().flatMap((area) =>
    area.places
      .filter((p) => p.kind !== "dungeon")
      .map((p) => ({
        id: p.id,
        name: p.name,
        group: area.name,
        ...(townShapeThings(p.id).length ? { georama: true } : {}),
      })),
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

/** The Georama parts of each town, drawn as shapes of their own, by town id. */
export const mapShapeChoices = (): Record<string, ShapeChoice[]> =>
  Object.fromEntries(
    core.towns.map((x) => [
      x.id,
      townShapeThings(x.id).map(({ kind, id, name }) => ({ kind, id, name })),
    ]),
  );

/** The app's own maps, which a player's door or shape may lead to: each with its name and doors. */
export const mapAtlas = (
  worldName: string,
): { id: string; name: string; href: string; doors: { id: string; name?: string }[] }[] =>
  ATLAS.map((m) => ({
    id: m.id,
    href: atlasHref(m.id),
    name: m.id === WORLD ? worldName : m.name,
    doors: (m.map.doors ?? []).map((d) => ({ id: d.id, ...(d.name ? { name: d.name } : {}) })),
  }));
