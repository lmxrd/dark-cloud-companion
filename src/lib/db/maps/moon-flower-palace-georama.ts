// Moon Flower Palace's Georama: its tasks show a picture of where the parts go rather than a list,
// and the town is done when it looks like them. North is the palace door. The Road to Golbad runs
// from it to the exit, lined with Moon Columns; the Fountain sits in the middle where a road crosses
// it; a Petal Stream runs down each side, Starlight Stairs where the road crosses them; the Palace
// Stairs sit on the east stream between the Silver Benches; Flower Beds by the streams, the Hall of
// Sorrow south-west, the Stardust Pond south-east. The Camellia Trees may go anywhere they fit: here
// either side of the palace door. The parts placed one by one are things' shapes linked to their
// pages.
import { ellipse, linked, path, rect, type MapShape, type TownMap } from "./shapes";

const part = (id: string) => ({ kind: "georama", id });

const columns: MapShape[] = [52, 100, 148, 196, 324, 372, 420, 468].flatMap((y) => [
  ellipse("building", 274, y, 8, 8),
  ellipse("building", 366, y, 8, 8),
]);

export const moonFlowerPalaceGeorama: Omit<TownMap, "pins"> = {
  width: 640,
  height: 600,
  shapes: [
    // The cross road and the Road to Golbad.
    rect("ground", 20, 246, 600, 32, 4),
    rect("ground", 290, 30, 60, 520, 4),
    ...columns,
    rect("ground", 262, 212, 116, 100, 6),
    // The Petal Streams and the stairs on them.
    path(
      "water",
      [
        [130, 34],
        [130, 410],
      ],
      16,
    ),
    path(
      "water",
      [
        [510, 34],
        [510, 410],
      ],
      16,
    ),
    rect("thing", 98, 244, 64, 36, 4),
    rect("thing", 478, 244, 64, 36, 4),
    rect("thing", 482, 70, 56, 52, 6),
    // The Hall of Sorrow and the Stardust Pond.
    rect("building", 22, 420, 238, 120, 8),
    ellipse("water", 512, 472, 66, 66),
    rect("thing", 296, 14, 48, 16, 3),
    rect("thing", 296, 548, 48, 16, 3),
    // The parts placed one by one.
    linked(part("fountain"), ellipse("water", 320, 262, 24, 24)),
    ...[458, 562].map((x) => linked(part("silver-bench"), rect("thing", x - 6, 80, 12, 34, 2))),
    ...[
      [75, 97],
      [185, 97],
      [75, 167],
      [185, 167],
      [445, 333],
      [569, 333],
    ].map(([x, y]) => linked(part("flower-bed"), rect("thing", x! - 16, y! - 16, 32, 32, 4))),
    ...[238, 402].map((x) => linked(part("camellia-tree"), ellipse("thing", x, 34, 18, 18))),
  ],
  labels: [
    { text: "Palace door", x: 430, y: 14, anchor: "start" },
    { text: "Exit", x: 356, y: 557, anchor: "start" },
    { text: "Fountain", x: 320, y: 330 },
    { text: "Road to Golbad and Moon Columns", x: 284, y: 586, anchor: "end" },
    { text: "Petal Stream", x: 140, y: 48, anchor: "start" },
    { text: "Starlight Stairs", x: 130, y: 298 },
    { text: "Starlight Stairs", x: 510, y: 228 },
    { text: "Palace Stairs", x: 510, y: 140 },
    { text: "Silver Benches", x: 510, y: 162 },
    { text: "Flower Beds", x: 130, y: 206 },
    { text: "Flower Beds", x: 510, y: 372 },
    { text: "Camellia Trees", x: 214, y: 34, anchor: "end" },
    { text: "Hall of Sorrow", x: 141, y: 480 },
    { text: "Stardust Pond", x: 512, y: 472 },
  ],
};
