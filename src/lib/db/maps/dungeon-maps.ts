// A dungeon's map: its floors where the game's overview of the dungeon puts them, on a grid (each
// floor's cell, `sections.mapX`/`mapY`), joined as their exits lead, numbered as the game numbers them,
// a floor to a spot linked to its page. Floors are made anew on every visit, so they are drawn as stops,
// not as their layouts: a boss fight a square, with the room it is fought in beside it where known; the
// way a Sun, Moon or Star exit takes marked on it; the entrance where the overview has it, joined to
// the first floor, and the exit after the last floor of a dungeon left by a way of its own (the
// Underground Channel). Each chapter's name is beside the first floor played in it.
import type { Dungeon, Section } from "@/lib/gamedata/types";
import type { EXIT_TYPES } from "@/db/schema";
import { ENTRANCE } from "./ids";
import {
  colored,
  ellipse,
  linked,
  named,
  path,
  rect,
  type MapLabel,
  type MapShape,
  type TownMap,
} from "./shapes";

const CELL = 100;
const MARGIN = 70;
/** Room under the map for the zoom buttons. */
const BOTTOM = 40;

/** A floor's exit: the floor it leads to, and which exit it is. */
export type Exit = { from: string; to: string; type: (typeof EXIT_TYPES)[number] };

/** The colour and name of the way each exit other than the normal one takes. */
const WAYS = {
  sun: { color: "orange", name: "Sun" },
  moon: { color: "blue", name: "Moon" },
  star: { color: "yellow", name: "Star" },
} as const;

/** The map of a dungeon entered from `area` (its door there named after the dungeon). */
export function dungeonMap(
  dungeon: Pick<Dungeon, "id" | "entranceX" | "entranceY" | "exitX" | "exitY">,
  area: string,
  /** Its floors and boss fights, in play order. */
  floors: Section[],
  /** The exits between them. */
  exits: Exit[],
): TownMap {
  const at = (c: number) => MARGIN + c * CELL;
  const cell = new Map(floors.map((f) => [f.id, { x: f.mapX ?? 0, y: f.mapY ?? 0 }]));
  const entrance = { x: dungeon.entranceX, y: dungeon.entranceY };
  const exit =
    dungeon.exitX != null && dungeon.exitY != null
      ? { x: dungeon.exitX, y: dungeon.exitY }
      : undefined;
  const ids = new Set(floors.map((f) => f.id));
  const links = exits.filter((e) => ids.has(e.from) && ids.has(e.to));
  // The entrance leads to the floors no other floor leads to; the exit follows the last floor.
  const entered = new Set(links.map((e) => e.to));
  type Cell = { x: number; y: number };
  const ways: [Cell, Cell][] = [
    ...floors
      .filter((f) => !entered.has(f.id))
      .map((f): [Cell, Cell] => [entrance, cell.get(f.id)!]),
    ...links.map((e): [Cell, Cell] => [cell.get(e.from)!, cell.get(e.to)!]),
    ...(exit && floors.length ? [[cell.get(floors.at(-1)!.id)!, exit] as [Cell, Cell]] : []),
  ];

  // What is in each cell and which sides of it a way leaves by, so that names go where they fit.
  const key = (x: number, y: number) => `${x},${y}`;
  const taken = new Set([
    ...[...cell.values()].map((c) => key(c.x, c.y)),
    key(entrance.x, entrance.y),
    ...(exit ? [key(exit.x, exit.y)] : []),
  ]);
  const sides = new Set(
    ways.flatMap(([a, b]) => [
      `${key(a.x, a.y)}>${Math.sign(b.x - a.x)},${Math.sign(b.y - a.y)}`,
      `${key(b.x, b.y)}>${Math.sign(a.x - b.x)},${Math.sign(a.y - b.y)}`,
    ]),
  );
  const all = [...cell.values(), entrance, ...(exit ? [exit] : [])];
  const last = Math.max(...all.map((c) => c.x));
  const used = new Set<string>();
  /** A name beside a floor: over it, under it, right or left of it, where nothing is in the way. */
  const beside = (c: Cell, text: string): MapLabel[] => {
    for (const [dx, dy] of [
      [0, -1],
      [0, 1],
      [1, 0],
      [-1, 0],
    ] as const) {
      const side = `${key(c.x, c.y)}>${dx},${dy}`;
      if (used.has(side) || sides.has(side) || taken.has(key(c.x + dx, c.y + dy))) continue;
      used.add(side);
      // Over or under a floor at the map's left or right edge, flush with that side of the floor.
      const edge = dx ? 0 : c.x === 0 ? -1 : c.x === last ? 1 : 0;
      const anchor = dx > 0 || edge < 0 ? "start" : dx < 0 || edge > 0 ? "end" : undefined;
      return [
        {
          text,
          x: at(c.x) + dx * 28 + edge * 24,
          y: at(c.y) + dy * 32,
          ...(anchor ? { anchor } : {}),
        },
      ];
    }
    return [];
  };

  const roads: MapShape[] = ways.map(([a, b]) =>
    path(
      "ground",
      [
        [at(a.x), at(a.y)],
        [at(b.x), at(b.y)],
      ],
      10,
    ),
  );
  // The way a Sun, Moon or Star exit takes, a mark in its colour halfway along it.
  const marks = links.flatMap((e) => {
    if (e.type === "normal") return [];
    const a = cell.get(e.from)!;
    const b = cell.get(e.to)!;
    const x = (at(a.x) + at(b.x)) / 2;
    const y = (at(a.y) + at(b.y)) / 2;
    const way = WAYS[e.type];
    return [
      {
        shape: colored(way.color, ellipse("thing", x, y, 8, 8)),
        label: {
          text: way.name,
          x: a.y === b.y ? x : x + 14,
          y: a.y === b.y ? y + 22 : y,
          ...(a.y === b.y ? {} : { anchor: "start" as const }),
        },
      },
    ];
  });
  const stops: MapShape[] = floors.map((f) => {
    const c = cell.get(f.id)!;
    const x = at(c.x);
    const y = at(c.y);
    return named(
      String(f.floorNumber ?? ""),
      linked(
        { kind: "floor", id: f.id },
        f.type === "boss"
          ? rect("building", x - 20, y - 20, 40, 40, 4)
          : ellipse("thing", x, y, 20, 20),
      ),
    );
  });
  const box = (c: Cell, name: string) =>
    named(name, rect("building", at(c.x) - 38, at(c.y) - 24, 76, 48, 6));
  // A chapter's name beside the first floor played in it, and each boss fight's room beside it.
  const labels: MapLabel[] = [
    ...floors.flatMap((f, i) =>
      i === 0 || floors[i - 1]!.chapterNumber !== f.chapterNumber
        ? beside(cell.get(f.id)!, `Chapter ${f.chapterNumber}`)
        : [],
    ),
    ...floors.flatMap((f) => (f.type === "boss" && f.room ? beside(cell.get(f.id)!, f.room) : [])),
    ...marks.map((m) => m.label),
  ];
  // The door out, on the entrance's side towards the first floor.
  const first = floors.find((f) => !entered.has(f.id));
  const toward = first ? cell.get(first.id)! : { x: entrance.x + 1, y: entrance.y };
  const dx = Math.sign(toward.x - entrance.x);
  const dy = Math.sign(toward.y - entrance.y);
  return {
    width: 2 * MARGIN + last * CELL,
    height: 2 * MARGIN + Math.max(...all.map((c) => c.y)) * CELL + BOTTOM,
    shapes: [
      ...roads,
      ...marks.map((m) => m.shape),
      box(entrance, "Entrance"),
      ...stops,
      ...(exit ? [box(exit, "Exit")] : []),
    ],
    labels,
    doors: [
      {
        id: ENTRANCE,
        at: [at(entrance.x) + dx * 60, at(entrance.y) + dy * 46],
        name: "Way out",
        to: { map: area, door: dungeon.id },
      },
    ],
    pins: [],
  };
}
