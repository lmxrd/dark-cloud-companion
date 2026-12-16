// Jurak Mall on two levels, one over the other, turned so that the Jurak lies in the east, as it does in
// Sindain: the lower area, the ground, a clearing with the Time Gate in the west, the mushroom
// area round its west side and the Restored Jurak at its east end, Woody Tailor's on it; over it the
// upper area on the Jurak, walkways out to Jurak Arms, Mushroom Burgers and the Golden Eggs.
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
      // The walkway along the Jurak's west side, the ladder down to the clearing at its north end.
      path(
        "ground",
        [
          [412, 90],
          [412, 276],
        ],
        16,
      ),
      path(
        "ground",
        [
          [412, 98],
          [372, 72],
        ],
        16,
      ),
      // Out to Jurak Arms, Mushroom Burgers (its ladder down to the west) and the Golden Eggs.
      path(
        "ground",
        [
          [412, 108],
          [442, 108],
        ],
        14,
      ),
      path(
        "ground",
        [
          [372, 168],
          [442, 168],
        ],
        14,
      ),
      path(
        "ground",
        [
          [412, 266],
          [452, 266],
        ],
        14,
      ),
      rect("building", 440, 86, 46, 44, 6),
      rect("building", 440, 140, 46, 56, 6),
      ellipse("thing", 466, 266, 15, 15),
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
      ellipse("thing", 86, 165, 10, 10),
    ]),
  ],
  labels: [
    { text: "Jurak Arms", x: 400, y: 112, anchor: "end", level: "upper" },
    { text: "Mushroom Burgers", x: 400, y: 196, anchor: "end", level: "upper" },
    { text: "Golden Eggs", x: 400, y: 270, anchor: "end", level: "upper" },
    { text: "Restored Jurak", x: 443, y: 98, level: "lower" },
    { text: "Woody Tailor", x: 455, y: 268, level: "lower" },
    { text: "Time Gate", x: 86, y: 190, level: "lower" },
    { text: "Mushroom area", x: 128, y: 232, level: "lower" },
  ],
  // The Time Gate: where the world map arrives, and the way back to the present.
  doors: [
    {
      id: "time-gate",
      at: [86, 165],
      level: "lower",
      name: "Time Gate",
      to: { map: "sindain/georama", door: "time-gate" },
    },
  ],
  pins: [
    { kind: "pickup", id: 4, at: [209, 211], level: "lower" },
    { kind: "pickup", id: 5, at: [172, 245], level: "lower" },
    { kind: "pickup", id: 6, at: [407, 147], level: "lower" },
    { kind: "pickup", id: 7, at: [381, 146], level: "lower" },
    { kind: "pickup", id: 8, at: [238, 261], level: "lower" },
    { kind: "pickup", id: 9, at: [259, 260], level: "lower" },
    { kind: "pickup", id: 10, at: [71, 140], level: "lower" },
    { kind: "pickup", id: 11, at: [391, 220], level: "lower" },
    { kind: "pickup", id: 12, at: [124, 82], level: "lower" },
    { kind: "pickup", id: 13, at: [218, 62], level: "lower" },
    { kind: "pickup", id: 63, at: [217, 255], level: "lower" },
    { kind: "pickup", id: 64, at: [445, 220], level: "lower" },
    { kind: "pickup", id: 65, at: [463, 108], level: "upper" },
    { kind: "pickup", id: 66, at: [466, 266], level: "upper" },
    { kind: "pickup", id: 67, at: [445, 195], level: "lower" },
    { kind: "pickup", id: 68, at: [468, 232], level: "lower" },
  ],
};
