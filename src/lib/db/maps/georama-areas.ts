// The Georama areas of the towns the player rebuilds, each a local map of its town's area, entered
// from it and leading on through its Time Gate to its future town's. Only what the player can't move
// is drawn: the rest is the player's to build.
import { ENTRANCE, GEORAMA, TIME_GATE } from "./ids";
import { band, circle, ellipse, named, rect, type MapDoor, type TownMap } from "./shapes";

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
      band("ground", 410, 460, 410, 540, 26),
      band("ground", 410, 90, 410, 62, 18),
      circle("ground", 410, 46, 24),
      circle("thing", 410, 46, 11),
    ],
    labels: [{ text: "Time Gate", x: 446, y: 50, anchor: "start" }],
    doors: doors(town, future, [410, 500], [410, 46]),
    pins: [],
  };
}

/** Sindain's: round, with water in it and the Withered Jurak on its east side, the Time Gate on its north-east edge. */
const sindain: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    circle("ground", 430, 280, 230),
    band("ground", 200, 520, 274, 444, 24),
    ellipse("water", 520, 360, 80, 34),
    named("Withered Jurak", circle("thing", 580, 260, 52)),
    band("ground", 590, 116, 624, 84, 18),
    circle("ground", 636, 72, 24),
    circle("thing", 636, 72, 11),
  ],
  labels: [{ text: "Time Gate", x: 668, y: 76, anchor: "start" }],
  doors: doors("sindain", "jurak-mall", [252, 466], [636, 72]),
  pins: [{ kind: "fishing", id: "Withered Jurak pond", at: [500, 362] }],
};

/** The Georama areas by town id. */
export const GEORAMA_AREAS: Partial<Record<string, TownMap>> = {
  sindain,
  "balance-valley": plainArea("balance-valley", "starlight-temple"),
  veniccio: plainArea("veniccio", "luna-lab"),
  "heim-rada": plainArea("heim-rada", "gundorada-workshop"),
};
