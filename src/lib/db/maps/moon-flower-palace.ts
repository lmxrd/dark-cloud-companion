// Moon Flower Palace's foyer: the balcony above, which runs round from the stairs down to the door
// to the dungeon, and the round hall below it, with the entrance at its foot and the staircase in
// the middle.
import { arch, polygon, rect, type TownMap } from "./shapes";

export const moonFlowerPalace: TownMap = {
  width: 400,
  height: 670,
  shapes: [
    arch("floor", 190, 210, [145, 128], 58, 45),
    rect("landmark", 162, 150, 56, 62, 4),
    rect("landmark", 162, 70, 56, 14, 3),
    polygon("floor", 190, 475, 168, 12),
    rect("landmark", 152, 378, 66, 130, 4),
    rect("landmark", 160, 622, 60, 14, 3),
    rect("building", 118, 606, 24, 16, 3),
    rect("building", 238, 606, 24, 16, 3),
  ],
  labels: [
    { text: "Balcony", x: 190, y: 280 },
    { text: "To the dungeon", x: 190, y: 56 },
    { text: "Stairs down", x: 190, y: 228 },
    { text: "Ground floor", x: 190, y: 550 },
    { text: "Entrance", x: 190, y: 650 },
    { text: "Stairs up", x: 185, y: 528 },
  ],
  pins: {
    90: [128, 590],
    91: [252, 590],
    92: [322, 500],
    93: [318, 448],
    94: [295, 398],
    95: [255, 358],
    96: [58, 500],
    97: [62, 448],
    98: [85, 398],
    99: [125, 358],
    100: [305, 240],
    101: [290, 190],
    102: [265, 145],
    103: [228, 112],
    104: [75, 240],
    105: [90, 190],
    106: [115, 145],
    107: [152, 112],
    108: [232, 492],
    109: [138, 492],
    110: [138, 400],
    111: [232, 400],
  },
};
