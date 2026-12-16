// Veniccio: a town on the sea the player rebuilds by Georama, the Georama area out in the ocean. The
// land along the east: a beach on the shore, the railway crossing the south-east corner at an angle
// with the train station by it, a small mountain between the station and the beach with a cave through
// it and a staircase down to the beach, a jetty from the beach to the Georama area and Ocean's Roar
// Cave up the shore in the north-east. Laid out our own way: only what the player can't move is drawn.
import { colored, leadsTo, named, path, rect, turn, type TownMap } from "./shapes";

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
  [412, 558],
  [376, 600],
];

export const veniccio: TownMap = {
  width: 720,
  height: 600,
  shapes: [
    rect("water", 0, 0, 720, 600, 0),
    path("ground", [...SHORE, [720, 600], [720, 0]]),
    // The beach along the shore.
    colored(
      "yellow",
      path(
        "ground",
        SHORE.map(([x, y]) => [x + 20, y] as [number, number]),
        34,
      ),
    ),
    leadsTo(
      { map: "veniccio/georama", door: "entrance" },
      named("Georama area", colored("teal", rect("water", 50, 50, 420, 360, 28))),
    ),
    // The jetty from the beach to the Georama area.
    path(
      "ground",
      [
        [520, 424],
        [462, 402],
      ],
      22,
    ),
    // The small mountain, the cave through it and the staircase down to the beach.
    path("thing", [
      [590, 280],
      [665, 252],
      [712, 292],
      [710, 382],
      [662, 434],
      [598, 428],
      [574, 368],
    ]),
    path(
      "ground",
      [
        [640, 470],
        [588, 372],
      ],
      16,
    ),
    path(
      "ground",
      [
        [588, 372],
        [560, 362],
      ],
      12,
    ),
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
    // Ocean's Roar Cave.
    path("building", [
      [633, 35],
      [665, 38],
      [680, 50],
      [670, 87],
      [655, 88],
      [635, 80],
    ]),
  ],
  labels: [
    { text: "Cave", x: 676, y: 330 },
    { text: "Stairs", x: 556, y: 350, anchor: "end" },
    { text: "Ocean's Roar Cave", x: 656, y: 108 },
    { text: "Ocean", x: 260, y: 510 },
  ],
  doors: [
    { id: "station", at: [640, 470], name: "Train station", to: { map: "world" } },
    {
      id: "georama",
      at: [466, 404],
      name: "Georama area",
      to: { map: "veniccio/georama", door: "entrance" },
    },
    {
      id: "oceans-roar-cave",
      at: [656, 60],
      name: "Ocean's Roar Cave",
      to: { map: "veniccio/oceans-roar-cave", door: "entrance" },
    },
  ],
  pins: [{ kind: "fishing", id: "Ocean", at: [440, 556] }],
};
