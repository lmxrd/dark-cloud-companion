// A dungeon's map: its entrance and its floors in play order, a floor to a spot linked to its page.
// Floors are made anew on every visit, so they are drawn as a path of stops, not as their layouts: a
// row for each chapter the dungeon is played in (and more when one is full), each starting under
// where the one above ended, a boss fight a square with the room it is fought in over it, where
// known. A dungeon left by a way of its own at its end (`EXITS`) ends in its exit.
import type { Section } from "@/lib/gamedata/types";
import type { Point } from "@/lib/maps/shapes";
import { ENTRANCE } from "./ids";
import {
  ellipse,
  linked,
  named,
  path,
  rect,
  type MapLabel,
  type MapShape,
  type TownMap,
} from "./shapes";

const PER_ROW = 8;
const X0 = 170;
const DX = 80;
const Y0 = 90;
const DY = 90;
/** The dungeons left by a way of their own once their last fight is won. */
const EXITS = new Set(["underground-channel"]);

/** The map of a dungeon entered from `area` (its door there named after the dungeon), its floors in play order. */
export function dungeonMap(dungeon: string, area: string, floors: Section[]): TownMap {
  // Rows: a new one for each chapter, and when one is full.
  const rows: Section[][] = [];
  for (const f of floors) {
    const row = rows.at(-1);
    if (row && row.length < PER_ROW && row[0]!.chapterNumber === f.chapterNumber) row.push(f);
    else rows.push([f]);
  }
  // Each row starts under the floor the row above ended on (as near as it fits), running towards
  // the side with more room.
  const starts: { col: number; left: boolean }[] = [];
  let end = 0;
  for (const [r, row] of rows.entries()) {
    const left = r > 0 && end >= PER_ROW / 2;
    const col = left
      ? Math.max(end, row.length - 1)
      : r > 0
        ? Math.min(end, PER_ROW - row.length)
        : 0;
    starts.push({ col, left });
    end = left ? col - (row.length - 1) : col + row.length - 1;
  }
  const leftward = starts.map((x) => x.left);
  const spots = rows.flatMap((row, r) =>
    row.map((f, i) => {
      const col = starts[r]!.left ? starts[r]!.col - i : starts[r]!.col + i;
      return { f, x: X0 + col * DX, y: Y0 + r * DY };
    }),
  );
  // The exit, past the last floor in the way its row runs.
  const last = spots.at(-1)!;
  const exit = EXITS.has(dungeon)
    ? { x: last.x + (leftward.at(-1) ? -100 : 100), y: last.y }
    : undefined;
  // One way from the entrance through every floor in turn, and on to the exit.
  const way = path(
    "ground",
    [
      [96, Y0],
      ...spots.map(({ x, y }): Point => [x, y]),
      ...(exit ? [[exit.x, exit.y] as Point] : []),
    ],
    10,
  );
  const stops: MapShape[] = spots.map(({ f, x, y }, i) =>
    named(
      String(i + 1),
      linked(
        { kind: "floor", id: f.id },
        f.type === "boss"
          ? rect("building", x - 20, y - 20, 40, 40, 4)
          : ellipse("thing", x, y, 20, 20),
      ),
    ),
  );
  // A chapter's name at the start of its first row.
  const labels: MapLabel[] = rows.flatMap((row, r) =>
    r === 0 || rows[r - 1]![0]!.chapterNumber !== row[0]!.chapterNumber
      ? [
          {
            text: `Chapter ${row[0]!.chapterNumber}`,
            x: X0 + starts[r]!.col * DX + (leftward[r] ? 20 : -20),
            y: Y0 + r * DY - 32,
            anchor: leftward[r] ? ("end" as const) : ("start" as const),
          },
        ]
      : [],
  );
  // The room each boss fight is fought in, over its square.
  const rooms: MapLabel[] = spots.flatMap(({ f, x, y }) =>
    f.type === "boss" && f.room ? [{ text: f.room, x, y: y - 30 }] : [],
  );
  return {
    width: Math.max(X0 + (PER_ROW - 1) * DX + 70, exit ? exit.x + 60 : 0),
    // Room under the last row for the zoom buttons.
    height: Y0 + (rows.length - 1) * DY + 75,
    shapes: [
      named("Entrance", rect("building", 16, Y0 - 26, 80, 52, 6)),
      way,
      ...stops,
      ...(exit ? [named("Exit", rect("building", exit.x - 40, exit.y - 26, 80, 52, 6))] : []),
    ],
    labels: [...labels, ...rooms],
    doors: [{ id: ENTRANCE, at: [120, Y0], name: "Way out", to: { map: area, door: dungeon } }],
    pins: [],
  };
}
