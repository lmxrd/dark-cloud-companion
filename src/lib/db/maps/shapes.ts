/**
 * Dark Chronicle's town maps: maps of `src/lib/maps/` with pins of the game's things. They are drawn
 * after the layout of the town, not traced from any picture (the map editor, `/dc2/tools/maps`,
 * helps to draw them, and in the dev server writes a map as a module of this folder).
 */
import type { MapDrawing, MapPin } from "@/lib/maps/shapes";
import type { StampName } from "@/lib/maps/stamps";

export {
  arch,
  band,
  circle,
  ellipse,
  onLevel,
  poly,
  polygon,
  rect,
  ring,
  type MapLabel,
  type MapLevel,
  type MapShape,
  type ShapeKind,
} from "@/lib/maps/shapes";
export { stamp, type MapStamp, type StampName } from "@/lib/maps/stamps";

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

/** The stamp a Georama part is drawn with unless another is chosen: by what its name says it is. */
const PART_STAMPS: [RegExp, StampName][] = [
  [/tree/i, "tree"],
  [/flower|grass|hay/i, "flowers"],
  [/fountain/i, "fountain"],
  [/pond|river|stream/i, "pond"],
  [/well/i, "well"],
  [/bench/i, "bench"],
  [/column|chimney/i, "column"],
  [/lamp|light|torch|pot\b/i, "lamp"],
  [/stair/i, "stairs"],
  [/bridge|pier|road/i, "bridge"],
  [/fence/i, "fence"],
  [/gate/i, "gate"],
  [/stand|cart|boat|stall/i, "stall"],
  [/windmill|waterwheel|crane|arm|generator/i, "windmill"],
  [/rock|log|block|hill|mud|barrel|stone/i, "rock"],
  [/house|shed|barn|church|warehouse|hall|mailbox/i, "house"],
];

/** The stamp for a Georama part, from its name and the group goals count it in. */
export function partStamp(name: string, category?: string | null): StampName {
  if (category === "tree") return "tree";
  if (category === "house") return "house";
  if (category === "fence") return "fence";
  if (category === "river") return "pond";
  return PART_STAMPS.find(([re]) => re.test(name))?.[1] ?? "marker";
}
