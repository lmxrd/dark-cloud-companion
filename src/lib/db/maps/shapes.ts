/**
 * Dark Chronicle's town maps: maps of `src/lib/maps/` with pins of the game's things. They are drawn
 * after the layout of the town, not traced from any picture (the map editor, `/dc2/tools/maps`,
 * helps to draw them, and in the dev server writes a map as a module of this folder).
 */
import type { MapDrawing, MapPin } from "@/lib/maps/shapes";

export {
  arch,
  band,
  circle,
  ellipse,
  leadsTo,
  linked,
  named,
  onLevel,
  poly,
  polygon,
  rect,
  ring,
  turn,
  type MapLabel,
  type MapDoor,
  type MapLevel,
  type MapRef,
  type MapShape,
  type ShapeKind,
} from "@/lib/maps/shapes";

/**
 * What a pin is the spot of: a pickup (by its id in the database, numbered on the town's page), a
 * person (an NPC), a photo, a fishing spot (by its name, the `spot` of the fish that bite there) or a
 * shop.
 */
export const PIN_KINDS = ["pickup", "person", "photo", "fishing", "shop"] as const;
export type PinKind = (typeof PIN_KINDS)[number];
export type TownPin = MapPin<PinKind>;

export type TownMap = MapDrawing<PinKind>;

/** The pin of the pickup with this id on a map, if it has one. */
export const pickupPin = (map: Pick<TownMap, "pins">, id: number) =>
  map.pins.find((p) => p.kind === "pickup" && p.id === id);

/** The spot of the pickup with this id on a map, if it has one. */
export const pickupSpot = (map: Pick<TownMap, "pins">, id: number) => pickupPin(map, id)?.at;
