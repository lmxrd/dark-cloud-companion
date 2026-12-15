// The world: the story's way from town to town, drawn as a route rather than as the land. The towns of
// the present lie along the train line in the order the story reaches them, each future town over the
// present town whose Time Gate leads to it. A town with a map of its own leads to it; every town links
// to its page.
import {
  band,
  circle,
  leadsTo,
  linked,
  polygon,
  rect,
  type MapShape,
  type TownMap,
} from "./shapes";

const town = (id: string) => ({ kind: "town", id });

/** The towns of the present along the line, and the future town over each, if it has one. */
const PRESENT: [id: string, x: number, future?: string][] = [
  ["palm-brinks", 80],
  ["sindain", 190, "jurak-mall"],
  ["balance-valley", 300, "starlight-temple"],
  ["veniccio", 410, "luna-lab"],
  ["heim-rada", 520, "gundorada-workshop"],
  ["kazarov-stonehenge", 630],
  ["moon-flower-palace", 740],
];
/** The towns with a map of their own in the app's maps. */
const MAPPED = new Set([
  "jurak-mall",
  "starlight-temple",
  "luna-lab",
  "gundorada-workshop",
  "moon-flower-palace",
]);
const leading = (id: string, s: MapShape) =>
  linked(town(id), MAPPED.has(id) ? leadsTo({ map: id }, s) : s);

export const world: TownMap = {
  width: 820,
  height: 500,
  shapes: [
    // The future and the present.
    rect("ground", 130, 30, 450, 180, 24),
    rect("ground", 20, 250, 780, 200, 24),
    // The Time Gates, and the train line from town to town.
    ...PRESENT.flatMap(([, x, f]) => (f ? [band("building", x, 146, x, 316, 6)] : [])),
    ...PRESENT.slice(1).map(([, x], i) =>
      band("building", PRESENT[i]![1] + 24, 340, x - 24, 340, 10),
    ),
    ...PRESENT.flatMap(([id, x, f]) => [
      leading(id, circle("thing", x, 340, 24)),
      ...(f ? [leading(f, polygon("thing", x, 122, 28, 6))] : []),
    ]),
  ],
  labels: [
    { text: "The future", x: 146, y: 54, anchor: "start" },
    { text: "The present", x: 36, y: 274, anchor: "start" },
    { text: "Palm Brinks", x: 80, y: 392 },
    { text: "Sindain", x: 190, y: 392 },
    { text: "Balance Valley", x: 300, y: 392 },
    { text: "Veniccio", x: 410, y: 392 },
    { text: "Heim Rada", x: 520, y: 392 },
    { text: "Kazarov Stonehenge", x: 630, y: 420 },
    { text: "Moon Flower Palace", x: 740, y: 392 },
    { text: "Jurak Mall", x: 190, y: 182 },
    { text: "Starlight Temple", x: 300, y: 80 },
    { text: "Luna Lab", x: 410, y: 182 },
    { text: "Gundorada Workshop", x: 520, y: 80 },
    { text: "Time Gates", x: 530, y: 236, anchor: "start" },
  ],
  pins: [],
};
