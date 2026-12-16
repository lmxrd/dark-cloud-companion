// Luna Lab: a round walkway round the Central Lab, a round lab out on a bridge at each corner, and a
// bridge south to the Time Gate's round platform, the five bridges alike.
import { colored, ellipse, path, type TownMap } from "./shapes";

export const lunaLab: TownMap = {
  width: 460,
  height: 560,
  shapes: [
    path(
      "ground",
      [
        [230, 244],
        [66, 80],
      ],
      48,
    ),
    path(
      "ground",
      [
        [230, 244],
        [394, 80],
      ],
      48,
    ),
    path(
      "ground",
      [
        [230, 244],
        [66, 408],
      ],
      48,
    ),
    path(
      "ground",
      [
        [230, 244],
        [394, 408],
      ],
      48,
    ),
    path(
      "ground",
      [
        [224, 352],
        [224, 440],
      ],
      32,
    ),
    colored("blue", ellipse("building", 66, 80, 46, 46)),
    colored("purple", ellipse("building", 394, 80, 46, 46)),
    colored("green", ellipse("building", 66, 408, 46, 46)),
    colored("red", ellipse("building", 394, 408, 46, 46)),
    // The walkway round the Central Lab.
    ellipse("ground", 230, 244, 118, 118, [60, 60]),
    ellipse("building", 230, 244, 60, 60),
    ellipse("ground", 252, 485, 55, 55),
    ellipse("thing", 252, 485, 11, 11),
  ],
  labels: [
    { text: "Lab 2 (blue)", x: 66, y: 24 },
    { text: "Lab 3 (purple)", x: 394, y: 24 },
    { text: "Lab 4 (green)", x: 66, y: 470 },
    { text: "Lab 1 (red)", x: 394, y: 470 },
    { text: "Central Lab", x: 230, y: 264 },
    { text: "Time Gate", x: 189, y: 489, anchor: "end" },
  ],
  doors: [
    {
      id: "time-gate",
      at: [252, 485],
      name: "Time Gate",
      to: { map: "veniccio/georama", door: "time-gate" },
    },
  ],
  pins: [
    { kind: "pickup", id: 30, at: [335, 349] },
    { kind: "pickup", id: 31, at: [273, 449] },
    { kind: "pickup", id: 32, at: [216, 411] },
    { kind: "pickup", id: 33, at: [123, 347] },
    { kind: "pickup", id: 34, at: [335, 139] },
    { kind: "pickup", id: 35, at: [400, 390] },
    { kind: "pickup", id: 36, at: [367, 426] },
    { kind: "pickup", id: 37, at: [102, 79] },
    { kind: "pickup", id: 38, at: [62, 114] },
    { kind: "pickup", id: 39, at: [365, 79] },
    { kind: "pickup", id: 40, at: [400, 93] },
    { kind: "pickup", id: 41, at: [191, 345] },
    { kind: "pickup", id: 42, at: [178, 173] },
    { kind: "pickup", id: 43, at: [275, 250] },
    { kind: "pickup", id: 44, at: [122, 245] },
    { kind: "pickup", id: 45, at: [283, 336] },
    { kind: "pickup", id: 46, at: [319, 209] },
    { kind: "pickup", id: 75, at: [63, 383] },
    { kind: "pickup", id: 76, at: [207, 287] },
    { kind: "pickup", id: 77, at: [93, 418] },
    { kind: "pickup", id: 78, at: [240, 209] },
    { kind: "pickup", id: 79, at: [240, 240] },
    { kind: "pickup", id: 80, at: [188, 243] },
  ],
};
