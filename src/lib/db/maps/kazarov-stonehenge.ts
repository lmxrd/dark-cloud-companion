// Kazarov Stonehenge: a circle of standing stones with the four altars (earth, fire, water and wind)
// round its middle; the train station in the south and the way on to the Moon Flower Palace in the
// east. Laid out our own way.
import { ellipse, named, path, regular, rect, type MapShape, type TownMap } from "./shapes";

/** The standing stones round the circle. */
const stones: MapShape[] = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * 2 * Math.PI;
  return rect(
    "building",
    Math.round(410 + 150 * Math.cos(a)) - 10,
    Math.round(250 + 150 * Math.sin(a)) - 10,
    20,
    20,
    3,
  );
});
/** The four altars round the middle. */
const altars: MapShape[] = [0, 1, 2, 3].map((i) => {
  const a = (i / 4) * 2 * Math.PI + Math.PI / 4;
  return regular(
    "thing",
    Math.round(410 + 70 * Math.cos(a)),
    Math.round(250 + 70 * Math.sin(a)),
    14,
    4,
  );
});

export const kazarovStonehenge: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    ellipse("ground", 410, 250, 190, 190),
    ellipse("ground", 410, 250, 160, 160, [140, 140]),
    ...stones,
    ...altars,
    named("Stonehenge", ellipse("thing", 410, 250, 24, 24)),
    // The railway and the station, and the way on.
    path(
      "thing",
      [
        [0, 510],
        [820, 510],
      ],
      6,
    ),
    named("Train station", rect("building", 360, 450, 100, 40, 4)),
    path(
      "ground",
      [
        [410, 450],
        [410, 440],
      ],
      22,
    ),
    path(
      "ground",
      [
        [600, 250],
        [820, 250],
      ],
      26,
    ),
  ],
  labels: [
    { text: "The four altars", x: 410, y: 160 },
    { text: "To the Moon Flower Palace", x: 800, y: 228, anchor: "end" },
  ],
  doors: [{ id: "station", at: [410, 430], name: "Train station", to: { map: "world" } }],
  pins: [],
};
