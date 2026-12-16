// Sindain: the railway runs north along the west side, with the train station on it. From the station
// a path leads south-east to the Rainbow Butterfly Wood and another north-east into the village, the
// round Georama area the player builds on, with water in it, the Withered Jurak on its east side and
// the Time Gate to Jurak Mall on its north-east edge. Laid out our own way: only what the player can't
// move is drawn.
import { band, circle, ellipse, named, poly, rect, type TownMap } from "./shapes";

export const sindain: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    poly("ground", [
      [40, 20],
      [520, 10],
      [790, 60],
      [800, 330],
      [640, 470],
      [440, 530],
      [40, 520],
    ]),
    // The railway, the station and the square before it.
    band("thing", 70, 0, 70, 540, 6),
    named("Train station", rect("building", 82, 374, 100, 52, 4)),
    circle("ground", 250, 400, 24),
    band("ground", 182, 400, 230, 400, 20),
    // The way into the village, north-east.
    band("ground", 268, 388, 470, 296, 22),
    // The way to the wood, south-east.
    band("ground", 266, 418, 390, 530, 22),
    // The Georama area, round, with water and the Withered Jurak.
    circle("ground", 580, 190, 150),
    ellipse("water", 555, 270, 62, 26),
    named("Withered Jurak", circle("thing", 670, 205, 38)),
    // The Time Gate on its north-east edge.
    band("ground", 670, 100, 696, 74, 18),
    circle("ground", 708, 62, 24),
    circle("thing", 708, 62, 11),
  ],
  labels: [
    { text: "Georama area", x: 560, y: 120 },
    { text: "Time Gate", x: 738, y: 66, anchor: "start" },
    { text: "To the Rainbow Butterfly Wood", x: 412, y: 512, anchor: "start" },
  ],
  doors: [
    { id: "station", at: [208, 400], name: "Train station", to: { map: "world" } },
    {
      id: "time-gate",
      at: [708, 62],
      name: "Time Gate",
      to: { map: "jurak-mall", door: "time-gate" },
    },
  ],
  pins: [],
};
