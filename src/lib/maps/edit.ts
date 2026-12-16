/**
 * Editing a map's shapes: the handles each shape is changed by, moving a shape, drawing a new one by
 * dragging from one point to another (a path point by point, with the pen), snapping to a grid, and
 * the measures the editor's fields show.
 * Pure functions on the shapes of `shapes.ts`; nothing here names a game.
 */
import {
  DEFAULT_RECT_RADIUS,
  flattenPath,
  isTurnable,
  pathNode,
  pathOutline,
  pathPoint,
  shapeCenter,
  shapeTurn,
  turnPoint,
  type MapShape,
  type PathPoint,
  type PathShape,
  type Point,
  type ShapeKind,
} from "./shapes";

/** A point of a shape that can be dragged: its name for `dragHandle`, and where it is. */
export type Handle = { id: string; at: Point };

const r1 = (n: number) => Math.round(n * 10) / 10;
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** A number snapped to a grid of `step` (no grid when `step` is 0). */
export const snap = (n: number, step: number) => (step > 0 ? Math.round(n / step) * step : r1(n));
export const snapPoint = ([x, y]: Point, step: number): Point => [snap(x, step), snap(y, step)];

/** Where a line's width is dragged: beside its first point, square to its first piece. */
function widthAt(s: PathShape): Point {
  const pts = flattenPath(s.points, false);
  const [a, b] = [pts[0]!, pts[1] ?? [pts[0]![0] + 1, pts[0]![1]]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const half = (s.w ?? 0) / 2;
  return [a[0] - ((b[1] - a[1]) / len) * half, a[1] + ((b[0] - a[0]) / len) * half];
}

/**
 * The handles of a shape: a rectangle's corners and sides; a circle's or an ellipse's edge, and the
 * edge of the hole in its middle (at its centre while it has none: dragged out, it makes a ring); a
 * path's points (`p<i>`), the ends of their curve handles (`i<i>`, `o<i>`) and a line's width.
 */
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
      return [
        { id: "r", at: [s.cx + s.r, s.cy] },
        { id: "hole", at: [s.cx - (s.h ?? 0), s.cy] },
      ];
    case "ellipse":
      return [
        { id: "rx", at: [s.cx + s.rx, s.cy] },
        { id: "ry", at: [s.cx, s.cy + s.ry] },
        { id: "hole", at: [s.cx - (s.hx ?? 0), s.cy] },
      ];
    case "path": {
      const nodes = s.points.map(pathNode);
      return [
        ...nodes.flatMap(({ at, in: i, out: o }, k) => [
          ...(i ? [{ id: `i${k}`, at: [at[0] + i[0], at[1] + i[1]] as Point }] : []),
          ...(o ? [{ id: `o${k}`, at: [at[0] + o[0], at[1] + o[1]] as Point }] : []),
        ]),
        ...nodes.map(({ at }, k) => ({ id: `p${k}`, at })),
        ...(s.w !== undefined ? [{ id: "w", at: widthAt(s) }] : []),
      ];
    }
  }
}

/** Whether a handle is a curve handle's end (drawn smaller, with a line to its point). */
export const isCurveHandle = (id: string) => /^[io]\d+$/.test(id);

/** A path's point with a change to where it is or its handles. */
function setNode(
  s: PathShape,
  k: number,
  f: (n: ReturnType<typeof pathNode>) => ReturnType<typeof pathNode>,
) {
  return { ...s, points: s.points.map((p, j) => (j === k ? pathPoint(f(pathNode(p))) : p)) };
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
    case "circle": {
      const d = r1(dist([s.cx, s.cy], [px, py]));
      if (id === "r") return { ...s, r: Math.max(1, d) };
      // The hole: none while the handle is near the centre, never as big as the circle.
      const { h: _, ...rest } = s;
      return d < 3 ? rest : { ...rest, h: Math.min(d, r1(s.r - 1)) };
    }
    case "ellipse": {
      if (id === "rx" || id === "ry")
        return { ...s, [id]: Math.max(1, r1(Math.abs(id === "rx" ? px - s.cx : py - s.cy))) };
      // The hole keeps the ellipse's proportions.
      const t = Math.min(0.97, Math.abs(px - s.cx) / (Math.abs(s.rx) || 1));
      const { hx: _, hy: __, ...rest } = s;
      return t * Math.abs(s.rx) < 3 ? rest : { ...rest, hx: r1(s.rx * t), hy: r1(s.ry * t) };
    }
    case "path": {
      if (id === "w") {
        const pts = flattenPath(s.points, false);
        const [a, b] = [pts[0]!, pts[1] ?? pts[0]!];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const d = Math.abs((b[0] - a[0]) * (a[1] - py) - (a[0] - px) * (b[1] - a[1])) / len;
        return { ...s, w: r1(Math.max(1, 2 * d)) };
      }
      const k = Number(id.slice(1));
      if (id[0] === "p") return setNode(s, k, (n) => ({ ...n, at: [px, py] }));
      // A curve handle: a smooth point's other handle follows it, opposite.
      const smooth = s.points[k]?.length === 4;
      const h: Point = [r1(px - s.points[k]![0]), r1(py - s.points[k]![1])];
      const back: Point = [-h[0], -h[1]];
      return setNode(s, k, (n) =>
        id[0] === "o"
          ? { ...n, out: h, ...(smooth ? { in: back } : {}) }
          : { ...n, in: h, ...(smooth ? { out: back } : {}) },
      );
    }
  }
}

/**
 * A path with point `k` made a corner if it is curved, or smooth if it is a corner: its handles along
 * the line from the point before it to the one after, a third of the way to each.
 */
export function togglePointCurve(s: MapShape, k: number): MapShape {
  if (s.type !== "path" || !s.points[k]) return s;
  const n = pathNode(s.points[k]);
  if (n.in || n.out) return setNode(s, k, (m) => ({ ...m, in: null, out: null }));
  const closed = s.w === undefined;
  const at = (j: number) => {
    const m = s.points.length;
    const q = closed ? s.points[(j + m) % m]! : s.points[Math.min(m - 1, Math.max(0, j))]!;
    return [q[0], q[1]] as Point;
  };
  const [a, b] = [at(k - 1), at(k + 1)];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const out: Point = [r1(dx / 6), r1(dy / 6)];
  return setNode(s, k, (m) => ({ ...m, out, in: [-out[0], -out[1]] }));
}

/** The point a shape is placed by, which snaps to the grid when it is moved. */
export function shapeAnchor(s: MapShape): Point {
  switch (s.type) {
    case "rect":
      return [s.x, s.y];
    case "path":
      return s.points[0] ? [s.points[0][0], s.points[0][1]] : [0, 0];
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
    case "path":
      return {
        ...s,
        points: s.points.map((p) => [m(p[0], dx), m(p[1], dy), ...p.slice(2)] as PathPoint),
      };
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
 * and moved with it, a path's points and their handles turned.
 */
export function turnShape(s: MapShape, degrees: number, c: Point = shapeCenter(s)): MapShape {
  if (!degrees) return s;
  const t = (p: Point): Point => {
    const [x, y] = turnPoint(p, c, degrees);
    return [r1(x), r1(y)];
  };
  if (s.type === "path") {
    const h = (q: Point | null): Point | null => {
      if (!q) return null;
      const [x, y] = turnPoint(q, [0, 0], degrees);
      return [r1(x), r1(y)];
    };
    return {
      ...s,
      points: s.points.map((p) => {
        const n = pathNode(p);
        return pathPoint({ at: t(n.at), in: h(n.in), out: h(n.out) });
      }),
    };
  }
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
      : s.type === "path"
        ? pathOutline(s)
        : s.type === "circle"
          ? [
              [s.cx - s.r, s.cy - s.r],
              [s.cx + s.r, s.cy + s.r],
            ]
          : [
              [s.cx - s.rx, s.cy - s.ry],
              [s.cx + s.rx, s.cy + s.ry],
            ];
  if (!pts.length) return { x: 0, y: 0, w: 0, h: 0 };
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** How big a shape drawn by a click (rather than a drag) is. */
const CLICK_SIZE = 40;

/** The shapes drawn by dragging; a path is drawn point by point (`penPath`). */
export type DragShapeType = "rect" | "circle" | "ellipse";

/** A new shape drawn by dragging from `a` to `b` (from a corner, or from the centre out). */
export function shapeFromDrag(type: DragShapeType, kind: ShapeKind, a: Point, b: Point): MapShape {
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
    case "ellipse":
      return { type, kind, cx, cy, rx: r1(dx), ry: r1(dy) };
  }
}

/**
 * A path being drawn with the pen, its last point dragged to `p`: a corner where the press let go
 * where it began, else a smooth point with its curve leaving toward `p`.
 */
export function penDrag(points: PathPoint[], p: Point): PathPoint[] {
  const last = points.at(-1);
  if (!last) return points;
  const out: Point = [r1(p[0] - last[0]), r1(p[1] - last[1])];
  const corner = Math.hypot(out[0], out[1]) < 3;
  return [...points.slice(0, -1), corner ? [last[0], last[1]] : [last[0], last[1], out[0], out[1]]];
}

/** The measures of a shape the editor shows as number fields, in the order of its helper's arguments. */
export function shapeFields(s: MapShape): string[] {
  switch (s.type) {
    case "rect":
      return ["x", "y", "w", "h", "r"];
    case "circle":
      return ["cx", "cy", "r"];
    case "ellipse":
      return ["cx", "cy", "rx", "ry"];
    case "path":
      return s.w === undefined ? [] : ["w"];
  }
}

/** A shape with one of its measures set. */
export function setField(s: MapShape, field: string, value: number): MapShape {
  if (!Number.isFinite(value) || !shapeFields(s).includes(field)) return s;
  return { ...s, [field]: value } as MapShape;
}

/** A path made a line `w` wide, or closed (`w` undefined); a closed path keeps three points at least. */
export function setPathWidth(s: MapShape, w: number | undefined): MapShape {
  if (s.type !== "path") return s;
  const { w: _, ...rest } = s;
  if (w === undefined) return s.points.length < 3 ? s : rest;
  return { ...rest, w };
}

/** A path with a point put in after point `k`, halfway to the next. */
export function insertPoint(s: MapShape, k: number): MapShape {
  if (s.type !== "path" || !s.points.length) return s;
  if (s.w !== undefined && k >= s.points.length - 1) return s;
  const a = s.points[k]!;
  const b = s.points[(k + 1) % s.points.length]!;
  const mid: PathPoint = [r1((a[0] + b[0]) / 2), r1((a[1] + b[1]) / 2)];
  return { ...s, points: [...s.points.slice(0, k + 1), mid, ...s.points.slice(k + 1)] };
}

/** A path without point `k`: a line keeps two at least, a closed path three. */
export function removePoint(s: MapShape, k: number): MapShape {
  if (s.type !== "path" || s.points.length <= (s.w === undefined ? 3 : 2)) return s;
  return { ...s, points: s.points.filter((_, j) => j !== k) };
}

/** A list with the item at `i` moved to `j`. */
export function moveItem<T>(list: T[], i: number, j: number): T[] {
  if (i === j || i < 0 || j < 0 || i >= list.length || j >= list.length) return list;
  const out = [...list];
  const [x] = out.splice(i, 1);
  out.splice(j, 0, x);
  return out;
}
