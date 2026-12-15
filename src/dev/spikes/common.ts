// Shared by the map editor trials (src/dev/spikes/): never built, served by the dev server only.
import type { MapDrawing, MapShape, Point, ShapeKind } from "@/lib/maps/shapes";
import { moveShape, shapeBounds } from "@/lib/maps/edit";

export type SpikeThing = { kind: string; id: string | number; n?: number; name: string };
export type SpikeProps = { map: MapDrawing; things: SpikeThing[] };

export const FILL: Record<ShapeKind, string> = {
  floor: "#3a4152",
  walkway: "#4b5262",
  building: "#6d5a48",
  landmark: "#8b6f3c",
  water: "#2e5b7a",
  planting: "#3f6b45",
};
export const STROKE = "#d8d1c3";

const r1 = (n: number) => Math.round(n * 10) / 10;

/** A shape in its own box's frame: its box's corner, and the shape moved there from the origin. */
export function toLocal(s: MapShape) {
  const b = shapeBounds(s);
  return { x: b.x, y: b.y, w: b.w, h: b.h, local: moveShape(s, -b.x, -b.y) };
}
export const fromLocal = (local: MapShape, x: number, y: number) => moveShape(local, x, y);

/** A shape in its box's frame scaled by sx, sy from the box's corner. */
export function scaleShape(s: MapShape, sx: number, sy: number): MapShape {
  const sa = (Math.abs(sx) + Math.abs(sy)) / 2;
  const X = (n: number) => r1(n * sx);
  const Y = (n: number) => r1(n * sy);
  switch (s.type) {
    case "rect":
      return { ...s, x: X(s.x), y: Y(s.y), w: X(s.w), h: Y(s.h) };
    case "circle":
    case "polygon":
      return { ...s, cx: X(s.cx), cy: Y(s.cy), r: r1(s.r * sa) };
    case "ellipse":
      return { ...s, cx: X(s.cx), cy: Y(s.cy), rx: X(s.rx), ry: Y(s.ry) };
    case "ring":
      return { ...s, cx: X(s.cx), cy: Y(s.cy), rx: X(s.rx), ry: Y(s.ry), hx: X(s.hx), hy: Y(s.hy) };
    case "arch":
      return {
        ...s,
        cx: X(s.cx),
        cy: Y(s.cy),
        rx: X(s.rx),
        ry: Y(s.ry),
        w: r1(s.w * sa),
        legs: Y(s.legs),
      };
    case "band":
      return { ...s, x1: X(s.x1), y1: Y(s.y1), x2: X(s.x2), y2: Y(s.y2), w: r1(s.w * sa) };
    case "poly":
      return { ...s, points: s.points.map(([x, y]): Point => [X(x), Y(y)]) };
  }
}

/** The pins' things by their kind and id. */
export const thingKey = (kind: string, id: string | number) => `${kind}:${id}`;

export const KIND_COLOR: Record<string, string> = {
  pickup: "#f2c94c",
  item: "#f29c4c",
  person: "#6fcf97",
  photo: "#56ccf2",
  fishing: "#2d9cdb",
  shop: "#bb6bd9",
  georama: "#eb5757",
};
/** What a pin shows: a pickup's number, or the first letter of its kind. */
export const pinLabel = (t: SpikeThing | undefined, kind: string) =>
  t?.n ? String(t.n) : kind[0]!.toUpperCase();
