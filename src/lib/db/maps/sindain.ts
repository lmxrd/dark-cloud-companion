// Sindain: a clearing in the forest, most of it the Georama area the player builds the village on. The
// train station in the west, the Withered Jurak and its pond in the north-east, the Time Gate to Jurak
// Mall in the north and the way south into the Rainbow Butterfly Wood. Laid out our own way: only what
// the player can't move is drawn.
import { band, circle, ellipse, named, poly, rect, type TownMap } from "./shapes";

export const sindain: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    poly("ground", [
      [70, 60],
      [400, 30],
      [740, 70],
      [790, 300],
      [700, 500],
      [380, 520],
      [90, 480],
      [40, 260],
    ]),
    named("Georama area", rect("ground", 200, 150, 340, 260, 24)),
    // The railway and the station.
    band("thing", 18, 0, 18, 540, 6),
    named("Train station", rect("building", 30, 230, 96, 44, 4)),
    band("ground", 126, 252, 200, 266, 22),
    // The Withered Jurak and its pond.
    named("Withered Jurak", circle("thing", 640, 180, 52)),
    ellipse("water", 690, 300, 62, 34),
    band("ground", 540, 230, 600, 222, 18),
    // The Time Gate, and the way to the wood.
    band("ground", 400, 150, 400, 96, 18),
    circle("ground", 400, 80, 26),
    circle("thing", 400, 80, 12),
    band("ground", 380, 410, 380, 540, 26),
  ],
  labels: [
    { text: "Time Gate", x: 440, y: 84, anchor: "start" },
    { text: "To the Rainbow Butterfly Wood", x: 400, y: 520, anchor: "start" },
  ],
  doors: [
    { id: "station", at: [150, 258], name: "Train station", to: { map: "world" } },
    {
      id: "time-gate",
      at: [400, 80],
      name: "Time Gate",
      to: { map: "jurak-mall", door: "time-gate" },
    },
  ],
  pins: [{ kind: "fishing", id: "Withered Jurak pond", at: [700, 300] }],
};
