// Kazarov Stonehenge: a circle of standing stones with the four altars (wind, earth, fire and water)
// inside the stones, each in its element's colour; the train station in the south. Laid out our own
// way.
import {
  colored,
  ellipse,
  named,
  path,
  regular,
  rect,
  type MapShape,
  type TownMap,
} from "./shapes";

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
/** The four altars round the middle, each in its element's colour, and their names inside them. */
const ALTARS = [
  { name: "Wind", color: "green" },
  { name: "Earth", color: "orange" },
  { name: "Fire", color: "red" },
  { name: "Water", color: "blue" },
] as const;
const at = (i: number, r: number): [number, number] => {
  const a = (i / 4) * 2 * Math.PI - (3 * Math.PI) / 4;
  return [Math.round(410 + r * Math.cos(a)), Math.round(250 + r * Math.sin(a))];
};
const altars: MapShape[] = ALTARS.map(({ color }, i) =>
  colored(color, regular("thing", ...at(i, 112), 14, 4)),
);
const altarNames = ALTARS.map(({ name }, i) => {
  const [x, y] = at(i, 74);
  return { text: name, x, y: y + 4 };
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
  ],
  labels: [...altarNames],
  doors: [{ id: "station", at: [410, 430], name: "Train station", to: { map: "world" } }],
  pins: [],
};
