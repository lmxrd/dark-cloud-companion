// Jurak Mall: the upper area, walkways out to Jurak Arms, Mushroom Burgers and the Golden Eggs, and
// beside it the lower area, a clearing with the Time Gate and Woody Tailor up a ladder at its head.
import { band, circle, ellipse, rect, type TownMap } from "./shapes";

export const jurakMall: TownMap = {
  width: 600,
  height: 520,
  shapes: [
    // The upper area.
    band("ground", 10, 210, 240, 200, 22),
    band("ground", 75, 120, 75, 205, 18),
    band("ground", 150, 120, 150, 290, 16),
    band("ground", 225, 105, 225, 200, 18),
    band("ground", 60, 215, 15, 300, 18),
    rect("building", 48, 80, 54, 42, 6),
    rect("building", 120, 72, 62, 48, 6),
    circle("thing", 225, 92, 18),
    // The lower area.
    ellipse("ground", 438, 300, 145, 205),
    band("ground", 440, 20, 440, 110, 18),
    rect("building", 445, 40, 75, 50, 6),
    band("ground", 360, 225, 400, 110, 18),
    circle("thing", 490, 370, 10),
  ],
  labels: [
    { text: "Upper area", x: 130, y: 330 },
    { text: "Jurak Arms", x: 75, y: 62 },
    { text: "Mushroom Burgers", x: 151, y: 52 },
    { text: "Golden Eggs", x: 225, y: 130 },
    { text: "Lower area", x: 438, y: 290 },
    { text: "Woody Tailor", x: 528, y: 30, anchor: "start" },
    { text: "Time Gate", x: 490, y: 395 },
  ],
  // The Time Gate: where the world map arrives, and the way back to the present.
  doors: [
    {
      id: "time-gate",
      at: [490, 370],
      name: "Time Gate",
      to: { map: "sindain/georama", door: "time-gate" },
    },
  ],
  pins: [
    { kind: "pickup", id: 4, at: [495, 255] },
    { kind: "pickup", id: 5, at: [355, 362] },
    { kind: "pickup", id: 6, at: [523, 318] },
    { kind: "pickup", id: 7, at: [398, 140] },
    { kind: "pickup", id: 8, at: [542, 225] },
    { kind: "pickup", id: 9, at: [542, 200] },
    { kind: "pickup", id: 10, at: [418, 380] },
    { kind: "pickup", id: 11, at: [505, 110] },
    { kind: "pickup", id: 12, at: [335, 265] },
    { kind: "pickup", id: 13, at: [420, 70] },
    { kind: "pickup", id: 63, at: [550, 252] },
    { kind: "pickup", id: 64, at: [490, 75] },
    { kind: "pickup", id: 65, at: [75, 102] },
    { kind: "pickup", id: 66, at: [225, 92] },
    { kind: "pickup", id: 67, at: [465, 75] },
    { kind: "pickup", id: 68, at: [502, 52] },
  ],
};
