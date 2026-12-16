// Starlight Temple: four platforms in a diamond round a middle one, walkways joining them, a building
// or the Time Gate out from each; the Moon Crystal's floor above the middle, up a stair from the
// walkway to Star Items.
import { colored, ellipse, onLevel, path, rect, regular, type TownMap } from "./shapes";

export const starlightTemple: TownMap = {
  width: 620,
  height: 540,
  levels: [
    { id: "temple", name: "Temple" },
    { id: "moon", name: "Moon Crystal" },
  ],
  shapes: [
    ...onLevel("temple", [
      // Walkways first, so that the floors sit on them.
      path(
        "ground",
        [
          [300, 140],
          [170, 260],
        ],
        20,
      ),
      path(
        "ground",
        [
          [300, 140],
          [430, 260],
        ],
        20,
      ),
      path(
        "ground",
        [
          [300, 380],
          [170, 260],
        ],
        20,
      ),
      path(
        "ground",
        [
          [300, 380],
          [430, 260],
        ],
        20,
      ),
      path(
        "ground",
        [
          [200, 260],
          [400, 260],
        ],
        18,
      ),
      path(
        "ground",
        [
          [300, 170],
          [300, 350],
        ],
        18,
      ),
      path(
        "ground",
        [
          [300, 70],
          [300, 112],
        ],
        22,
      ),
      path(
        "ground",
        [
          [140, 260],
          [108, 260],
        ],
        22,
      ),
      path(
        "ground",
        [
          [460, 260],
          [492, 260],
        ],
        22,
      ),
      path(
        "ground",
        [
          [300, 408],
          [300, 442],
        ],
        22,
      ),
      path("ground", [
        [327.7, 151.5],
        [311.5, 167.7],
        [288.5, 167.7],
        [272.3, 151.5],
        [272.3, 128.5],
        [288.5, 112.3],
        [311.5, 112.3],
        [327.7, 128.5],
      ]),
      path("ground", [
        [197.7, 271.5],
        [181.5, 287.7],
        [158.5, 287.7],
        [142.3, 271.5],
        [142.3, 248.5],
        [158.5, 232.3],
        [181.5, 232.3],
        [197.7, 248.5],
      ]),
      path("ground", [
        [457.7, 271.5],
        [441.5, 287.7],
        [418.5, 287.7],
        [402.3, 271.5],
        [402.3, 248.5],
        [418.5, 232.3],
        [441.5, 232.3],
        [457.7, 248.5],
      ]),
      path("ground", [
        [327.7, 391.5],
        [311.5, 407.7],
        [288.5, 407.7],
        [272.3, 391.5],
        [272.3, 368.5],
        [288.5, 352.3],
        [311.5, 352.3],
        [327.7, 368.5],
      ]),
      // The middle platform, where the walkways cross.
      regular("ground", 300, 260, 30, 8, 22.5),
      rect("building", 240, 14, 120, 56),
      rect("building", 16, 215, 92, 90),
      rect("building", 492, 215, 92, 90),
      rect("ground", 230, 440, 140, 74),
      rect("thing", 278, 468, 44, 18, 4),
    ]),
    // The Moon Crystal's floor, over the middle, and its stairs down onto the walkway to Star Items,
    // over the walkway below.
    ...onLevel("moon", [
      rect("ground", 285, 166, 30, 24, 2),
      regular("ground", 300, 260, 84, 8, 22.5),
      colored("blue", ellipse("thing", 300, 260, 20, 20)),
    ]),
  ],
  labels: [
    { text: "Star Items", x: 368, y: 42, anchor: "start", level: "temple" },
    { text: "Starlight Weapons", x: 16, y: 324, anchor: "start", level: "temple" },
    { text: "Lao Chao's Bistro", x: 584, y: 324, anchor: "end", level: "temple" },
    { text: "Time Gate", x: 300, y: 530, level: "temple" },
    { text: "Moon Crystal", x: 392, y: 200, anchor: "start", level: "moon" },
  ],
  // The Time Gate: where the world map arrives, and the way back to the present.
  doors: [
    {
      id: "time-gate",
      at: [300, 477],
      level: "temple",
      name: "Time Gate",
      to: { map: "balance-valley/georama", door: "time-gate" },
    },
  ],
  pins: [
    { kind: "pickup", id: 14, at: [300, 240], level: "temple" },
    { kind: "pickup", id: 15, at: [300, 282], level: "temple" },
    { kind: "pickup", id: 16, at: [300, 425], level: "temple" },
    { kind: "pickup", id: 17, at: [124, 260], level: "temple" },
    { kind: "pickup", id: 18, at: [476, 260], level: "temple" },
    { kind: "pickup", id: 19, at: [300, 92], level: "temple" },
    { kind: "pickup", id: 20, at: [348, 500], level: "temple" },
    { kind: "pickup", id: 21, at: [300, 58], level: "temple" },
    { kind: "pickup", id: 22, at: [252, 456], level: "temple" },
    { kind: "pickup", id: 23, at: [40, 286], level: "temple" },
    { kind: "pickup", id: 24, at: [252, 498], level: "temple" },
    { kind: "pickup", id: 25, at: [540, 238], level: "temple" },
    { kind: "pickup", id: 26, at: [540, 266], level: "temple" },
    { kind: "pickup", id: 27, at: [562, 290], level: "temple" },
    { kind: "pickup", id: 69, at: [300, 30], level: "temple" },
    { kind: "pickup", id: 71, at: [330, 30], level: "temple" },
    { kind: "pickup", id: 72, at: [86, 232], level: "temple" },
    { kind: "pickup", id: 73, at: [270, 30], level: "temple" },
    { kind: "photo", id: "moon-crystal", at: [300, 260], level: "moon" },
    { kind: "pickup", id: 28, at: [300, 206], level: "moon" },
    { kind: "pickup", id: 29, at: [247, 232], level: "moon" },
    { kind: "pickup", id: 70, at: [300, 311], level: "moon" },
    { kind: "pickup", id: 74, at: [347, 294], level: "moon" },
  ],
};
