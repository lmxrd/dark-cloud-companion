// Gundorada Workshop: three floors round one shaft, each over the one below. The 1st floor goes all
// the way round, with the Time Gate at its foot and G-Weapons and G-Tools at its head; the 2nd and 3rd
// floors are arches over it that end where it does, G-Parts on the 2nd and the Operations Room on the
// 3rd.
import { circle, ellipse, onLevel, path, rect, type TownMap } from "./shapes";

export const gundoradaWorkshop: TownMap = {
  width: 390,
  height: 445,
  levels: [
    { id: "1f", name: "1st floor" },
    { id: "2f", name: "2nd floor" },
    { id: "3f", name: "3rd floor" },
  ],
  shapes: [
    ...onLevel("1f", [
      ellipse("ground", 192, 215, 185, 192, [122, 132]),
      rect("building", 72, 22, 62, 34, 4),
      rect("building", 250, 22, 62, 34, 4),
      circle("thing", 192, 402, 11),
    ]),
    ...onLevel("2f", [
      path("ground", [
        [4, 407],
        [4, 257, 0, 0, 0, -82.8],
        [192, 107, 103.8, 0],
        [380, 257, 0, -82.8, 0, 0],
        [380, 407],
        [322, 407],
        [322, 257, 0, 0, 0, -50.8],
        [192, 165, -71.8, 0],
        [62, 257, 0, -50.8, 0, 0],
        [62, 407],
      ]),
      rect("building", 257, 111, 62, 34, 4),
    ]),
    ...onLevel("3f", [
      path("ground", [
        [4, 407],
        [4, 257, 0, 0, 0, -82.8],
        [192, 107, 103.8, 0],
        [380, 257, 0, -82.8, 0, 0],
        [380, 407],
        [322, 407],
        [322, 257, 0, 0, 0, -50.8],
        [192, 165, -71.8, 0],
        [62, 257, 0, -50.8, 0, 0],
        [62, 407],
      ]),
      rect("building", 161, 104, 62, 34, 4),
    ]),
  ],
  labels: [
    { text: "G-Weapons", x: 103, y: 10, level: "1f" },
    { text: "G-Tools", x: 281, y: 10, level: "1f" },
    { text: "Time Gate", x: 192, y: 430, level: "1f" },
    { text: "G-Parts", x: 288, y: 97, level: "2f" },
    { text: "Operations Room", x: 192, y: 90, level: "3f" },
  ],
  // The Time Gate: where the world map arrives, and the way back to the present.
  doors: [
    {
      id: "time-gate",
      at: [192, 402],
      level: "1f",
      name: "Time Gate",
      to: { map: "heim-rada/georama", door: "time-gate" },
    },
  ],
  pins: [
    { kind: "pickup", id: 47, at: [325, 345], level: "1f" },
    { kind: "pickup", id: 48, at: [362, 220], level: "1f" },
    { kind: "pickup", id: 49, at: [348, 172], level: "1f" },
    { kind: "pickup", id: 50, at: [318, 85], level: "1f" },
    { kind: "pickup", id: 51, at: [337, 387], level: "2f" },
    { kind: "pickup", id: 52, at: [78, 70], level: "1f" },
    { kind: "pickup", id: 53, at: [345, 179], level: "2f" },
    { kind: "pickup", id: 54, at: [30, 318], level: "1f" },
    { kind: "pickup", id: 55, at: [319, 163], level: "2f" },
    { kind: "pickup", id: 56, at: [29, 272], level: "2f" },
    { kind: "pickup", id: 57, at: [207, 154], level: "3f" },
    { kind: "pickup", id: 58, at: [352, 280], level: "3f" },
    { kind: "pickup", id: 59, at: [29, 383], level: "2f" },
    { kind: "pickup", id: 60, at: [32, 259], level: "3f" },
    { kind: "pickup", id: 61, at: [157, 135], level: "2f" },
    { kind: "pickup", id: 62, at: [137, 162], level: "3f" },
    { kind: "pickup", id: 81, at: [262, 64], level: "1f" },
    { kind: "pickup", id: 82, at: [29, 237], level: "2f" },
    { kind: "pickup", id: 83, at: [26, 240], level: "1f" },
    { kind: "pickup", id: 84, at: [102, 175], level: "2f" },
    { kind: "pickup", id: 85, at: [72, 160], level: "1f" },
    { kind: "pickup", id: 86, at: [297, 159], level: "2f" },
    { kind: "pickup", id: 87, at: [112, 64], level: "1f" },
    { kind: "pickup", id: 88, at: [290, 72], level: "1f" },
    { kind: "pickup", id: 89, at: [273, 151], level: "2f" },
  ],
};
