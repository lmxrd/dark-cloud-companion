import { describe, expect, it } from "vitest";
import {
  dragHandle,
  dragTurnedHandle,
  insertPoint,
  moveShape,
  removePoint,
  shapeBounds,
  shapeFromDrag,
  shapeHandles,
  snappedMove,
  turnedHandles,
  turnShape,
} from "./edit";
import { constName, fileName, mapSource } from "./export";
import { commit, history, redo, undo } from "./history";
import {
  addLevel,
  ALL_LEVELS,
  groundLevel,
  inDrawingOrder,
  levelLook,
  levelMark,
  levelNumber,
  moveLevel,
  viewFor,
} from "./levels";
import * as shapeHelpers from "./shapes";
import { STAMP_NAMES, STAMPS, stampShapes } from "./stamps";
import { SHAPE_TYPES, shapePath, type MapDrawing, type MapShape, type Point } from "./shapes";
import { MapData } from "./schema";

const helpers = shapeHelpers;
const { arch, band, circle, ellipse, poly, polygon, rect, ring } = helpers;
const all: MapShape[] = [
  rect("ground", 10, 20, 100, 50),
  rect("building", 10, 20, 100, 50, 2),
  circle("water", 50, 50, 20),
  polygon("thing", 60, 60, 30),
  polygon("thing", 60, 60, 30, 6),
  ellipse("thing", 80, 40, 30, 20),
  ring("ground", 100, 100, [60, 40], [30, 20]),
  arch("ground", 100, 100, [60, 40], 12, 30),
  band("ground", 0, 0, 100, 50, 18),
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
    const r = rect("ground", 10, 10, 50, 50);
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
      expect(shapeFromDrag(t, "ground", [10, 10], [60, 40]).type).toBe(t);
      expect(shapePath(shapeFromDrag(t, "ground", [10, 10], [10, 10]))).not.toBe("");
    }
  });

  it("adds and removes a polygon's points, keeping three", () => {
    const p = poly("ground", [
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
    expect(source).toContain('rect("ground", 10, 20, 100, 50),');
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
        rect("ground", 0, 0, 10, 10),
        ...helpers.onLevel("1f", [circle("ground", 5, 5, 5), band("ground", 0, 0, 9, 9, 2)]),
        ...helpers.onLevel("2f", [rect("ground", 1, 1, 8, 8)]),
        ...helpers.onLevel("1f", [ellipse("water", 5, 5, 3, 2)]),
      ],
      labels: [{ text: "Up", x: 5, y: 5, level: "2f" }],
      pins: [{ kind: "thing", id: 1, at: [5, 5], level: "1f" }],
    };
    const source = mapSource(levelled, { name: "test", from: "./shapes", type: "Drawing" });
    expect(source).toContain('    { id: "1f", name: "1st floor" },');
    expect(source).toContain('    ...onLevel("2f", [\n      rect("ground", 1, 1, 8, 8),\n    ]),');
    expect(source).toContain('{ text: "Up", x: 5, y: 5, level: "2f" }');
    expect(source).toContain("onLevel, rect");
    expect(run(source)).toEqual(levelled);
  });

  it("writes doors and shapes that lead to maps, and reads them back", () => {
    const linkedMap: MapDrawing = {
      width: 100,
      height: 100,
      shapes: [
        helpers.leadsTo({ map: "max-house", door: "front" }, rect("building", 10, 10, 30, 20)),
        helpers.named(
          "Gate",
          helpers.leadsTo({ map: "world", atlas: true }, circle("thing", 80, 80, 5)),
        ),
      ],
      labels: [],
      pins: [],
      doors: [
        { id: "gate", at: [90, 50], name: "To the world", to: { map: "world", door: "palm" } },
        { id: "back", at: [5.5, 5], level: "1f" },
      ],
    };
    const source = mapSource(linkedMap, { name: "test", from: "./shapes", type: "Drawing" });
    expect(source).toContain(
      'leadsTo({ map: "max-house", door: "front" }, rect("building", 10, 10, 30, 20))',
    );
    expect(source).toContain(
      '{ id: "gate", at: [90, 50], name: "To the world", to: { map: "world", door: "palm" } },',
    );
    expect(run(source)).toEqual(linkedMap);
    expect(MapData.parse(linkedMap)).toEqual(linkedMap);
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

describe("stamps", () => {
  it("are each drawn inside their own box", () => {
    for (const name of STAMP_NAMES) {
      const d = STAMPS[name];
      for (const sh of d.shapes) {
        const b = shapeBounds(sh);
        expect(b.x, name).toBeGreaterThanOrEqual(-d.w / 2 - 1);
        expect(b.y, name).toBeGreaterThanOrEqual(-d.h / 2 - 1);
        expect(b.x + b.w, name).toBeLessThanOrEqual(d.w / 2 + 1);
        expect(b.y + b.h, name).toBeLessThanOrEqual(d.h / 2 + 1);
      }
    }
  });

  it("are read, in a map saved with them, as their shapes where they were, sized and turned", () => {
    const shapes = stampShapes({
      stamp: "bench",
      at: [10, 20],
      rotate: 90,
      scale: 2,
      level: "1f",
      link: { kind: "georama", id: "bench" },
    });
    expect(shapes).toHaveLength(1);
    const b = shapeBounds(shapes[0]!);
    expect(b.w).toBeCloseTo(16);
    expect(b.h).toBeCloseTo(48);
    expect(b.x).toBeCloseTo(2);
    expect(b.y).toBeCloseTo(-4);
    expect(shapes[0]).toMatchObject({ level: "1f", link: { kind: "georama", id: "bench" } });
    // A tree's shapes, its leaves no longer green but a thing's.
    const map = MapData.parse({
      width: 100,
      height: 100,
      shapes: [rect("ground", 0, 0, 100, 100)],
      stamps: [{ stamp: "tree", at: [50, 50] }],
      labels: [],
      pins: [],
    });
    expect(map).not.toHaveProperty("stamps");
    expect(map.shapes.map((x) => [x.type, x.kind])).toEqual([
      ["rect", "ground"],
      ["circle", "thing"],
      ["circle", "thing"],
      ["circle", "thing"],
    ]);
    expect(map.shapes[1]).toMatchObject({ cx: 50, cy: 50, r: 15 });
  });
});

describe("the undo history", () => {
  it("undoes and redoes a step at a time, and a new change drops what was undone", () => {
    let h = commit(commit(history(1), 2, undefined, 0), 3, undefined, 10);
    h = undo(h);
    expect(h.present).toBe(2);
    expect(redo(h).present).toBe(3);
    h = commit(undo(h), 4, undefined, 20);
    expect([h.past, h.present, h.future]).toEqual([[1], 4, []]);
    expect(undo(undo(undo(h))).present).toBe(1);
  });

  it("joins changes of one key soon after each other into one step", () => {
    let h = commit(history("a"), "ab", "text", 0);
    h = commit(h, "abc", "text", 500);
    expect(undo(h).present).toBe("a");
    h = commit(h, "abcd", "text", 2000);
    expect(undo(h).present).toBe("abc");
    expect(undo(commit(h, "x", "other", 2100)).present).toBe("abcd");
  });

  it("keeps a change to the same state out of the history", () => {
    const h = history({ n: 1 });
    expect(commit(h, h.present)).toBe(h);
  });
});

describe("changing a map's levels", () => {
  const drawn: MapDrawing = {
    width: 100,
    height: 100,
    shapes: [{ type: "rect", kind: "ground", x: 0, y: 0, w: 10, h: 10, r: 0 }],
    labels: [{ text: "Hall", x: 5, y: 5 }],
    pins: [],
  };

  it("puts what is drawn on a map's first level, and leaves it where it is for the next", () => {
    const first = addLevel(drawn, (n) => `Level ${n}`);
    expect(first.id).toBe("l1");
    expect(first.map.levels).toEqual([{ id: "l1", name: "Level 0" }]);
    expect(first.map.ground).toBe("l1");
    expect(first.map.shapes[0]!.level).toBe("l1");
    expect(first.map.labels[0]!.level).toBe("l1");
    const second = addLevel(first.map, (n) => `Level ${n}`);
    expect(second.map.levels!.map((l) => l.id)).toEqual(["l1", "l2"]);
    expect(second.map.shapes[0]!.level).toBe("l1");
  });

  it("counts levels up and down from the ground, its first level, and adds them above or below", () => {
    const first = addLevel(drawn, levelMark).map;
    const up = addLevel(first, levelMark, "above").map;
    const down = addLevel(up, levelMark, "below").map;
    const down2 = addLevel(down, levelMark, "below").map;
    expect(down2.levels!.map((l) => [l.id, l.name])).toEqual([
      ["l4", "−2"],
      ["l3", "−1"],
      ["l1", "G"],
      ["l2", "+1"],
    ]);
    expect(groundLevel(down2)).toBe("l1");
    expect(down2.levels!.map((l) => levelNumber(down2, l.id))).toEqual([-2, -1, 0, 1]);
    // A map saved without its ground: the level the editor made first, else the lowest.
    const { ground: _, ...unnamed } = down2;
    expect(groundLevel(unnamed)).toBe("l1");
    expect(
      groundLevel({
        levels: [
          { id: "b", name: "B" },
          { id: "a", name: "A" },
        ],
      }),
    ).toBe("b");
  });

  it("gives a new level an id no other level has", () => {
    const map = { ...drawn, levels: [{ id: "l2", name: "Upstairs" }] };
    expect(addLevel(map, String).id).toBe("l3");
  });

  it("moves a level up or down past the next one, and not past the top or bottom", () => {
    const map = { ...drawn, levels: ["a", "b", "c"].map((id) => ({ id, name: id })) };
    const ids = (m: MapDrawing) => m.levels!.map((l) => l.id).join("");
    expect(ids(moveLevel(map, 0, 1))).toBe("bac");
    expect(ids(moveLevel(map, 2, -1))).toBe("acb");
    expect(moveLevel(map, 2, 1)).toBe(map);
    expect(moveLevel(map, 0, -1)).toBe(map);
  });
});

describe("turned shapes", () => {
  const { turn } = shapeHelpers;
  const near = (p: Point, q: Point) => {
    expect(p[0]).toBeCloseTo(q[0], 0);
    expect(p[1]).toBeCloseTo(q[1], 0);
  };

  it("are drawn turned round their middle, and their box is the turned one", () => {
    const r = turn(90, rect("ground", 0, 0, 100, 20));
    expect(shapeHelpers.shapeTransform(r)).toBe("rotate(90 50 10)");
    expect(shapeHelpers.shapeTransform(rect("ground", 0, 0, 100, 20))).toBeUndefined();
    const b = shapeBounds(r);
    expect([b.x, b.y, b.w, b.h].map(Math.round)).toEqual([40, -40, 20, 100]);
  });

  it("turn a band's and a polygon's points, and keep a turn of their own otherwise", () => {
    expect(turnShape(band("ground", 0, 0, 100, 0, 10), 90)).toMatchObject({
      x1: 50,
      y1: -50,
      x2: 50,
      y2: 50,
    });
    expect(turnShape(turnShape(rect("ground", 0, 0, 10, 10), 300), 90)).toMatchObject({
      rotate: 30,
    });
    expect(turnShape(turn(270, rect("ground", 0, 0, 10, 10)), 90)).not.toHaveProperty("rotate");
    // Turned round another point, the shape moves with its turn.
    expect(turnShape(rect("ground", 10, 0, 10, 10), 90, [0, 0])).toMatchObject({
      x: -10,
      y: 10,
      rotate: 90,
    });
  });

  it("keep the side a dragged handle doesn't move in place", () => {
    const r = turn(90, rect("ground", 0, 0, 100, 20));
    const west = (s: MapShape) => turnedHandles(s).find((h) => h.id === "w")!.at;
    const east = turnedHandles(r).find((h) => h.id === "e")!.at;
    const dragged = dragTurnedHandle(r, "e", [east[0], east[1] + 40]);
    near(west(dragged), west(r));
    expect(dragged).toMatchObject({ w: 140, h: 20, rotate: 90 });
  });

  it("are written inside turn(), read back the same, and checked by the schema", () => {
    const turned: MapDrawing = {
      width: 200,
      height: 200,
      shapes: [
        turn(30, rect("ground", 10, 20, 100, 50)),
        turn(45, ellipse("water", 80, 40, 30, 20)),
        shapeHelpers.linked({ kind: "person", id: "donny" }, rect("thing", 0, 0, 5, 5)),
        shapeHelpers.named("Max's house", rect("building", 10, 10, 20, 10)),
      ],
      labels: [],
      pins: [],
    };
    const source = mapSource(turned, { name: "test", from: "./shapes", type: "Drawing" });
    expect(source).toContain('turn(30, rect("ground", 10, 20, 100, 50)),');
    expect(source).toContain("import { ellipse, linked, named, rect, turn, type Drawing }");
    expect(source).toContain(`named("Max's house", rect("building", 10, 10, 20, 10)),`);
    expect(shapeHelpers.shapeNameLabels(turned.shapes)).toEqual([
      { text: "Max's house", x: 20, y: 15 },
    ]);
    expect(source).toContain('linked({ kind: "person", id: "donny" }, rect("thing", 0, 0, 5, 5)),');
    expect(run(source)).toEqual(turned);
    expect(MapData.safeParse(turned).success).toBe(true);
  });
});

describe("shape kinds", () => {
  it("read a map saved with the old kinds as the four kinds", () => {
    const old = {
      width: 10,
      height: 10,
      shapes: [
        { type: "circle", kind: "floor", cx: 1, cy: 1, r: 1 },
        { type: "circle", kind: "walkway", cx: 1, cy: 1, r: 1 },
        { type: "circle", kind: "landmark", cx: 1, cy: 1, r: 1 },
        { type: "circle", kind: "planting", cx: 1, cy: 1, r: 1 },
        { type: "circle", kind: "building", cx: 1, cy: 1, r: 1 },
      ],
      labels: [],
      pins: [],
    };
    const parsed = MapData.parse(old);
    expect(parsed.shapes.map((s) => s.kind)).toEqual([
      "ground",
      "ground",
      "thing",
      "thing",
      "building",
    ]);
  });
});
