// Moon Flower Palace's foyer: the round hall, with the entrance at its foot and the staircase in the
// middle, and the balcony over it, which runs round from the top of the stairs to the door to the
// dungeon.
import { onLevel, path, rect, type TownMap } from "./shapes";

export const moonFlowerPalace: TownMap = {
  width: 400,
  height: 380,
  levels: [
    { id: "ground", name: "Ground floor" },
    { id: "balcony", name: "Balcony" },
  ],
  shapes: [
    ...onLevel("ground", [
      path("ground", [
        [352.3, 228.5],
        [308.8, 303.8],
        [233.5, 347.3],
        [146.5, 347.3],
        [71.2, 303.8],
        [27.7, 228.5],
        [27.7, 141.5],
        [71.2, 66.2],
        [146.5, 22.7],
        [233.5, 22.7],
        [308.8, 66.2],
        [352.3, 141.5],
      ]),
      rect("thing", 152, 88, 66, 130, 4),
      rect("thing", 160, 332, 60, 14, 3),
      rect("building", 118, 316, 24, 16, 3),
      rect("building", 238, 316, 24, 16, 3),
    ]),
    ...onLevel("balcony", [
      // Round the hall's wall from one side to the other, and round the stairs inside.
      path("ground", [
        [27.7, 230],
        [27.7, 141.5],
        [71.2, 66.2],
        [146.5, 22.7],
        [233.5, 22.7],
        [308.8, 66.2],
        [352.3, 141.5],
        [352.3, 230],
        [277, 230],
        [277, 185, 0, 0, 0, -38.7],
        [190, 115, -48.1, 0],
        [103, 185, 0, -38.7, 0, 0],
        [103, 230],
      ]),
      rect("thing", 162, 125, 56, 62, 4),
      rect("thing", 162, 16, 56, 14, 3),
    ]),
  ],
  labels: [
    { text: "Entrance", x: 190, y: 360, level: "ground" },
    { text: "Stairs up", x: 185, y: 238, level: "ground" },
    { text: "To the dungeon", x: 190, y: 46, level: "balcony" },
    { text: "Stairs down", x: 190, y: 203, level: "balcony" },
  ],
  // Out of the entrance to the train station: where the world map arrives, and the way back to it.
  doors: [
    {
      id: "moon-flower-palace",
      at: [190, 23],
      level: "balcony",
      name: "To the dungeon",
      to: { map: "moon-flower-palace/dungeon", door: "entrance" },
    },
    {
      id: "station",
      at: [190, 339],
      level: "ground",
      name: "To the train station",
      to: { map: "world" },
    },
  ],
  pins: [
    { kind: "pickup", id: 90, at: [128, 300], level: "ground" },
    { kind: "pickup", id: 91, at: [252, 300], level: "ground" },
    { kind: "pickup", id: 92, at: [322, 210], level: "ground" },
    { kind: "pickup", id: 93, at: [318, 158], level: "ground" },
    { kind: "pickup", id: 94, at: [295, 108], level: "ground" },
    { kind: "pickup", id: 95, at: [255, 68], level: "ground" },
    { kind: "pickup", id: 96, at: [58, 210], level: "ground" },
    { kind: "pickup", id: 97, at: [62, 158], level: "ground" },
    { kind: "pickup", id: 98, at: [85, 108], level: "ground" },
    { kind: "pickup", id: 99, at: [125, 68], level: "ground" },
    { kind: "pickup", id: 100, at: [305, 215], level: "balcony" },
    { kind: "pickup", id: 101, at: [290, 165], level: "balcony" },
    { kind: "pickup", id: 102, at: [265, 120], level: "balcony" },
    { kind: "pickup", id: 103, at: [228, 87], level: "balcony" },
    { kind: "pickup", id: 104, at: [75, 215], level: "balcony" },
    { kind: "pickup", id: 105, at: [90, 165], level: "balcony" },
    { kind: "pickup", id: 106, at: [115, 120], level: "balcony" },
    { kind: "pickup", id: 107, at: [152, 87], level: "balcony" },
    { kind: "pickup", id: 108, at: [232, 202], level: "ground" },
    { kind: "pickup", id: 109, at: [138, 202], level: "ground" },
    { kind: "pickup", id: 110, at: [138, 150], level: "ground" },
    { kind: "pickup", id: 111, at: [232, 150], level: "ground" },
  ],
};
