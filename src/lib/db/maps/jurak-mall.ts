// Jurak Mall on two levels, one over the other: the lower area, the ground, a clearing with the Time
// Gate and Woody Tailor up a ladder at its head, and over it the upper area, walkways out to Jurak
// Arms, Mushroom Burgers and the Golden Eggs.
import { band, circle, ellipse, onLevel, rect, type TownMap } from "./shapes";

export const jurakMall: TownMap = {
  width: 370,
  height: 520,
  levels: [
    { id: "lower", name: "Lower area" },
    { id: "upper", name: "Upper area" },
  ],
  shapes: [
    ...onLevel("upper", [
      band("ground", 40, 280, 270, 270, 22),
      band("ground", 105, 190, 105, 275, 18),
      band("ground", 180, 190, 180, 360, 16),
      band("ground", 255, 175, 255, 270, 18),
      band("ground", 90, 285, 45, 370, 18),
      rect("building", 78, 150, 54, 42, 6),
      rect("building", 150, 142, 62, 48, 6),
      circle("thing", 255, 162, 18),
    ]),
    ...onLevel("lower", [
      ellipse("ground", 168, 300, 145, 205),
      band("ground", 170, 20, 170, 110, 18),
      rect("building", 175, 40, 75, 50, 6),
      band("ground", 90, 225, 130, 110, 18),
      circle("thing", 220, 370, 10),
    ]),
  ],
  labels: [
    { text: "Jurak Arms", x: 105, y: 132, level: "upper" },
    { text: "Mushroom Burgers", x: 181, y: 122, level: "upper" },
    { text: "Golden Eggs", x: 255, y: 200, level: "upper" },
    { text: "Woody Tailor", x: 258, y: 30, anchor: "start", level: "lower" },
    { text: "Time Gate", x: 220, y: 395, level: "lower" },
  ],
  // The Time Gate: where the world map arrives, and the way back to the present.
  doors: [
    {
      id: "time-gate",
      at: [220, 370],
      level: "lower",
      name: "Time Gate",
      to: { map: "sindain/georama", door: "time-gate" },
    },
  ],
  pins: [
    { kind: "pickup", id: 4, at: [225, 255], level: "lower" },
    { kind: "pickup", id: 5, at: [85, 362], level: "lower" },
    { kind: "pickup", id: 6, at: [253, 318], level: "lower" },
    { kind: "pickup", id: 7, at: [128, 140], level: "lower" },
    { kind: "pickup", id: 8, at: [272, 225], level: "lower" },
    { kind: "pickup", id: 9, at: [272, 200], level: "lower" },
    { kind: "pickup", id: 10, at: [148, 380], level: "lower" },
    { kind: "pickup", id: 11, at: [235, 110], level: "lower" },
    { kind: "pickup", id: 12, at: [65, 265], level: "lower" },
    { kind: "pickup", id: 13, at: [150, 70], level: "lower" },
    { kind: "pickup", id: 63, at: [280, 252], level: "lower" },
    { kind: "pickup", id: 64, at: [220, 75], level: "lower" },
    { kind: "pickup", id: 65, at: [105, 172], level: "upper" },
    { kind: "pickup", id: 66, at: [255, 162], level: "upper" },
    { kind: "pickup", id: 67, at: [195, 75], level: "lower" },
    { kind: "pickup", id: 68, at: [232, 52], level: "lower" },
  ],
};
