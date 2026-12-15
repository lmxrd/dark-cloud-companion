// A map as a schema, for maps that are stored or imported (a player's maps, content files): the same
// shape as `MapDrawing` (shapes.ts, stamps.ts), checked, with limits on how much one map may hold.
import * as z from "zod/mini";
import { OLD_SHAPE_KINDS, SHAPE_KINDS, type MapDrawing, type ShapeKind } from "./shapes";
import { STAMP_NAMES, type StampName } from "./stamps";

const N = z.number().check(z.refine(Number.isFinite));
const Level = z.optional(z.string().check(z.minLength(1), z.maxLength(100)));
const Point = z.tuple([N, N]);
const ThingId = z.union([z.string().check(z.maxLength(200)), N]);
/** A shape's kind; one of the kinds maps had before they were four is read as the kind it is now. */
const OLD = Object.keys(OLD_SHAPE_KINDS) as (keyof typeof OLD_SHAPE_KINDS)[];
const Kind = z.union([
  z.enum(SHAPE_KINDS),
  z.pipe(
    z.enum(OLD as [keyof typeof OLD_SHAPE_KINDS, ...(keyof typeof OLD_SHAPE_KINDS)[]]),
    z.transform((k): ShapeKind => OLD_SHAPE_KINDS[k]),
  ),
]);
/** The thing a shape or a stamp stands for. */
const Link = z.optional(
  z.object({ kind: z.string().check(z.minLength(1), z.maxLength(50)), id: ThingId }),
);

/** A name written on a shape. */
const Name = z.optional(z.string().check(z.minLength(1), z.maxLength(100)));

/** Degrees a shape is turned round its middle. */
const Turn = z.optional(N);

export const MapShapeData = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("rect"),
    kind: Kind,
    level: Level,
    link: Link,
    name: Name,
    rotate: Turn,
    x: N,
    y: N,
    w: N,
    h: N,
    r: N,
  }),
  z.object({
    type: z.literal("circle"),
    kind: Kind,
    level: Level,
    link: Link,
    name: Name,
    cx: N,
    cy: N,
    r: N,
  }),
  z.object({
    type: z.literal("polygon"),
    kind: Kind,
    level: Level,
    link: Link,
    name: Name,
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
    link: Link,
    name: Name,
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
    link: Link,
    name: Name,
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
    link: Link,
    name: Name,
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
    link: Link,
    name: Name,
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
    link: Link,
    name: Name,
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
  ground: z.optional(z.string().check(z.minLength(1), z.maxLength(100))),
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
          link: Link,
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

/**
 * A map as it is stored: a shape of a map is never green (that is a stamp's drawing's), so one drawn
 * so is stored as a thing.
 */
export const storedMap = (m: MapDrawing): MapData =>
  ({
    ...m,
    shapes: m.shapes.map((x) => (x.kind === "planting" ? { ...x, kind: "thing" } : x)),
  }) as MapData;

// The schema's maps are maps the editor and the map's drawing take.
const _sameShape = (m: MapData): MapDrawing => m;
void _sameShape;
