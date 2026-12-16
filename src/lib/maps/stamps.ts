/**
 * Stamps, as maps were saved with them: small ready-made drawings (a house, a tree, a fountain) placed
 * by name, turned and sized, each made of the map's own shapes round the origin, which may stand for a
 * thing (`link`). Maps no longer have them: a map saved with stamps is read with each stamp's shapes
 * in its place (`stampShapes`, by `MapData`), and a thing is drawn as a shape of its own.
 */
import { moveShape, turnShape } from "./edit";
import { fromOldShape, oldBand, oldPolygon, oldRing } from "./old-shapes";
import {
  circle,
  ellipse,
  path,
  pathNode,
  pathPoint,
  rect,
  type MapShape,
  type Point,
} from "./shapes";

const poly = (kind: MapShape["kind"], points: Point[]) => path(kind, points);

// The stamps were drawn with the shapes of their day, made today's.
const band = (...a: Parameters<typeof oldBand>) => fromOldShape(oldBand(...a));
const polygon = (...a: Parameters<typeof oldPolygon>) => fromOldShape(oldPolygon(...a));
const ring = (...a: Parameters<typeof oldRing>) => fromOldShape(oldRing(...a));

/** What a stamp stands for: a thing by its kind and its id. */
export type StampLink = { kind: string; id: string | number };

/** A stamp on a map: which drawing, where its middle is, turned by `rotate` degrees, `scale` times its size. */
export type MapStamp = {
  stamp: StampName;
  at: Point;
  rotate?: number;
  scale?: number;
  level?: string;
  link?: StampLink;
};

/** A stamp's drawing: its shapes round the origin, and the box they fill. */
export type StampDrawing = { w: number; h: number; shapes: MapShape[] };

const steps = (n: number, x0: number, x1: number, y0: number, y1: number) =>
  Array.from({ length: n }, (_, i) => {
    const y = y0 + ((y1 - y0) * (i + 1)) / (n + 1);
    return band("ground", x0, y, x1, y, 2);
  });

/** The drawings, in the order the editor lists them. */
export const STAMPS = {
  house: {
    w: 32,
    h: 28,
    shapes: [rect("building", -16, -14, 32, 28, 2), band("thing", -16, 0, 16, 0, 3)],
  },
  tree: {
    w: 30,
    h: 30,
    shapes: [circle("thing", 0, 0, 15), circle("thing", -4, -4, 7), circle("thing", 0, 0, 3)],
  },
  bush: { w: 18, h: 18, shapes: [circle("thing", 0, 0, 9)] },
  flowers: {
    w: 32,
    h: 32,
    shapes: [
      rect("thing", -16, -16, 32, 32, 4),
      ...[
        [-7, -7],
        [7, -7],
        [-7, 7],
        [7, 7],
      ].map(([x, y]) => circle("thing", x, y, 3)),
    ],
  },
  fountain: {
    w: 36,
    h: 36,
    shapes: [circle("ground", 0, 0, 18), circle("water", 0, 0, 13), circle("thing", 0, 0, 4)],
  },
  pond: { w: 48, h: 32, shapes: [ellipse("water", 0, 0, 24, 16)] },
  well: {
    w: 20,
    h: 20,
    shapes: [ring("building", 0, 0, [10, 10], [6, 6]), circle("water", 0, 0, 6)],
  },
  bench: { w: 24, h: 8, shapes: [rect("building", -12, -4, 24, 8, 2)] },
  column: { w: 16, h: 16, shapes: [circle("building", 0, 0, 8)] },
  lamp: { w: 12, h: 12, shapes: [circle("building", 0, 0, 6), circle("thing", 0, 0, 3)] },
  statue: {
    w: 20,
    h: 20,
    shapes: [rect("ground", -10, -10, 20, 20, 2), circle("thing", 0, 0, 6)],
  },
  stairs: {
    w: 28,
    h: 36,
    shapes: [rect("thing", -14, -18, 28, 36, 2), ...steps(4, -14, 14, -18, 18)],
  },
  bridge: {
    w: 24,
    h: 48,
    shapes: [
      rect("ground", -10, -24, 20, 48, 2),
      band("building", -11, -24, -11, 24, 2),
      band("building", 11, -24, 11, 24, 2),
    ],
  },
  fence: { w: 40, h: 4, shapes: [band("building", -20, 0, 20, 0, 4)] },
  gate: {
    w: 40,
    h: 8,
    shapes: [
      rect("building", -20, -4, 6, 8, 1),
      rect("building", 14, -4, 6, 8, 1),
      band("thing", -14, 0, 14, 0, 3),
    ],
  },
  stall: {
    w: 28,
    h: 22,
    shapes: [rect("building", -14, -8, 28, 18, 2), band("thing", -14, -9, 14, -9, 4)],
  },
  windmill: {
    w: 40,
    h: 40,
    shapes: [
      circle("building", 0, 0, 12),
      band("thing", -18, -18, 18, 18, 4),
      band("thing", -18, 18, 18, -18, 4),
    ],
  },
  rock: { w: 20, h: 20, shapes: [polygon("thing", 0, 0, 10, 6)] },
  marker: {
    w: 20,
    h: 20,
    shapes: [
      poly("thing", [
        [0, -10],
        [10, 0],
        [0, 10],
        [-10, 0],
      ]),
    ],
  },
} as const satisfies Record<string, StampDrawing>;

export type StampName = keyof typeof STAMPS;
export const STAMP_NAMES = Object.keys(STAMPS) as StampName[];

/** A shape `k` times its size, round the origin. */
function scaled(s: MapShape, k: number): MapShape {
  if (k === 1) return s;
  const m = (n: number) => Math.round(n * k * 10) / 10;
  switch (s.type) {
    case "rect":
      return { ...s, x: m(s.x), y: m(s.y), w: m(s.w), h: m(s.h), r: m(s.r) };
    case "circle":
      return { ...s, cx: m(s.cx), cy: m(s.cy), r: m(s.r), ...(s.h ? { h: m(s.h) } : {}) };
    case "ellipse":
      return {
        ...s,
        cx: m(s.cx),
        cy: m(s.cy),
        rx: m(s.rx),
        ry: m(s.ry),
        ...(s.hx !== undefined ? { hx: m(s.hx) } : {}),
        ...(s.hy !== undefined ? { hy: m(s.hy) } : {}),
      };
    case "path": {
      const h = (q: Point | null): Point | null => (q ? [m(q[0]), m(q[1])] : null);
      return {
        ...s,
        points: s.points.map((p) => {
          const n = pathNode(p);
          return pathPoint({ at: [m(n.at[0]), m(n.at[1])], in: h(n.in), out: h(n.out) });
        }),
        ...(s.w === undefined ? {} : { w: m(s.w) }),
      };
    }
  }
}

/**
 * The shapes a stamp was drawn with, where it was placed: sized, turned round its middle and moved
 * there, on its level; what it stood for goes with its first shape, the one round the others.
 */
export function stampShapes(st: MapStamp): MapShape[] {
  const d: StampDrawing = STAMPS[st.stamp] ?? STAMPS.marker;
  return d.shapes.map((s, i) => {
    const placed = moveShape(turnShape(scaled(s, st.scale ?? 1), st.rotate ?? 0, [0, 0]), ...st.at);
    return {
      ...placed,
      ...(st.level ? { level: st.level } : {}),
      ...(i === 0 && st.link ? { link: st.link } : {}),
    };
  });
}
