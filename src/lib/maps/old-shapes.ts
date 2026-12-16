/**
 * The shapes maps had before there were three (a circle, a regular polygon, a ring, an arch, a band and
 * a polygon of any points), and each made one of today's: a circle an ellipse of equal radii, a ring
 * an ellipse with a hole, a band a line, the others closed paths. Maps saved with them (a player's, content files, stamps) are read with these.
 */
import {
  pathPoint,
  turnPoint,
  type EllipseShape,
  type MapRef,
  type PathShape,
  type Point,
  type ShapeKind,
  type ShapeLink,
} from "./shapes";

type Common = { kind: ShapeKind; level?: string; link?: ShapeLink; name?: string; to?: MapRef };
/** A regular polygon of `n` sides round a centre. */
export type OldPolygon = Common & {
  type: "polygon";
  rotate?: number;
  cx: number;
  cy: number;
  r: number;
  n: number;
};
/** A circle, with a hole of radius `h` in its middle if it has one. */
export type OldCircle = Common & { type: "circle"; cx: number; cy: number; r: number; h?: number };
/** An ellipse with an ellipse cut out of its middle. */
export type OldRing = Common & {
  type: "ring";
  rotate?: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  hx: number;
  hy: number;
};
/** The top half of a ring `w` wide, its two ends carried on down `legs` far. */
export type OldArch = Common & {
  type: "arch";
  rotate?: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  w: number;
  legs: number;
};
/** A straight band from one point to another, `w` wide. */
export type OldBand = Common & {
  type: "band";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  w: number;
};
/** A polygon of any points. */
export type OldPoly = Common & { type: "poly"; points: Point[] };
export type OldShape = OldCircle | OldPolygon | OldRing | OldArch | OldBand | OldPoly;

const r1 = (n: number) => Math.round(n * 10) / 10;

/** The fields every shape has, as the old shape had them. */
function common(s: OldShape): Common {
  return {
    kind: s.kind,
    ...(s.level ? { level: s.level } : {}),
    ...(s.link ? { link: s.link } : {}),
    ...(s.name ? { name: s.name } : {}),
    ...(s.to ? { to: s.to } : {}),
  };
}

/** How long a quarter of an ellipse's handles are, as a share of its radius. */
const QUARTER = 0.5523;

/** An old shape as today's. */
export function fromOldShape(s: OldShape): PathShape | EllipseShape {
  const c = common(s);
  switch (s.type) {
    case "circle":
      return {
        type: "ellipse",
        ...c,
        cx: s.cx,
        cy: s.cy,
        rx: s.r,
        ry: s.r,
        ...(s.h ? { hx: s.h, hy: s.h } : {}),
      };
    case "ring": {
      const turned = s.rotate ? { rotate: s.rotate } : {};
      return {
        type: "ellipse",
        ...c,
        ...turned,
        cx: s.cx,
        cy: s.cy,
        rx: s.rx,
        ry: s.ry,
        hx: s.hx,
        hy: s.hy,
      };
    }
    case "band":
      return {
        type: "path",
        ...c,
        points: [
          [s.x1, s.y1],
          [s.x2, s.y2],
        ],
        w: s.w,
      };
    case "poly":
      return { type: "path", ...c, points: s.points.map(([x, y]) => [x, y]) };
    case "polygon": {
      const n = Math.max(3, s.n);
      const at = (i: number): Point => {
        const a = ((i + 0.5) / n) * 2 * Math.PI;
        const p = turnPoint(
          [s.cx + s.r * Math.cos(a), s.cy + s.r * Math.sin(a)],
          [s.cx, s.cy],
          s.rotate ?? 0,
        );
        return [r1(p[0]), r1(p[1])];
      };
      return { type: "path", ...c, points: Array.from({ length: n }, (_, i) => at(i)) };
    }
    case "arch": {
      const { cx, cy, rx, ry, legs } = s;
      const [ix, iy] = [Math.max(0, rx - s.w), Math.max(0, ry - s.w)];
      const turn = s.rotate ?? 0;
      // Each point and its handles (offsets), before the arch is turned.
      const nodes: [Point, Point | null, Point | null][] = [
        [[cx - rx, cy + legs], null, null],
        [[cx - rx, cy], null, [0, -QUARTER * ry]],
        [
          [cx, cy - ry],
          [-QUARTER * rx, 0],
          [QUARTER * rx, 0],
        ],
        [[cx + rx, cy], [0, -QUARTER * ry], null],
        [[cx + rx, cy + legs], null, null],
        [[cx + ix, cy + legs], null, null],
        [[cx + ix, cy], null, [0, -QUARTER * iy]],
        [
          [cx, cy - iy],
          [QUARTER * ix, 0],
          [-QUARTER * ix, 0],
        ],
        [[cx - ix, cy], [0, -QUARTER * iy], null],
        [[cx - ix, cy + legs], null, null],
      ];
      const p = (q: Point): Point => {
        const t = turnPoint(q, [cx, cy], turn);
        return [r1(t[0]), r1(t[1])];
      };
      const h = (q: Point | null): Point | null => {
        if (!q) return null;
        const t = turnPoint(q, [0, 0], turn);
        return [r1(t[0]), r1(t[1])];
      };
      return {
        type: "path",
        ...c,
        points: nodes.map(([at, i, o]) => pathPoint({ at: p(at), in: h(i), out: h(o) })),
      };
    }
  }
}

// The old helpers, for the stamps maps were once saved with.

export const oldCircle = (kind: ShapeKind, cx: number, cy: number, r: number): OldCircle => ({
  type: "circle",
  kind,
  cx,
  cy,
  r,
});
export const oldPolygon = (
  kind: ShapeKind,
  cx: number,
  cy: number,
  r: number,
  n = 8,
): OldPolygon => ({
  type: "polygon",
  kind,
  cx,
  cy,
  r,
  n,
});
export const oldRing = (
  kind: ShapeKind,
  cx: number,
  cy: number,
  [rx, ry]: [number, number],
  [hx, hy]: [number, number],
): OldRing => ({ type: "ring", kind, cx, cy, rx, ry, hx, hy });
export const oldBand = (
  kind: ShapeKind,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  w: number,
): OldBand => ({ type: "band", kind, x1, y1, x2, y2, w });
