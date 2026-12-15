// A map as a schema, for maps that are stored or imported (a player's maps, content files): the same
// shape as `MapDrawing` (shapes.ts, stamps.ts), checked, with limits on how much one map may hold.
import * as z from "zod/mini";
import { SHAPE_KINDS, type MapDrawing } from "./shapes";
import { STAMP_NAMES, type StampName } from "./stamps";

const N = z.number().check(z.refine(Number.isFinite));
const Level = z.optional(z.string().check(z.minLength(1), z.maxLength(100)));
const Kind = z.enum(SHAPE_KINDS);
const Point = z.tuple([N, N]);
const ThingId = z.union([z.string().check(z.maxLength(200)), N]);

/** Degrees a shape is turned round its middle. */
const Turn = z.optional(N);

export const MapShapeData = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("rect"),
    kind: Kind,
    level: Level,
    rotate: Turn,
    x: N,
    y: N,
    w: N,
    h: N,
    r: N,
  }),
  z.object({ type: z.literal("circle"), kind: Kind, level: Level, cx: N, cy: N, r: N }),
  z.object({
    type: z.literal("polygon"),
    kind: Kind,
    level: Level,
    rotate: Turn,
    cx: N,
    cy: N,
    r: N,
    n: z.number().check(z.int(), z.minimum(3), z.maximum(64)),
  }),
  z.object({
    type: z.literal("ellipse"),
    kind: Kind,
    level: Level,
    rotate: Turn,
    cx: N,
    cy: N,
    rx: N,
    ry: N,
  }),
  z.object({
    type: z.literal("ring"),
    kind: Kind,
    level: Level,
    rotate: Turn,
    cx: N,
    cy: N,
    rx: N,
    ry: N,
    hx: N,
    hy: N,
  }),
  z.object({
    type: z.literal("arch"),
    kind: Kind,
    level: Level,
    rotate: Turn,
    cx: N,
    cy: N,
    rx: N,
    ry: N,
    w: N,
    legs: N,
  }),
  z.object({
    type: z.literal("band"),
    kind: Kind,
    level: Level,
    x1: N,
    y1: N,
    x2: N,
    y2: N,
    w: N,
  }),
  z.object({
    type: z.literal("poly"),
    kind: Kind,
    level: Level,
    points: z.array(Point).check(z.minLength(3), z.maxLength(500)),
  }),
]);
export type MapShapeData = z.infer<typeof MapShapeData>;

/** A map: its size, levels, shapes, stamps, labels and pins. */
export const MapData = z.object({
  width: z.number().check(z.positive(), z.maximum(100_000)),
  height: z.number().check(z.positive(), z.maximum(100_000)),
  levels: z.optional(
    z
      .array(
        z.object({
          id: z.string().check(z.minLength(1), z.maxLength(100)),
          name: z.string().check(z.minLength(1), z.maxLength(100)),
        }),
      )
      .check(z.maxLength(20)),
  ),
  shapes: z.array(MapShapeData).check(z.maxLength(2000)),
  stamps: z.optional(
    z
      .array(
        z.object({
          stamp: z.enum(STAMP_NAMES as [StampName, ...StampName[]]),
          at: Point,
          rotate: z.optional(N),
          scale: z.optional(z.number().check(z.positive(), z.maximum(100))),
          level: Level,
          link: z.optional(
            z.object({ kind: z.string().check(z.minLength(1), z.maxLength(50)), id: ThingId }),
          ),
        }),
      )
      .check(z.maxLength(1000)),
  ),
  labels: z
    .array(
      z.object({
        text: z.string().check(z.maxLength(200)),
        x: N,
        y: N,
        anchor: z.optional(z.enum(["start", "middle", "end"])),
        level: Level,
      }),
    )
    .check(z.maxLength(1000)),
  pins: z
    .array(
      z.object({
        kind: z.string().check(z.minLength(1), z.maxLength(50)),
        id: ThingId,
        at: Point,
        level: Level,
      }),
    )
    .check(z.maxLength(1000)),
});
export type MapData = z.infer<typeof MapData>;

// The schema's maps are maps the editor and the map's drawing take.
const _sameShape = (m: MapData): MapDrawing => m;
void _sameShape;
