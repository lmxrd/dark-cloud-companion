// Luna Lab: an octagonal walkway round the Central Lab, a lab out on a bridge at each corner, and a
// long bridge south to the Time Gate's round platform.
import { ellipse, path, rect, type TownMap } from "./shapes";

export const lunaLab: TownMap = {
  width: 420,
  height: 560,
  shapes: [
    path(
      "ground",
      [
        [195, 185],
        [75, 65],
      ],
      30,
    ),
    path(
      "ground",
      [
        [195, 185],
        [320, 60],
      ],
      30,
    ),
    path(
      "ground",
      [
        [195, 185],
        [70, 320],
      ],
      30,
    ),
    path(
      "ground",
      [
        [195, 185],
        [325, 320],
      ],
      30,
    ),
    path(
      "ground",
      [
        [210, 300],
        [210, 450],
      ],
      26,
    ),
    rect("building", 30, 20, 85, 85, 8),
    rect("building", 280, 15, 85, 85, 8),
    rect("building", 15, 285, 90, 85, 8),
    rect("building", 285, 280, 90, 90, 8),
    path("ground", [
      [317, 235.5],
      [245.5, 307],
      [144.5, 307],
      [73, 235.5],
      [73, 134.5],
      [144.5, 63],
      [245.5, 63],
      [317, 134.5],
    ]),
    path("building", [
      [261.5, 212.6],
      [222.6, 251.5],
      [167.4, 251.5],
      [128.5, 212.6],
      [128.5, 157.4],
      [167.4, 118.5],
      [222.6, 118.5],
      [261.5, 157.4],
    ]),
    ellipse("ground", 232, 495, 55, 55),
    ellipse("thing", 228, 492, 11, 11),
  ],
  labels: [
    { text: "Lab 2 (blue)", x: 30, y: 118, anchor: "start" },
    { text: "Lab 3 (purple)", x: 365, y: 113, anchor: "end" },
    { text: "Lab 4 (green)", x: 15, y: 384, anchor: "start" },
    { text: "Lab 1 (red)", x: 375, y: 384, anchor: "end" },
    { text: "Central Lab", x: 195, y: 210 },
    { text: "Time Gate", x: 160, y: 548, anchor: "end" },
  ],
  // The Time Gate: where the world map arrives, and the way back to the present.
  doors: [
    {
      id: "time-gate",
      at: [228, 492],
      name: "Time Gate",
      to: { map: "veniccio/georama", door: "time-gate" },
    },
  ],
  pins: [
    { kind: "pickup", id: 30, at: [305, 278] },
    { kind: "pickup", id: 31, at: [254, 460] },
    { kind: "pickup", id: 32, at: [185, 410] },
    { kind: "pickup", id: 33, at: [92, 277] },
    { kind: "pickup", id: 34, at: [283, 86] },
    { kind: "pickup", id: 35, at: [352, 302] },
    { kind: "pickup", id: 36, at: [303, 350] },
    { kind: "pickup", id: 37, at: [100, 42] },
    { kind: "pickup", id: 38, at: [50, 92] },
    { kind: "pickup", id: 39, at: [298, 38] },
    { kind: "pickup", id: 40, at: [345, 65] },
    { kind: "pickup", id: 41, at: [160, 296] },
    { kind: "pickup", id: 42, at: [147, 112] },
    { kind: "pickup", id: 43, at: [272, 198] },
    { kind: "pickup", id: 44, at: [88, 193] },
    { kind: "pickup", id: 45, at: [248, 290] },
    { kind: "pickup", id: 46, at: [300, 160] },
    { kind: "pickup", id: 75, at: [45, 305] },
    { kind: "pickup", id: 76, at: [165, 240] },
    { kind: "pickup", id: 77, at: [88, 352] },
    { kind: "pickup", id: 78, at: [222, 140] },
    { kind: "pickup", id: 79, at: [225, 172] },
    { kind: "pickup", id: 80, at: [160, 165] },
  ],
};
