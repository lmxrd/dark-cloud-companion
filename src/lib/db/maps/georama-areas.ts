// The Georama areas of the towns the player rebuilds, each a local map of its town's area, entered
// from it and leading on through its Time Gate to its future town's. Only what the player can't move
// is drawn: the rest is the player's to build.
import { ENTRANCE, GEORAMA, TIME_GATE } from "./ids";
import { band, circle, named, rect, type MapDoor, type TownMap } from "./shapes";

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

/**
 * Sindain's: round, entered on its west side. A river comes in at its north-east edge, runs west, turns
 * south past the Withered Jurak's west side and leaves by the south-east; the Time Gate stands inside
 * it, in the north-east.
 */
const sindain: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    circle("ground", 430, 280, 230),
    band("ground", 150, 294, 206, 294, 24),
    // The river.
    band("water", 648, 206, 528, 204, 18),
    band("water", 528, 204, 517, 325, 18),
    band("water", 517, 325, 700, 356, 18),
    circle("water", 528, 204, 9),
    circle("water", 517, 325, 9),
    named("Withered Jurak", circle("thing", 594, 266, 44)),
    circle("ground", 577, 150, 24),
    circle("thing", 577, 150, 11),
  ],
  labels: [{ text: "Time Gate", x: 609, y: 154, anchor: "start" }],
  doors: doors("sindain", "jurak-mall", [176, 294], [577, 150]),
  pins: [{ kind: "fishing", id: "Withered Jurak pond", at: [519, 300] }],
};

/** The Georama areas by town id. */
export const GEORAMA_AREAS: Partial<Record<string, TownMap>> = {
  sindain,
  "balance-valley": plainArea("balance-valley", "starlight-temple"),
  veniccio: plainArea("veniccio", "luna-lab"),
  "heim-rada": plainArea("heim-rada", "gundorada-workshop"),
};
