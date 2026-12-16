// Gundorada Workshop: three floors round one shaft, each over the one below. The 1st floor goes all
// the way round, with the Time Gate at its foot and G-Weapons and G-Tools at its head; the 2nd and 3rd
// floors are horseshoes over it, following its ring, G-Parts on the 2nd and the Operations Room on the
// 3rd.
import { ellipse, onLevel, path, rect, type TownMap } from "./shapes";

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
      ellipse("thing", 155, 392, 11, 11),
    ]),
    ...onLevel("2f", [
      path("ground", [
        [37.1, 320, 0, 0, -50.5, -80.2],
        [70.5, 70.2, -69.6, 62.9, 69.6, -62.9],
        [313.5, 70.2, -69.6, -62.9, 69.6, 62.9],
        [346.9, 320, 50.5, -80.2, 0, 0],
        [265.9, 320, 0, 0, 41.6, -34.3],
        [307.6, 172.8, 16.7, 53.7, -16.7, -53.7],
        [192, 83, 52.3, 0, -52.3, -0],
        [76.4, 172.8, 16.7, -53.7, -16.7, 53.7],
        [118.1, 320, -41.6, -34.3, 0, 0],
      ]),
      rect("building", 250, 22, 62, 34, 4),
    ]),
    ...onLevel("3f", [
      path("ground", [
        [37.1, 320, 0, 0, -50.5, -80.2],
        [70.5, 70.2, -69.6, 62.9, 69.6, -62.9],
        [313.5, 70.2, -69.6, -62.9, 69.6, 62.9],
        [346.9, 320, 50.5, -80.2, 0, 0],
        [265.9, 320, 0, 0, 41.6, -34.3],
        [307.6, 172.8, 16.7, 53.7, -16.7, -53.7],
        [192, 83, 52.3, 0, -52.3, -0],
        [76.4, 172.8, 16.7, -53.7, -16.7, 53.7],
        [118.1, 320, -41.6, -34.3, 0, 0],
      ]),
      rect("building", 161, 22, 62, 34, 4),
    ]),
  ],
  labels: [
    { text: "G-Weapons", x: 103, y: 10, level: "1f" },
    { text: "G-Tools", x: 281, y: 10, level: "1f" },
    { text: "Time Gate", x: 155, y: 420, level: "1f" },
    { text: "G-Parts", x: 281, y: 10, level: "2f" },
    { text: "Operations Room", x: 192, y: 10, level: "3f" },
  ],
  // The Time Gate: where the world map arrives, and the way back to the present.
  doors: [
    {
      id: "time-gate",
      at: [155, 392],
      level: "1f",
      name: "Time Gate",
      to: { map: "heim-rada/georama", door: "time-gate" },
    },
  ],
  pins: [
    { kind: "pickup", id: 47, at: [322, 356], level: "1f" },
    { kind: "pickup", id: 48, at: [359, 229], level: "1f" },
    { kind: "pickup", id: 49, at: [350, 187], level: "1f" },
    { kind: "pickup", id: 50, at: [315, 107], level: "1f" },
    { kind: "pickup", id: 51, at: [345, 277], level: "2f" },
    { kind: "pickup", id: 52, at: [79, 85], level: "1f" },
    { kind: "pickup", id: 53, at: [322, 94], level: "2f" },
    { kind: "pickup", id: 54, at: [32, 316], level: "1f" },
    { kind: "pickup", id: 55, at: [297, 90], level: "2f" },
    { kind: "pickup", id: 56, at: [36, 190], level: "2f" },
    { kind: "pickup", id: 57, at: [205, 44], level: "3f" },
    { kind: "pickup", id: 58, at: [334, 172], level: "3f" },
    { kind: "pickup", id: 59, at: [36, 286], level: "2f" },
    { kind: "pickup", id: 60, at: [31, 154], level: "3f" },
    { kind: "pickup", id: 61, at: [159, 52], level: "2f" },
    { kind: "pickup", id: 62, at: [142, 43], level: "3f" },
    { kind: "pickup", id: 81, at: [254, 64], level: "1f" },
    { kind: "pickup", id: 82, at: [30, 167], level: "2f" },
    { kind: "pickup", id: 83, at: [25, 242], level: "1f" },
    { kind: "pickup", id: 84, at: [112, 111], level: "2f" },
    { kind: "pickup", id: 85, at: [72, 168], level: "1f" },
    { kind: "pickup", id: 86, at: [298, 72], level: "2f" },
    { kind: "pickup", id: 87, at: [115, 77], level: "1f" },
    { kind: "pickup", id: 88, at: [270, 78], level: "1f" },
    { kind: "pickup", id: 89, at: [264, 72], level: "2f" },
  ],
};
