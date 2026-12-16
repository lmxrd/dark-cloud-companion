// The Georama areas of the towns the player rebuilds, each a local map of its town's area, entered
// from it and leading on through its Time Gate to its future town's. Only what the player can't move
// is drawn: the rest is the player's to build.
import { ENTRANCE, GEORAMA, TIME_GATE } from "./ids";
import { ellipse, named, path, rect, type MapDoor, type TownMap } from "./shapes";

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

/** The Georama areas by town id. */
export const GEORAMA_AREAS: Partial<Record<string, TownMap>> = {
  sindain,
  "balance-valley": plainArea("balance-valley", "starlight-temple"),
  veniccio: plainArea("veniccio", "luna-lab"),
  "heim-rada": plainArea("heim-rada", "gundorada-workshop"),
};
