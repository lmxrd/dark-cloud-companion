import { describe, expect, it } from "vitest";
import {
  dragHandle,
  insertPoint,
  moveShape,
  removePoint,
  shapeFromDrag,
  shapeHandles,
  snappedMove,
} from "./edit";
import { constName, fileName, mapSource } from "./export";
import { commit, commitFrom, history, redo, undo } from "./history";
import { ALL_LEVELS, inDrawingOrder, levelLook, viewFor } from "./levels";
import * as helpers from "./shapes";
import { SHAPE_TYPES, shapePath, type MapDrawing, type MapShape } from "./shapes";

const { arch, band, circle, ellipse, poly, polygon, rect, ring } = helpers;
const all: MapShape[] = [
  rect("floor", 10, 20, 100, 50),
  rect("building", 10, 20, 100, 50, 2),
  circle("water", 50, 50, 20),
  polygon("landmark", 60, 60, 30),
  polygon("landmark", 60, 60, 30, 6),
  ellipse("planting", 80, 40, 30, 20),
  ring("floor", 100, 100, [60, 40], [30, 20]),
  arch("walkway", 100, 100, [60, 40], 12, 30),
  band("walkway", 0, 0, 100, 50, 18),
  poly("water", [
    [0, 0],
    [10.5, 0],
    [10, 10],
  ]),
];

/** A module written by `mapSource` run with the helpers, its types and its import left out. */
function run(source: string) {
  const js = source.replace(/^import .*$/m, "").replace(/export const (\w+): [^=]+=/, "return");
  return new Function(...Object.keys(helpers), js)(...Object.values(helpers)) as MapDrawing;
}

describe("map shapes", () => {
  it("draw an outline for every kind of shape", () => {
    expect(new Set(all.map((s) => s.type))).toEqual(new Set(SHAPE_TYPES));
    for (const s of all) expect(shapePath(s)).toMatch(/^M[\d.-]+ [\d.-]+.*z$/);
  });
});

describe("editing shapes", () => {
  it("resizes a rectangle by a corner, past the opposite one too", () => {
    const r = rect("floor", 10, 10, 50, 50);
    expect(dragHandle(r, "se", [100, 80])).toMatchObject({ x: 10, y: 10, w: 90, h: 70 });
    expect(dragHandle(r, "nw", [80, 0])).toMatchObject({ x: 60, y: 0, w: 20, h: 60 });
  });

  it("puts each handle where dragging it to its own spot changes nothing", () => {
    for (const s of all)
      for (const h of shapeHandles(s))
        for (const [k, v] of Object.entries(dragHandle(s, h.id, h.at)))
          if (typeof v === "number")
            expect(v, `${s.type} ${h.id} ${k}`).toBeCloseTo((s as never)[k], 0);
  });

  it("moves a shape so that its anchor lands on the grid", () => {
    const c = circle("water", 13, 17, 5);
    const [dx, dy] = snappedMove(c, [21, 2], 10);
    expect(moveShape(c, dx, dy)).toMatchObject({ cx: 30, cy: 20, r: 5 });
  });

  it("draws every kind of shape by a drag or a click", () => {
    for (const t of SHAPE_TYPES) {
      expect(shapeFromDrag(t, "floor", [10, 10], [60, 40]).type).toBe(t);
      expect(shapePath(shapeFromDrag(t, "floor", [10, 10], [10, 10]))).not.toBe("");
    }
  });

  it("adds and removes a polygon's points, keeping three", () => {
    const p = poly("floor", [
      [0, 0],
      [10, 0],
      [10, 10],
    ]);
    const q = insertPoint(p, 0);
    expect(q.type === "poly" && q.points[1]).toEqual([5, 0]);
    expect(removePoint(q, 1)).toEqual(p);
    expect(removePoint(p, 0)).toBe(p);
  });
});

describe("history", () => {
  it("undoes and redoes, and joins quick changes of one key", () => {
    let h = history(1);
    h = commit(h, 2, "a", 0);
    h = commit(h, 3, "a", 500);
    expect(h.past).toEqual([1]);
    h = commit(h, 4, "b", 600);
    expect(undo(h).present).toBe(3);
    expect(redo(undo(h)).present).toBe(4);
    expect(commitFrom(h, 4, 5).past).toEqual([1, 3, 4]);
  });
});

describe("writing a map as a module", () => {
  const map: MapDrawing = {
    width: 400,
    height: 300,
    shapes: all,
    labels: [
      { text: 'A "quoted" place', x: 10, y: 20, anchor: "start" },
      { text: "Mid", x: 5, y: 5 },
    ],
    pins: [
      { kind: "thing", id: 4, at: [10, 10] },
      { kind: "other", id: "an-id", at: [20.25, 30] },
    ],
  };

  it("writes what the helpers make back", () => {
    const source = mapSource(map, {
      name: "test",
      from: "./shapes",
      type: "Drawing",
      pinComment: (p) => `pin ${p.id}`,
    });
    expect(source).toContain(
      'import { arch, band, circle, ellipse, poly, polygon, rect, ring, type Drawing } from "./shapes";',
    );
    expect(source).toContain('rect("floor", 10, 20, 100, 50),');
    expect(source).toContain('{ kind: "thing", id: 4, at: [10, 10] }, // pin 4');
    const back = run(source);
    expect(back).toEqual({ ...map, pins: [map.pins[0], { ...map.pins[1], at: [20.3, 30] }] });
  });

  it("writes levels, a group of shapes on each and the level of each label and pin", () => {
    const levelled: MapDrawing = {
      width: 100,
      height: 100,
      levels: [
        { id: "1f", name: "1st floor" },
        { id: "2f", name: "2nd floor" },
      ],
      shapes: [
        rect("floor", 0, 0, 10, 10),
        ...helpers.onLevel("1f", [circle("floor", 5, 5, 5), band("walkway", 0, 0, 9, 9, 2)]),
        ...helpers.onLevel("2f", [rect("floor", 1, 1, 8, 8)]),
        ...helpers.onLevel("1f", [ellipse("water", 5, 5, 3, 2)]),
      ],
      labels: [{ text: "Up", x: 5, y: 5, level: "2f" }],
      pins: [{ kind: "thing", id: 1, at: [5, 5], level: "1f" }],
    };
    const source = mapSource(levelled, { name: "test", from: "./shapes", type: "Drawing" });
    expect(source).toContain('    { id: "1f", name: "1st floor" },');
    expect(source).toContain('    ...onLevel("2f", [\n      rect("floor", 1, 1, 8, 8),\n    ]),');
    expect(source).toContain('{ text: "Up", x: 5, y: 5, level: "2f" }');
    expect(source).toContain("onLevel, rect");
    expect(run(source)).toEqual(levelled);
  });

  it("leaves the pins out of a map without them", () => {
    const source = mapSource(map, {
      name: "test",
      from: "./shapes",
      type: "Drawing",
      withoutPins: true,
    });
    expect(source).toContain('export const test: Omit<Drawing, "pins"> = {');
    expect(run(source).pins).toBeUndefined();
  });

  it("names a module after a place", () => {
    expect(constName("palm-brinks")).toBe("palmBrinks");
    expect(constName("Moon Flower Palace")).toBe("moonFlowerPalace");
    expect(fileName("moonFlowerPalaceGeorama")).toBe("moon-flower-palace-georama.ts");
  });
});

describe("levels", () => {
  const map = {
    levels: [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
    ],
  };

  it("shows one level, or all with the front one solid", () => {
    expect(levelLook(undefined, "a")).toBe("solid");
    expect(levelLook("b", "a")).toBe("hidden");
    expect(levelLook("b", ALL_LEVELS, "a")).toBe("faded");
    expect(levelLook("a", ALL_LEVELS, "a")).toBe("solid");
  });

  it("opens on the one level of some spots, or on all of them", () => {
    expect(viewFor(["b", "b"], map)).toBe("b");
    expect(viewFor(["a", "b"], map)).toBe(ALL_LEVELS);
    expect(viewFor([], map)).toBe("a");
    expect(viewFor(["a"], { levels: [] })).toBe(ALL_LEVELS);
  });

  it("draws the shared things, then each level from the bottom up", () => {
    const things = [{ level: "b" }, {}, { level: "a" }, { level: "b" }];
    expect(inDrawingOrder(things, ALL_LEVELS, "b", map.levels).map((x) => x.index)).toEqual([
      1, 2, 0, 3,
    ]);
    expect(inDrawingOrder(things, "b", "b", map.levels).map((x) => x.index)).toEqual([1, 0, 3]);
  });
});
