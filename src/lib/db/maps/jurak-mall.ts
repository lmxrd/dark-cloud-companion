// Jurak Mall: the upper area, walkways out to Jurak Arms, Mushroom Burgers and the Golden Eggs, and
// beside it the lower area, a clearing with the Time Gate and Woody Tailor up a ladder at its head.
import { band, circle, ellipse, rect, type TownMap } from "./shapes";

export const jurakMall: TownMap = {
  width: 600,
  height: 520,
  shapes: [
    // The upper area.
    band("walkway", 10, 210, 240, 200, 22),
    band("walkway", 75, 120, 75, 205, 18),
    band("walkway", 150, 120, 150, 290, 16),
    band("walkway", 225, 105, 225, 200, 18),
    band("walkway", 60, 215, 15, 300, 18),
    rect("building", 48, 80, 54, 42, 6),
    rect("building", 120, 72, 62, 48, 6),
    circle("landmark", 225, 92, 18),
    // The lower area.
    ellipse("floor", 438, 300, 145, 205),
    band("walkway", 440, 20, 440, 110, 18),
    rect("building", 445, 40, 75, 50, 6),
    band("walkway", 360, 225, 400, 110, 18),
    circle("landmark", 490, 370, 10),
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
  pins: {
    4: [495, 255],
    5: [355, 362],
    6: [523, 318],
    7: [398, 140],
    8: [542, 225],
    9: [542, 200],
    10: [418, 380],
    11: [505, 110],
    12: [335, 265],
    13: [420, 70],
    63: [550, 252],
    64: [490, 75],
    65: [75, 102],
    66: [225, 92],
    67: [465, 75],
    68: [502, 52],
  },
};
