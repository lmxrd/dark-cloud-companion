// The Georama areas of the towns the player rebuilds, each a local map of its town's area, entered
// from it and leading on through its Time Gate to its future town's. Only what the player can't move
// is drawn: the rest is the player's to build.
import { ENTRANCE, GEORAMA, TIME_GATE } from "./ids";
import { colored, ellipse, named, path, rect, type MapDoor, type TownMap } from "./shapes";

const doors = (
  town: string,
  future: string,
  entrance: [number, number],
  gate: [number, number],
): MapDoor[] => [
  { id: ENTRANCE, at: entrance, name: "Way out", to: { map: town, door: GEORAMA } },
  { id: TIME_GATE, at: gate, name: "Time Gate", to: { map: future, door: TIME_GATE } },
];

/** A Georama area with nothing fixed in it but its way in and its Time Gate. */
function plainArea(town: string, future: string): TownMap {
  return {
    width: 820,
    height: 540,
    shapes: [
      rect("ground", 110, 90, 600, 370, 32),
      path(
        "ground",
        [
          [410, 460],
          [410, 540],
        ],
        26,
      ),
      path(
        "ground",
        [
          [410, 90],
          [410, 62],
        ],
        18,
      ),
      ellipse("ground", 410, 46, 24, 24),
      ellipse("thing", 410, 46, 11, 11),
    ],
    labels: [{ text: "Time Gate", x: 446, y: 50, anchor: "start" }],
    doors: doors(town, future, [410, 500], [410, 46]),
    pins: [],
  };
}

/**
 * Sindain's: entered on its west side. A river comes in at its east edge, runs west, turns south past
 * the Withered Jurak's west side and goes back out by the east edge; the Time Gate stands inside it, in
 * the north-east.
 */
const sindain: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    rect("ground", 110, 90, 600, 370, 32),
    path(
      "ground",
      [
        [60, 275],
        [110, 275],
      ],
      26,
    ),
    // The river, one line: in at the east edge, along the Withered Jurak's north, west and south
    // sides, out east again; the Jurak against the area's east edge inside it.
    path(
      "water",
      [
        [710, 180],
        [643, 180, -15, 0],
        [615, 208, 0, -15, 0, 0],
        [615, 342, 0, 0, 0, 15],
        [643, 371, -15, 0, 0, 0],
        [710, 374],
      ],
      18,
    ),
    named("Withered Jurak", rect("thing", 655, 222, 55, 104, 4)),
    ellipse("ground", 620, 128, 24, 24),
    ellipse("thing", 620, 128, 11, 11),
  ],
  labels: [{ text: "Time Gate", x: 652, y: 132, anchor: "start" }],
  doors: doors("sindain", "jurak-mall", [80, 275], [620, 128]),
  pins: [{ kind: "fishing", id: "Withered Jurak pond", at: [615, 300] }],
};

/**
 * Balance Valley's: the Georama is built on four platforms, the Time Gate north of them. Walls run
 * along the south: a way west under them, the field before the way in with Lin's house on it, and the
 * way to Starlight Canyon going off east.
 */
const balanceValley: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    rect("ground", 0, 0, 820, 540),
    // Four platforms alike, two by two.
    ...[
      [110, 70],
      [420, 70],
      [110, 226],
      [420, 226],
    ].map(([x, y], i) => named(`Platform ${i + 1}`, rect("ground", x!, y!, 230, 126, 44))),
    // The walls along the south.
    path(
      "building",
      [
        [0, 441],
        [74, 441],
        [74, 421],
        [113, 427],
        [266, 444],
        [413, 444],
        [413, 472],
        [500, 450],
        [502, 410],
        [526, 403],
        [554, 407],
        [559, 428],
        [631, 399],
        [633, 376],
        [656, 359],
        [679, 356],
        [710, 339],
      ],
      6,
    ),
    path(
      "building",
      [
        [0, 468],
        [79, 472],
        [99, 540],
      ],
      6,
    ),
    path(
      "building",
      [
        [417, 540],
        [418, 503],
        [509, 484],
        [549, 500],
        [568, 489],
        [565, 458],
        [642, 424],
        [681, 540],
      ],
      6,
    ),
    rect("building", 147, 488, 55, 52, 4),
    ellipse("ground", 102, 447, 16, 16),
    ellipse("thing", 102, 447, 7, 7),
  ],
  labels: [
    { text: "Time Gate", x: 126, y: 451, anchor: "start" },
    { text: "Lin's house", x: 212, y: 518, anchor: "start" },
    { text: "To the train", x: 8, y: 410, anchor: "start" },
    { text: "To the dungeon", x: 790, y: 448, anchor: "end" },
  ],
  doors: [
    {
      id: ENTRANCE,
      at: [28, 455],
      name: "To the train",
      to: { map: "balance-valley", door: GEORAMA },
    },
    {
      id: TIME_GATE,
      at: [102, 447],
      name: "Time Gate",
      to: { map: "starlight-temple", door: TIME_GATE },
    },
    {
      id: "starlight-canyon",
      at: [770, 416],
      name: "Starlight Canyon",
      to: { map: "balance-valley/starlight-canyon", door: "entrance" },
    },
  ],
  pins: [],
};

/**
 * Veniccio's: the Georama is built out in the ocean, west of the beach, which bends west to the south.
 * A broad pier runs out from the beach, with the Time Gate at its south end; the way back to the town is
 * along the beach.
 */
const veniccio: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    rect("water", 0, 0, 820, 540, 0),
    colored(
      "yellow",
      path("ground", [
        [758, 0],
        [763, 212],
        [765, 305],
        [752, 390, 6, -28, -8, 30],
        [733, 456],
        [707, 540],
        [820, 540],
        [820, 0],
      ]),
    ),
    named("Pier", rect("ground", 706, 212, 60, 136)),
    ellipse("ground", 744, 326, 16, 16),
    ellipse("thing", 744, 326, 7, 7),
  ],
  labels: [
    { text: "Beach", x: 792, y: 40 },
    { text: "Time Gate", x: 722, y: 330, anchor: "end" },
  ],
  doors: [
    { id: ENTRANCE, at: [794, 280], name: "Way out", to: { map: "veniccio", door: GEORAMA } },
    { id: TIME_GATE, at: [744, 326], name: "Time Gate", to: { map: "luna-lab", door: TIME_GATE } },
  ],
  pins: [],
};

/** The Georama areas by town id. */
export const GEORAMA_AREAS: Partial<Record<string, TownMap>> = {
  sindain,
  "balance-valley": balanceValley,
  veniccio,
  "heim-rada": plainArea("heim-rada", "gundorada-workshop"),
};
