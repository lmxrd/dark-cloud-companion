// The world: each place where it lies on the game's world map, as the places stand to each other (not
// the land's outline, which is drawn our own simple way). Palm Brinks in the south-east, Sindain in the
// middle, Veniccio west of it and Balance Valley south of Veniccio, Heim Rada in the north, Kazarov
// east of it, the Moon Flower Palace east of Kazarov. A road joins the places in the order the story
// reaches them; each future town lies beside the present town whose Time Gate leads to it, and each
// dungeon beside the place it is reached from. A town with a map of its own leads to it, a town of
// the present always to its train station (its door `station`) and a future town to its Time Gate
// (`time-gate`), each leading back here; a dungeon leads to its map, at its entrance; every town and
// dungeon links to its page.
import {
  ellipse,
  leadsTo,
  linked,
  path,
  regular,
  rect,
  type MapLabel,
  type MapShape,
  type TownMap,
} from "./shapes";
import type { Point } from "@/lib/maps/shapes";
import { ENTRANCE, STATION, TIME_GATE, dungeonMapId } from "./ids";
import { TOWN_MAPS } from "./town-maps";

/** The places of the present, in the order the story reaches them, where they lie. */
const PRESENT: [id: string, name: string, at: Point][] = [
  ["palm-brinks", "Palm Brinks", [560, 420]],
  ["sindain", "Sindain", [400, 295]],
  ["balance-valley", "Balance Valley", [250, 385]],
  ["veniccio", "Veniccio", [215, 265]],
  ["heim-rada", "Heim Rada", [330, 115]],
  ["kazarov-stonehenge", "Kazarov Stonehenge", [465, 150]],
  ["moon-flower-palace", "Moon Flower Palace", [590, 215]],
];
/** Each future town, beside the present town whose Time Gate leads to it. */
const FUTURE: [id: string, name: string, at: Point, from: string][] = [
  ["jurak-mall", "Jurak Mall", [400, 385], "sindain"],
  ["starlight-temple", "Starlight Temple", [175, 450], "balance-valley"],
  ["luna-lab", "Luna Lab", [120, 205], "veniccio"],
  ["gundorada-workshop", "Gundorada Workshop", [205, 80], "heim-rada"],
];
/** Each dungeon beside the place it is reached from, a path between them. */
const DUNGEONS: [id: string, name: string, at: Point, from: string][] = [
  ["underground-channel", "Underground Channel", [625, 460], "palm-brinks"],
  ["zelmite-mine", "Zelmite Mine", [640, 385], "palm-brinks"],
  ["rainbow-butterfly-wood", "Rainbow Butterfly Wood", [510, 300], "sindain"],
  ["starlight-canyon", "Starlight Canyon", [320, 455], "balance-valley"],
  ["oceans-roar-cave", "Ocean's Roar Cave", [95, 345], "veniccio"],
  ["mount-gundor", "Mount Gundor", [410, 60], "heim-rada"],
  ["moon-flower-palace", "Moon Flower Palace", [655, 165], "moon-flower-palace"],
];
/** The towns with a map of their own in the app's maps. */
const MAPPED = new Set(Object.keys(TOWN_MAPS));
const R = 18;

export { STATION, TIME_GATE };
const PRESENT_IDS = new Set(PRESENT.map(([id]) => id));
const leading = (id: string, s: MapShape) =>
  linked(
    { kind: "town", id },
    MAPPED.has(id) ? leadsTo({ map: id, door: PRESENT_IDS.has(id) ? STATION : TIME_GATE }, s) : s,
  );
const at = (id: string) => PRESENT.find(([x]) => x === id)![2];
/** A way between two places, from the edge of one to the edge of the other. */
function way([x1, y1]: Point, [x2, y2]: Point, w: number): MapShape {
  const d = Math.hypot(x2 - x1, y2 - y1);
  const [ux, uy] = [(x2 - x1) / d, (y2 - y1) / d];
  const r = (n: number) => Math.round(n);
  return path(
    "building",
    [
      [r(x1 + ux * R), r(y1 + uy * R)],
      [r(x2 - ux * R), r(y2 - uy * R)],
    ],
    w,
  );
}

export const world: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    // The sea, and the land the places lie on.
    rect("water", 0, 0, 820, 540, 0),
    path("ground", [
      [90, 50],
      [300, 30],
      [520, 60],
      [690, 130],
      [720, 270],
      [680, 480],
      [480, 515],
      [150, 510],
      [60, 410],
      [50, 190],
    ]),
    // The road in the story's order, and the Time Gates to the future.
    ...PRESENT.slice(1).map(([, , p], i) => way(PRESENT[i]![2], p, 8)),
    ...FUTURE.map(([, , p, from]) => way(at(from), p, 4)),
    ...DUNGEONS.map(([, , p, from]) => way(at(from), p, 3)),
    ...DUNGEONS.map(([id, , p, from]) =>
      linked(
        { kind: "dungeon", id },
        leadsTo(
          { map: dungeonMapId(id, from), door: ENTRANCE },
          regular("thing", p[0], p[1], 13, 4, 45),
        ),
      ),
    ),
    ...PRESENT.map(([id, , p]) => leading(id, ellipse("thing", p[0], p[1], R, R))),
    ...FUTURE.map(([id, , p]) => leading(id, regular("thing", p[0], p[1], R + 2, 6))),
  ],
  labels: [
    // Kazarov's name above it, clear of its roads.
    ...PRESENT.map(([id, name, [x, y]]): MapLabel => ({
      text: name,
      x,
      y: id === "kazarov-stonehenge" ? y - 28 : y + 36,
    })),
    ...FUTURE.map(([, name, [x, y]]): MapLabel => ({ text: name, x, y: y + 38 })),
    // A dungeon's name to its right; Ocean's Roar Cave's under it, clear of the road.
    ...DUNGEONS.map(([id, name, [x, y]]): MapLabel =>
      id === "oceans-roar-cave"
        ? { text: name, x, y: y + 30 }
        : { text: name, x: x + 18, y: y + 4, anchor: "start" },
    ),
  ],
  pins: [],
};
