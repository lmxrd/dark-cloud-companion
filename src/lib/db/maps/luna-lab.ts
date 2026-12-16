// Luna Lab: a round walkway round the Central Lab, a round lab out on a bridge at each corner (the
// four bridges alike), and a long bridge south to the Time Gate's round platform.
import { ellipse, path, type TownMap } from "./shapes";

export const lunaLab: TownMap = {
  width: 420,
  height: 584,
  shapes: [
    path(
      "ground",
      [
        [195, 209],
        [65, 79],
      ],
      36,
    ),
    path(
      "ground",
      [
        [195, 209],
        [325, 79],
      ],
      36,
    ),
    path(
      "ground",
      [
        [195, 209],
        [65, 339],
      ],
      36,
    ),
    path(
      "ground",
      [
        [195, 209],
        [325, 339],
      ],
      36,
    ),
    path(
      "ground",
      [
        [210, 324],
        [210, 474],
      ],
      32,
    ),
    ellipse("building", 65, 79, 46, 46),
    ellipse("building", 325, 79, 46, 46),
    ellipse("building", 65, 339, 46, 46),
    ellipse("building", 325, 339, 46, 46),
    // The walkway round the Central Lab.
    ellipse("ground", 195, 209, 132, 132, [60, 60]),
    ellipse("building", 195, 209, 60, 60),
    ellipse("ground", 232, 519, 55, 55),
    ellipse("thing", 228, 516, 11, 11),
  ],
  labels: [
    { text: "Lab 2 (blue)", x: 65, y: 13 },
    { text: "Lab 3 (purple)", x: 325, y: 13 },
    { text: "Lab 4 (green)", x: 65, y: 399 },
    { text: "Lab 1 (red)", x: 325, y: 399 },
    { text: "Central Lab", x: 195, y: 234 },
    { text: "Time Gate", x: 160, y: 572, anchor: "end" },
  ],
  // The Time Gate: where the world map arrives, and the way back to the present.
  doors: [
    {
      id: "time-gate",
      at: [228, 516],
      name: "Time Gate",
      to: { map: "veniccio/georama", door: "time-gate" },
    },
  ],
  pins: [
    { kind: "pickup", id: 30, at: [305, 302] },
    { kind: "pickup", id: 31, at: [254, 484] },
    { kind: "pickup", id: 32, at: [185, 434] },
    { kind: "pickup", id: 33, at: [111, 284] },
    { kind: "pickup", id: 34, at: [299, 98] },
    { kind: "pickup", id: 35, at: [339, 324] },
    { kind: "pickup", id: 36, at: [307, 355] },
    { kind: "pickup", id: 37, at: [83, 66] },
    { kind: "pickup", id: 38, at: [50, 98] },
    { kind: "pickup", id: 39, at: [309, 66] },
    { kind: "pickup", id: 40, at: [340, 84] },
    { kind: "pickup", id: 41, at: [160, 320] },
    { kind: "pickup", id: 42, at: [147, 136] },
    { kind: "pickup", id: 43, at: [272, 222] },
    { kind: "pickup", id: 44, at: [88, 217] },
    { kind: "pickup", id: 45, at: [248, 314] },
    { kind: "pickup", id: 46, at: [300, 184] },
    { kind: "pickup", id: 75, at: [55, 324] },
    { kind: "pickup", id: 76, at: [172, 251] },
    { kind: "pickup", id: 77, at: [83, 355] },
    { kind: "pickup", id: 78, at: [222, 164] },
    { kind: "pickup", id: 79, at: [225, 196] },
    { kind: "pickup", id: 80, at: [160, 189] },
  ],
};
