/**
 * Stamps: small ready-made drawings (a house, a tree, a fountain) placed on a map by name, turned and
 * sized, each made of the map's own shapes in its own frame round the origin. A stamp may stand for a
 * thing (`link`: what kind and which), as a pin does; what it links to is the game's business.
 */
import {
  band,
  circle,
  ellipse,
  poly,
  polygon,
  rect,
  ring,
  type MapShape,
  type Point,
} from "./shapes";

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
    return band("walkway", x0, y, x1, y, 2);
  });

/** The drawings, in the order the editor lists them. */
export const STAMPS = {
  house: {
    w: 32,
    h: 28,
    shapes: [rect("building", -16, -14, 32, 28, 2), band("landmark", -16, 0, 16, 0, 3)],
  },
  tree: {
    w: 30,
    h: 30,
    shapes: [
      circle("planting", 0, 0, 15),
      circle("planting", -4, -4, 7),
      circle("landmark", 0, 0, 3),
    ],
  },
  bush: { w: 18, h: 18, shapes: [circle("planting", 0, 0, 9)] },
  flowers: {
    w: 32,
    h: 32,
    shapes: [
      rect("planting", -16, -16, 32, 32, 4),
      ...[
        [-7, -7],
        [7, -7],
        [-7, 7],
        [7, 7],
      ].map(([x, y]) => circle("landmark", x, y, 3)),
    ],
  },
  fountain: {
    w: 36,
    h: 36,
    shapes: [circle("floor", 0, 0, 18), circle("water", 0, 0, 13), circle("landmark", 0, 0, 4)],
  },
  pond: { w: 48, h: 32, shapes: [ellipse("water", 0, 0, 24, 16)] },
  well: {
    w: 20,
    h: 20,
    shapes: [ring("building", 0, 0, [10, 10], [6, 6]), circle("water", 0, 0, 6)],
  },
  bench: { w: 24, h: 8, shapes: [rect("building", -12, -4, 24, 8, 2)] },
  column: { w: 16, h: 16, shapes: [circle("building", 0, 0, 8)] },
  lamp: { w: 12, h: 12, shapes: [circle("building", 0, 0, 6), circle("landmark", 0, 0, 3)] },
  statue: {
    w: 20,
    h: 20,
    shapes: [rect("floor", -10, -10, 20, 20, 2), circle("landmark", 0, 0, 6)],
  },
  stairs: {
    w: 28,
    h: 36,
    shapes: [rect("landmark", -14, -18, 28, 36, 2), ...steps(4, -14, 14, -18, 18)],
  },
  bridge: {
    w: 24,
    h: 48,
    shapes: [
      rect("walkway", -10, -24, 20, 48, 2),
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
      band("landmark", -14, 0, 14, 0, 3),
    ],
  },
  stall: {
    w: 28,
    h: 22,
    shapes: [rect("building", -14, -8, 28, 18, 2), band("landmark", -14, -9, 14, -9, 4)],
  },
  windmill: {
    w: 40,
    h: 40,
    shapes: [
      circle("building", 0, 0, 12),
      band("landmark", -18, -18, 18, 18, 4),
      band("landmark", -18, 18, 18, -18, 4),
    ],
  },
  rock: { w: 20, h: 20, shapes: [polygon("landmark", 0, 0, 10, 6)] },
  marker: {
    w: 20,
    h: 20,
    shapes: [
      poly("landmark", [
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

/** A stamp of a drawing at x, y (its middle). */
export function stamp(
  name: StampName,
  x: number,
  y: number,
  options: Omit<MapStamp, "stamp" | "at"> = {},
): MapStamp {
  return { stamp: name, at: [x, y], ...options };
}

/** The SVG transform that places a stamp's drawing. */
export function stampTransform(s: MapStamp): string {
  const [x, y] = s.at;
  return (
    `translate(${x} ${y})` +
    (s.rotate ? ` rotate(${s.rotate})` : "") +
    (s.scale && s.scale !== 1 ? ` scale(${s.scale})` : "")
  );
}

/** The box round a stamp as placed (round its turned corners). */
export function stampBounds(s: MapStamp): { x: number; y: number; w: number; h: number } {
  const d = STAMPS[s.stamp] ?? STAMPS.marker;
  const k = s.scale ?? 1;
  const a = ((s.rotate ?? 0) * Math.PI) / 180;
  const [hw, hh] = [(d.w * k) / 2, (d.h * k) / 2];
  const w = Math.abs(hw * Math.cos(a)) + Math.abs(hh * Math.sin(a));
  const h = Math.abs(hw * Math.sin(a)) + Math.abs(hh * Math.cos(a));
  return { x: s.at[0] - w, y: s.at[1] - h, w: 2 * w, h: 2 * h };
}
