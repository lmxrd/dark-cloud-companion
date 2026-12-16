// Jurak Mall on two levels, one over the other, turned so that the Jurak lies in the east, as it does in
// Sindain: the lower area, the ground, a clearing with the Time Gate in the north-west, the mushroom
// area round its west side and the Restored Jurak at its east end, Woody Tailor's on it; over it the
// upper area, walkways out to Jurak Arms, Mushroom Burgers and the Golden Eggs.
import { ellipse, onLevel, path, rect, type TownMap } from "./shapes";

export const jurakMall: TownMap = {
  width: 520,
  height: 370,
  levels: [
    { id: "lower", name: "Lower area" },
    { id: "upper", name: "Upper area" },
  ],
  shapes: [
    ...onLevel("upper", [
      path(
        "ground",
        [
          [240, 40],
          [250, 270],
        ],
        22,
      ),
      path(
        "ground",
        [
          [330, 105],
          [245, 105],
        ],
        18,
      ),
      path(
        "ground",
        [
          [330, 180],
          [160, 180],
        ],
        16,
      ),
      path(
        "ground",
        [
          [345, 255],
          [250, 255],
        ],
        18,
      ),
      path(
        "ground",
        [
          [235, 90],
          [150, 45],
        ],
        18,
      ),
      rect("building", 328, 78, 42, 54, 6),
      rect("building", 330, 150, 48, 62, 6),
      ellipse("thing", 358, 255, 18, 18),
    ]),
    ...onLevel("lower", [
      ellipse("ground", 220, 168, 205, 145),
      // The mushroom area, round the west side.
      path("ground", [
        [175, 60],
        [184, 103],
        [134, 130],
        [128, 152],
        [121, 177],
        [128, 201],
        [181, 203],
        [181, 255],
        [147, 255],
        [128, 239],
        [98, 227],
        [74, 205],
        [94, 180],
        [92, 148],
        [87, 126],
        [64, 102],
        [94, 99],
      ]),
      // The Restored Jurak at the east end, with Woody Tailor's on it.
      rect("thing", 389, 79, 109, 210, 20),
      path(
        "ground",
        [
          [500, 170],
          [410, 170],
        ],
        18,
      ),
      rect("building", 430, 175, 50, 75, 6),
      path(
        "ground",
        [
          [295, 90],
          [410, 130],
        ],
        18,
      ),
      ellipse("thing", 125, 77, 10, 10),
    ]),
  ],
  labels: [
    { text: "Jurak Arms", x: 378, y: 105, anchor: "start", level: "upper" },
    { text: "Mushroom Burgers", x: 386, y: 181, anchor: "start", level: "upper" },
    { text: "Golden Eggs", x: 334, y: 259, anchor: "end", level: "upper" },
    { text: "Restored Jurak", x: 443, y: 98, level: "lower" },
    { text: "Woody Tailor", x: 455, y: 268, level: "lower" },
    { text: "Time Gate", x: 125, y: 102, level: "lower" },
    { text: "Mushroom area", x: 118, y: 220, level: "lower" },
  ],
  // The Time Gate: where the world map arrives, and the way back to the present.
  doors: [
    {
      id: "time-gate",
      at: [125, 77],
      level: "lower",
      name: "Time Gate",
      to: { map: "sindain/georama", door: "time-gate" },
    },
  ],
  pins: [
    { kind: "pickup", id: 4, at: [265, 225], level: "lower" },
    { kind: "pickup", id: 5, at: [158, 85], level: "lower" },
    { kind: "pickup", id: 6, at: [202, 253], level: "lower" },
    { kind: "pickup", id: 7, at: [380, 128], level: "lower" },
    { kind: "pickup", id: 8, at: [295, 272], level: "lower" },
    { kind: "pickup", id: 9, at: [320, 272], level: "lower" },
    { kind: "pickup", id: 10, at: [140, 148], level: "lower" },
    { kind: "pickup", id: 11, at: [410, 235], level: "lower" },
    { kind: "pickup", id: 12, at: [255, 65], level: "lower" },
    { kind: "pickup", id: 13, at: [450, 150], level: "lower" },
    { kind: "pickup", id: 63, at: [268, 280], level: "lower" },
    { kind: "pickup", id: 64, at: [445, 220], level: "lower" },
    { kind: "pickup", id: 65, at: [348, 105], level: "upper" },
    { kind: "pickup", id: 66, at: [358, 255], level: "upper" },
    { kind: "pickup", id: 67, at: [445, 195], level: "lower" },
    { kind: "pickup", id: 68, at: [468, 232], level: "lower" },
  ],
};
