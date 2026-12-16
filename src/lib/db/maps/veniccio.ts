// Veniccio: a town on the sea the player rebuilds by Georama, the Georama area out in the ocean. The
// land along the east and the south, a beach on its shore: the railway crossing the south-east corner
// at an angle with the train station by it and stairs from it up to the beach, Pau's Cave opening
// onto the beach, a bridge from the beach to the Georama area, a small cave on the south beach and
// Ocean's Roar Cave up the beach in the north. Laid out our own way: only what the player can't move
// is drawn.
import { colored, ellipse, leadsTo, named, path, rect, turn, type TownMap } from "./shapes";

const SHORE: [number, number][] = [
  [610, 0],
  [605, 77],
  [595, 117],
  [581, 171],
  [551, 255],
  [541, 335],
  [526, 389],
  [487, 444],
  [452, 498],
  [432, 506],
  [387, 527],
  [348, 538],
  [263, 548],
  [233, 543],
  [199, 543],
  [179, 554],
  [129, 555],
  [84, 580],
  [60, 600],
];

/** The beach along the shore, a little inland of it: east of it on the east side, south of it on the south. */
const BEACH: [number, number][] = SHORE.map(([x, y]) => (y <= 498 ? [x + 20, y] : [x, y + 18]));

export const veniccio: TownMap = {
  width: 720,
  height: 600,
  shapes: [
    rect("water", 0, 0, 720, 600, 0),
    path("ground", [...SHORE, [720, 600], [720, 0]]),
    // The beach along the shore.
    colored("yellow", path("ground", BEACH, 34)),
    leadsTo(
      { map: "veniccio/georama", door: "entrance" },
      named("Georama area", colored("teal", rect("water", 50, 50, 420, 360, 28))),
    ),
    // The bridge from the beach to the Georama area.
    path(
      "ground",
      [
        [540, 388],
        [466, 350],
      ],
      18,
    ),
    // The stairs from the station up to the beach.
    path(
      "ground",
      [
        [588, 506],
        [551, 489],
        [522, 452],
      ],
      12,
    ),
    // Pau's Cave, opening onto the beach.
    named("Pau's Cave", ellipse("ground", 636, 322, 52, 56)),
    path(
      "ground",
      [
        [590, 318],
        [566, 318],
      ],
      18,
    ),
    // A small cave on the south beach.
    ellipse("building", 260, 600, 14, 10),
    // The railway and the station.
    path(
      "thing",
      [
        [560, 600],
        [720, 440],
      ],
      6,
    ),
    named("Train station", turn(-45, rect("building", 555, 500, 100, 34, 4))),
  ],
  labels: [
    { text: "Bridge", x: 500, y: 344 },
    { text: "Stairs", x: 534, y: 522 },
    { text: "Ocean's Roar Cave", x: 628, y: 66 },
    { text: "Cave", x: 280, y: 590, anchor: "start" },
    { text: "Ocean", x: 260, y: 470 },
  ],
  doors: [
    { id: "station", at: [594, 506], name: "Train station", to: { map: "world" } },
    {
      id: "georama",
      at: [470, 352],
      name: "Georama area",
      to: { map: "veniccio/georama", door: "entrance" },
    },
    {
      id: "oceans-roar-cave",
      at: [628, 40],
      name: "Ocean's Roar Cave",
      to: { map: "veniccio/oceans-roar-cave", door: "entrance" },
    },
  ],
  pins: [
    { kind: "fishing", id: "Ocean", at: [330, 552] },
    { kind: "photo", id: "a-surviving-soldier", at: [236, 582] },
  ],
};
