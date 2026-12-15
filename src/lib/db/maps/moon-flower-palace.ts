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
  pins: [
    { kind: "pickup", id: 90, at: [128, 590] },
    { kind: "pickup", id: 91, at: [252, 590] },
    { kind: "pickup", id: 92, at: [322, 500] },
    { kind: "pickup", id: 93, at: [318, 448] },
    { kind: "pickup", id: 94, at: [295, 398] },
    { kind: "pickup", id: 95, at: [255, 358] },
    { kind: "pickup", id: 96, at: [58, 500] },
    { kind: "pickup", id: 97, at: [62, 448] },
    { kind: "pickup", id: 98, at: [85, 398] },
    { kind: "pickup", id: 99, at: [125, 358] },
    { kind: "pickup", id: 100, at: [305, 240] },
    { kind: "pickup", id: 101, at: [290, 190] },
    { kind: "pickup", id: 102, at: [265, 145] },
    { kind: "pickup", id: 103, at: [228, 112] },
    { kind: "pickup", id: 104, at: [75, 240] },
    { kind: "pickup", id: 105, at: [90, 190] },
    { kind: "pickup", id: 106, at: [115, 145] },
    { kind: "pickup", id: 107, at: [152, 112] },
    { kind: "pickup", id: 108, at: [232, 492] },
    { kind: "pickup", id: 109, at: [138, 492] },
    { kind: "pickup", id: 110, at: [138, 400] },
    { kind: "pickup", id: 111, at: [232, 400] },
  ],
};
