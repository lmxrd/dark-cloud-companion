// A dungeon's map: its entrance and its floors in play order, a floor to a spot linked to its page.
// Floors are made anew on every visit, so they are drawn as a path of stops, not as their layouts: a
// row for each chapter the dungeon is played in (and more when one is full), each starting under
// where the one above ended, a boss fight a square.
import type { Section } from "@/lib/gamedata/types";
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
  const ways: MapShape[] = spots.slice(1).map((s, i) =>
    path(
      "ground",
      [
        [spots[i]!.x, spots[i]!.y],
        [s.x, s.y],
      ],
      10,
    ),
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
  return {
    width: X0 + (PER_ROW - 1) * DX + 70,
    height: Y0 + (rows.length - 1) * DY + 60,
    shapes: [
      path(
        "ground",
        [
          [96, Y0],
          [X0, Y0],
        ],
        14,
      ),
      named("Entrance", rect("building", 16, Y0 - 26, 80, 52, 6)),
      ...ways,
      ...stops,
    ],
    labels,
    doors: [{ id: ENTRANCE, at: [120, Y0], name: "Way out", to: { map: area, door: dungeon } }],
    pins: [],
  };
}
