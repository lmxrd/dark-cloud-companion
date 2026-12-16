// The ids of the app's maps and of the doors they meet at. The world shows the areas, each place on
// it; an area's map leads to its local maps (its Georama area, its dungeons), whose ids are under the
// area's: `sindain/georama`, `sindain/rainbow-butterfly-wood`.

export const WORLD = "world";
/** The door a town of the present is entered by from the world: always its train station. */
export const STATION = "station";
/** The door a future town is entered by from the world, and a Georama area's to its future town. */
export const TIME_GATE = "time-gate";
/** The door a local map is entered by from its area. */
export const ENTRANCE = "entrance";
/** An area's door to its Georama area, and that map's id under the area. */
export const GEORAMA = "georama";

/** A Georama town's Georama area. */
export const georamaMapId = (town: string) => `${town}/${GEORAMA}`;
/** A dungeon's map, under the area it is entered from (`dungeon` when the two share a name). */
export const dungeonMapId = (dungeon: string, area: string) =>
  `${area}/${dungeon === area ? "dungeon" : dungeon}`;
