/**
 * Editing a map's shapes: the handles each shape is changed by, moving a shape, drawing a new one by
 * dragging from one point to another, snapping to a grid, and the measures the editor's fields show.
 * Pure functions on the shapes of `shapes.ts`; nothing here names a game.
 */
import {
  bandCorners,
  DEFAULT_POLYGON_SIDES,
  DEFAULT_RECT_RADIUS,
  isTurnable,
  polygonCorners,
  shapeCenter,
  shapeTurn,
  turnPoint,
  type MapShape,
  type Point,
  type ShapeKind,
  type ShapeType,
} from "./shapes";

/** A point of a shape that can be dragged: its name for `dragHandle`, and where it is. */
export type Handle = { id: string; at: Point };

const r1 = (n: number) => Math.round(n * 10) / 10;
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** A number snapped to a grid of `step` (no grid when `step` is 0). */
export const snap = (n: number, step: number) => (step > 0 ? Math.round(n / step) * step : r1(n));
export const snapPoint = ([x, y]: Point, step: number): Point => [snap(x, step), snap(y, step)];

/** The handles of a shape. */
export function shapeHandles(s: MapShape): Handle[] {
  switch (s.type) {
    case "rect": {
      const [x0, x1, y0, y1] = [s.x, s.x + s.w, s.y, s.y + s.h];
      const [xm, ym] = [(x0 + x1) / 2, (y0 + y1) / 2];
      return [
        { id: "nw", at: [x0, y0] },
        { id: "n", at: [xm, y0] },
        { id: "ne", at: [x1, y0] },
        { id: "e", at: [x1, ym] },
        { id: "se", at: [x1, y1] },
        { id: "s", at: [xm, y1] },
        { id: "sw", at: [x0, y1] },
        { id: "w", at: [x0, ym] },
      ];
    }
    case "circle":
    case "polygon":
      return [{ id: "r", at: [s.cx + s.r, s.cy] }];
    case "ellipse":
      return [
        { id: "rx", at: [s.cx + s.rx, s.cy] },
        { id: "ry", at: [s.cx, s.cy + s.ry] },
      ];
    case "ring":
      return [
        { id: "rx", at: [s.cx + s.rx, s.cy] },
        { id: "ry", at: [s.cx, s.cy + s.ry] },
        { id: "hx", at: [s.cx + s.hx, s.cy] },
        { id: "hy", at: [s.cx, s.cy + s.hy] },
      ];
    case "arch":
      return [
        { id: "rx", at: [s.cx + s.rx, s.cy] },
        { id: "ry", at: [s.cx, s.cy - s.ry] },
        { id: "w", at: [s.cx + s.rx - s.w, s.cy] },
        { id: "legs", at: [s.cx - s.rx, s.cy + s.legs] },
      ];
    case "band": {
      // The width's handle: the middle of one long side.
      const [c, d] = bandCorners(s);
      return [
        { id: "a", at: [s.x1, s.y1] },
        { id: "b", at: [s.x2, s.y2] },
        { id: "w", at: [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2] },
      ];
    }
    case "poly":
      return s.points.map((at, i) => ({ id: `p${i}`, at }));
  }
}

/** A shape with one of its handles dragged to `p`. */
export function dragHandle(s: MapShape, id: string, [px, py]: Point): MapShape {
  switch (s.type) {
    case "rect": {
      let [x0, x1, y0, y1] = [s.x, s.x + s.w, s.y, s.y + s.h];
      if (id.includes("w")) x0 = px;
      if (id.includes("e")) x1 = px;
      if (id.includes("n")) y0 = py;
      if (id.includes("s")) y1 = py;
      return {
        ...s,
        x: Math.min(x0, x1),
        y: Math.min(y0, y1),
        w: Math.abs(x1 - x0),
        h: Math.abs(y1 - y0),
      };
    }
    case "circle":
    case "polygon":
      return { ...s, r: r1(dist([s.cx, s.cy], [px, py])) };
    case "ellipse":
    case "ring":
      return { ...s, [id]: r1(Math.abs(id.endsWith("x") ? px - s.cx : py - s.cy)) };
    case "arch":
      if (id === "rx") return { ...s, rx: r1(Math.abs(px - s.cx)) };
      if (id === "ry") return { ...s, ry: r1(Math.abs(s.cy - py)) };
      if (id === "w") return { ...s, w: r1(Math.min(s.rx, Math.max(1, s.rx - (px - s.cx)))) };
      return { ...s, legs: r1(Math.max(0, py - s.cy)) };
    case "band": {
      if (id === "a") return { ...s, x1: px, y1: py };
      if (id === "b") return { ...s, x2: px, y2: py };
      // The width: twice the distance from the band's middle line.
      const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1) || 1;
      const d = Math.abs((s.x2 - s.x1) * (s.y1 - py) - (s.x1 - px) * (s.y2 - s.y1)) / len;
      return { ...s, w: r1(Math.max(1, 2 * d)) };
    }
    case "poly": {
      const i = Number(id.slice(1));
      return { ...s, points: s.points.map((q, j) => (j === i ? [px, py] : q)) };
    }
  }
}

/** The point a shape is placed by, which snaps to the grid when it is moved. */
export function shapeAnchor(s: MapShape): Point {
  switch (s.type) {
    case "rect":
      return [s.x, s.y];
    case "band":
      return [s.x1, s.y1];
    case "poly":
      return s.points[0] ?? [0, 0];
    default:
      return [s.cx, s.cy];
  }
}

/** A shape moved by `dx`, `dy`. */
export function moveShape(s: MapShape, dx: number, dy: number): MapShape {
  const m = (n: number, d: number) => r1(n + d);
  switch (s.type) {
    case "rect":
      return { ...s, x: m(s.x, dx), y: m(s.y, dy) };
    case "band":
      return { ...s, x1: m(s.x1, dx), y1: m(s.y1, dy), x2: m(s.x2, dx), y2: m(s.y2, dy) };
    case "poly":
      return { ...s, points: s.points.map(([x, y]) => [m(x, dx), m(y, dy)]) };
    default:
      return { ...s, cx: m(s.cx, dx), cy: m(s.cy, dy) };
  }
}

/** The move that takes a shape's anchor from where it was by `delta` and onto the grid. */
export function snappedMove(s: MapShape, [dx, dy]: Point, step: number): Point {
  const [ax, ay] = shapeAnchor(s);
  return [snap(ax + dx, step) - ax, snap(ay + dy, step) - ay];
}

/** The handles of a shape where they are on the map, turned with it. */
export function turnedHandles(s: MapShape): Handle[] {
  const a = shapeTurn(s);
  const c = shapeCenter(s);
  return shapeHandles(s).map((h) => ({ ...h, at: turnPoint(h.at, c, a) }));
}

/**
 * A turned shape with one of its handles dragged to `p` on the map: the handle moved in the shape's
 * own frame, and the shape moved so that what the handle doesn't change stays where it was (a
 * rectangle's other side), though its middle, which it turns round, moves.
 */
export function dragTurnedHandle(s: MapShape, id: string, p: Point): MapShape {
  const a = shapeTurn(s);
  if (!a) return dragHandle(s, id, p);
  const c = shapeCenter(s);
  const [lx, ly] = turnPoint(p, c, -a);
  const next = dragHandle(s, id, [r1(lx), r1(ly)]);
  const c2 = shapeCenter(next);
  // (R − I)(c′ − c): what keeps the points the handle doesn't move in place.
  const [tx, ty] = turnPoint(c2, c, a);
  return moveShape(next, r1(tx - c2[0]), r1(ty - c2[1]));
}

/**
 * A shape turned `degrees` more round `c`: one that keeps a turn of its own turned round its middle
 * and moved with it, a band's or a polygon's points turned.
 */
export function turnShape(s: MapShape, degrees: number, c: Point = shapeCenter(s)): MapShape {
  if (!degrees) return s;
  const t = (p: Point): Point => {
    const [x, y] = turnPoint(p, c, degrees);
    return [r1(x), r1(y)];
  };
  if (s.type === "band") {
    const [[x1, y1], [x2, y2]] = [t([s.x1, s.y1]), t([s.x2, s.y2])];
    return { ...s, x1, y1, x2, y2 };
  }
  if (s.type === "poly") return { ...s, points: s.points.map(t) };
  if (s.type === "circle") {
    const [cx, cy] = t([s.cx, s.cy]);
    return { ...s, cx, cy };
  }
  const own = shapeCenter(s);
  const [mx, my] = t(own);
  const moved = moveShape(s, mx - own[0], my - own[1]);
  if (!isTurnable(moved)) return moved;
  const r = r1(((((moved.rotate ?? 0) + degrees) % 360) + 360) % 360);
  const { rotate: _, ...rest } = moved;
  return r ? { ...rest, rotate: r } : rest;
}

/** The box round a shape, turned as it is. */
export function shapeBounds(s: MapShape): { x: number; y: number; w: number; h: number } {
  const a = shapeTurn(s);
  if (a) {
    const b = shapeBounds({ ...s, rotate: 0 } as MapShape);
    const c = shapeCenter(s);
    const pts: Point[] = [
      [b.x, b.y],
      [b.x + b.w, b.y],
      [b.x + b.w, b.y + b.h],
      [b.x, b.y + b.h],
    ].map((p) => turnPoint(p as Point, c, a));
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  const pts: Point[] =
    s.type === "rect"
      ? [
          [s.x, s.y],
          [s.x + s.w, s.y + s.h],
        ]
      : s.type === "band"
        ? bandCorners(s)
        : s.type === "poly"
          ? s.points
          : s.type === "polygon"
            ? polygonCorners(s)
            : s.type === "circle"
              ? [
                  [s.cx - s.r, s.cy - s.r],
                  [s.cx + s.r, s.cy + s.r],
                ]
              : s.type === "arch"
                ? [
                    [s.cx - s.rx, s.cy - s.ry],
                    [s.cx + s.rx, s.cy + s.legs],
                  ]
                : [
                    [s.cx - s.rx, s.cy - s.ry],
                    [s.cx + s.rx, s.cy + s.ry],
                  ];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** How big a shape drawn by a click (rather than a drag) is. */
const CLICK_SIZE = 40;

/** A new shape drawn by dragging from `a` to `b` (from a corner, or from the centre out). */
export function shapeFromDrag(type: ShapeType, kind: ShapeKind, a: Point, b: Point): MapShape {
  const click = dist(a, b) < 4;
  const [dx, dy] = click
    ? [CLICK_SIZE, CLICK_SIZE]
    : [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])];
  const radius = click ? CLICK_SIZE : r1(dist(a, b));
  const [cx, cy] = a;
  switch (type) {
    case "rect":
      return {
        type,
        kind,
        x: click ? a[0] : Math.min(a[0], b[0]),
        y: click ? a[1] : Math.min(a[1], b[1]),
        w: click ? 2 * CLICK_SIZE : dx,
        h: click ? 2 * CLICK_SIZE : dy,
        r: DEFAULT_RECT_RADIUS,
      };
    case "circle":
      return { type, kind, cx, cy, r: radius };
    case "polygon":
      return { type, kind, cx, cy, r: radius, n: DEFAULT_POLYGON_SIDES };
    case "ellipse":
      return { type, kind, cx, cy, rx: r1(dx), ry: r1(dy) };
    case "ring":
      return { type, kind, cx, cy, rx: r1(dx), ry: r1(dy), hx: r1(dx / 2), hy: r1(dy / 2) };
    case "arch":
      return {
        type,
        kind,
        cx,
        cy,
        rx: r1(dx),
        ry: r1(dy),
        w: r1(Math.max(4, Math.min(dx, dy) / 3)),
        legs: r1(dy / 2),
      };
    case "band": {
      const end: Point = click ? [a[0] + 2 * CLICK_SIZE, a[1]] : b;
      return { type, kind, x1: a[0], y1: a[1], x2: end[0], y2: end[1], w: 20 };
    }
    case "poly":
      return {
        type,
        kind,
        points: [a, [a[0] + dx, a[1]], [a[0] + dx, a[1] + dy]],
      };
  }
}

/** The measures of a shape the editor shows as number fields, in the order of its helper's arguments. */
export function shapeFields(s: MapShape): string[] {
  switch (s.type) {
    case "rect":
      return ["x", "y", "w", "h", "r"];
    case "circle":
      return ["cx", "cy", "r"];
    case "polygon":
      return ["cx", "cy", "r", "n"];
    case "ellipse":
      return ["cx", "cy", "rx", "ry"];
    case "ring":
      return ["cx", "cy", "rx", "ry", "hx", "hy"];
    case "arch":
      return ["cx", "cy", "rx", "ry", "w", "legs"];
    case "band":
      return ["x1", "y1", "x2", "y2", "w"];
    case "poly":
      return [];
  }
}

/** A shape with one of its measures set. */
export function setField(s: MapShape, field: string, value: number): MapShape {
  if (!Number.isFinite(value) || !shapeFields(s).includes(field)) return s;
  return { ...s, [field]: field === "n" ? Math.max(3, Math.round(value)) : value } as MapShape;
}

/** A polygon with a point put in after point `i`, halfway to the next. */
export function insertPoint(s: MapShape, i: number): MapShape {
  if (s.type !== "poly" || !s.points.length) return s;
  const a = s.points[i];
  const b = s.points[(i + 1) % s.points.length];
  const mid: Point = [r1((a[0] + b[0]) / 2), r1((a[1] + b[1]) / 2)];
  return { ...s, points: [...s.points.slice(0, i + 1), mid, ...s.points.slice(i + 1)] };
}

/** A polygon without point `i` (it keeps three at least). */
export function removePoint(s: MapShape, i: number): MapShape {
  if (s.type !== "poly" || s.points.length <= 3) return s;
  return { ...s, points: s.points.filter((_, j) => j !== i) };
}

/** A list with the item at `i` moved to `j`. */
export function moveItem<T>(list: T[], i: number, j: number): T[] {
  if (i === j || i < 0 || j < 0 || i >= list.length || j >= list.length) return list;
  const out = [...list];
  const [x] = out.splice(i, 1);
  out.splice(j, 0, x);
  return out;
}
