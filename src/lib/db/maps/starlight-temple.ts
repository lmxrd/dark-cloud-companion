// Starlight Temple: four platforms in a diamond round a middle one, walkways joining them, a building or the Time Gate
// out from each, and the Moon Crystal's level, drawn on its own at the side.
import { colored, ellipse, path, rect, regular, type TownMap } from "./shapes";

export const starlightTemple: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    // The Moon Crystal's level.
    path(
      "ground",
      [
        [105, 170],
        [105, 118],
      ],
      40,
    ),
    path("ground", [
      [192.8, 296.4],
      [141.4, 347.8],
      [68.6, 347.8],
      [17.2, 296.4],
      [17.2, 223.6],
      [68.6, 172.2],
      [141.4, 172.2],
      [192.8, 223.6],
    ]),
    colored("blue", ellipse("thing", 105, 260, 26, 26)),
    // Walkways first, so that the floors sit on them.
    path(
      "ground",
      [
        [500, 140],
        [370, 260],
      ],
      20,
    ),
    path(
      "ground",
      [
        [500, 140],
        [630, 260],
      ],
      20,
    ),
    path(
      "ground",
      [
        [500, 380],
        [370, 260],
      ],
      20,
    ),
    path(
      "ground",
      [
        [500, 380],
        [630, 260],
      ],
      20,
    ),
    path(
      "ground",
      [
        [400, 260],
        [600, 260],
      ],
      18,
    ),
    path(
      "ground",
      [
        [500, 170],
        [500, 350],
      ],
      18,
    ),
    path(
      "ground",
      [
        [500, 70],
        [500, 112],
      ],
      22,
    ),
    path(
      "ground",
      [
        [340, 260],
        [308, 260],
      ],
      22,
    ),
    path(
      "ground",
      [
        [660, 260],
        [692, 260],
      ],
      22,
    ),
    path(
      "ground",
      [
        [500, 408],
        [500, 442],
      ],
      22,
    ),
    path("ground", [
      [527.7, 151.5],
      [511.5, 167.7],
      [488.5, 167.7],
      [472.3, 151.5],
      [472.3, 128.5],
      [488.5, 112.3],
      [511.5, 112.3],
      [527.7, 128.5],
    ]),
    path("ground", [
      [397.7, 271.5],
      [381.5, 287.7],
      [358.5, 287.7],
      [342.3, 271.5],
      [342.3, 248.5],
      [358.5, 232.3],
      [381.5, 232.3],
      [397.7, 248.5],
    ]),
    path("ground", [
      [657.7, 271.5],
      [641.5, 287.7],
      [618.5, 287.7],
      [602.3, 271.5],
      [602.3, 248.5],
      [618.5, 232.3],
      [641.5, 232.3],
      [657.7, 248.5],
    ]),
    path("ground", [
      [527.7, 391.5],
      [511.5, 407.7],
      [488.5, 407.7],
      [472.3, 391.5],
      [472.3, 368.5],
      [488.5, 352.3],
      [511.5, 352.3],
      [527.7, 368.5],
    ]),
    // The middle platform, where the walkways cross.
    regular("ground", 500, 260, 30, 8, 22.5),
    rect("building", 440, 14, 120, 56),
    rect("building", 216, 215, 92, 90),
    rect("building", 692, 215, 92, 90),
    rect("ground", 430, 440, 140, 74),
    rect("thing", 478, 468, 44, 18, 4),
  ],
  labels: [
    { text: "Star Items", x: 568, y: 42, anchor: "start" },
    { text: "Starlight Weapons", x: 216, y: 324, anchor: "start" },
    { text: "Lao Chao's Bistro", x: 784, y: 324, anchor: "end" },
    { text: "Time Gate", x: 500, y: 530 },
    { text: "Moon Crystal", x: 105, y: 384 },
  ],
  // The Time Gate: where the world map arrives, and the way back to the present.
  doors: [
    {
      id: "time-gate",
      at: [500, 477],
      name: "Time Gate",
      to: { map: "balance-valley/georama", door: "time-gate" },
    },
  ],
  pins: [
    { kind: "pickup", id: 14, at: [500, 240] },
    { kind: "pickup", id: 15, at: [500, 282] },
    { kind: "pickup", id: 16, at: [500, 425] },
    { kind: "pickup", id: 17, at: [324, 260] },
    { kind: "pickup", id: 18, at: [676, 260] },
    { kind: "pickup", id: 19, at: [500, 92] },
    { kind: "pickup", id: 20, at: [548, 500] },
    { kind: "pickup", id: 21, at: [500, 58] },
    { kind: "pickup", id: 22, at: [452, 456] },
    { kind: "pickup", id: 23, at: [240, 286] },
    { kind: "pickup", id: 24, at: [452, 498] },
    { kind: "pickup", id: 25, at: [740, 238] },
    { kind: "pickup", id: 26, at: [740, 266] },
    { kind: "pickup", id: 27, at: [762, 290] },
    { kind: "pickup", id: 28, at: [105, 196] },
    { kind: "pickup", id: 29, at: [42, 226] },
    { kind: "pickup", id: 69, at: [500, 30] },
    { kind: "pickup", id: 70, at: [105, 322] },
    { kind: "pickup", id: 71, at: [530, 30] },
    { kind: "pickup", id: 72, at: [286, 232] },
    { kind: "pickup", id: 73, at: [470, 30] },
    { kind: "pickup", id: 74, at: [162, 300] },
  ],
};
