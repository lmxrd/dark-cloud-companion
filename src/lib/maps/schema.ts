// A map as a schema, for maps that are stored or imported (a player's maps, content files): the same
// shape as `MapDrawing` (shapes.ts, stamps.ts), checked, with limits on how much one map may hold.
import * as z from "zod/mini";
import {
  MAP_COLORS,
  OLD_SHAPE_KINDS,
  SHAPE_KINDS,
  type MapDrawing,
  type ShapeKind,
} from "./shapes";
import { fromOldShape } from "./old-shapes";
import { STAMP_NAMES, stampShapes, type StampName } from "./stamps";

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

/** A colour over a shape's kind's. */
const Color = z.optional(z.enum(MAP_COLORS));

/** The map a door or a shape leads to. */
const Id = z.string().check(z.minLength(1), z.maxLength(100));
const To = z.optional(z.object({ map: Id, door: z.optional(Id), atlas: z.optional(z.boolean()) }));

/** Degrees a shape is turned round its middle. */
const Turn = z.optional(N);

/** A path's point: a corner, a smooth point, or one with two handles of its own (`PathPoint`). */
const PathPointData = z.union([
  z.tuple([N, N]),
  z.tuple([N, N, N, N]),
  z.tuple([N, N, N, N, N, N]),
]);

/** Today's shapes. */
const ShapeNow = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("rect"),
    kind: Kind,
    level: Level,
    link: Link,
    name: Name,
    color: Color,
    to: To,
    rotate: Turn,
    x: N,
    y: N,
    w: N,
    h: N,
    r: N,
  }),
  z.object({
    type: z.literal("ellipse"),
    kind: Kind,
    level: Level,
    link: Link,
    name: Name,
    color: Color,
    to: To,
    rotate: Turn,
    cx: N,
    cy: N,
    rx: N,
    ry: N,
    hx: z.optional(N),
    hy: z.optional(N),
  }),
  z.object({
    type: z.literal("path"),
    kind: Kind,
    level: Level,
    link: Link,
    name: Name,
    color: Color,
    to: To,
    points: z.array(PathPointData).check(z.minLength(2), z.maxLength(1000)),
    w: z.optional(z.number().check(z.positive(), z.maximum(10_000))),
  }),
]);

/** The shapes maps had before there were three, read as today's (`fromOldShape`). */
const OldShapeData = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("circle"),
    kind: Kind,
    level: Level,
    link: Link,
    name: Name,
    to: To,
    cx: N,
    cy: N,
    r: N,
    h: z.optional(N),
  }),
  z.object({
    type: z.literal("polygon"),
    kind: Kind,
    level: Level,
    link: Link,
    name: Name,
    to: To,
    rotate: Turn,
    cx: N,
    cy: N,
    r: N,
    n: z.number().check(z.int(), z.minimum(3), z.maximum(64)),
  }),
  z.object({
    type: z.literal("ring"),
    kind: Kind,
    level: Level,
    link: Link,
    name: Name,
    to: To,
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
    to: To,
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
    to: To,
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
    to: To,
    points: z.array(Point).check(z.minLength(3), z.maxLength(500)),
  }),
]);

export const MapShapeData = z.union([
  ShapeNow,
  z.pipe(
    OldShapeData,
    z.transform((s): z.output<typeof ShapeNow> => fromOldShape(s)),
  ),
]);
export type MapShapeData = z.infer<typeof MapShapeData>;

/** A stamp, as maps were saved with them: read as its shapes (`stampShapes`). */
const OldStamp = z.object({
  stamp: z.enum(STAMP_NAMES as [StampName, ...StampName[]]),
  at: Point,
  rotate: z.optional(N),
  scale: z.optional(z.number().check(z.positive(), z.maximum(100))),
  level: Level,
  link: Link,
});

/** A map: its size, levels, shapes, labels and pins; one saved with stamps has their shapes instead. */
export const MapData = z.pipe(
  z.object({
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
    stamps: z.optional(z.array(OldStamp).check(z.maxLength(1000))),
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
    doors: z.optional(
      z
        .array(z.object({ id: Id, at: Point, level: Level, name: Name, to: To }))
        .check(z.maxLength(500)),
    ),
  }),
  z.transform(({ stamps, ...m }) =>
    stamps?.length
      ? { ...m, shapes: [...m.shapes, ...(stamps.flatMap(stampShapes) as typeof m.shapes)] }
      : m,
  ),
);
export type MapData = z.output<typeof MapData>;

// The schema's maps are maps the editor and the map's drawing take.
const _sameShape = (m: MapData): MapDrawing => m;
void _sameShape;
