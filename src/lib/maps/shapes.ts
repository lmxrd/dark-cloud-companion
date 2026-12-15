/**
 * Maps drawn for the app: plain shapes (floors, walkways, buildings) and labels in a view box, themed
 * by the page's colours, and pins on the spots of things. Nothing here names a game: a game's maps
 * give their pins kinds of their own.
 *
 * A shape is kept as what it is and its measures (a rectangle's corner, size and rounding), so that
 * the map editor can change it; its outline is worked out when it is drawn (`shapePath`). A rectangle,
 * an ellipse, a ring, an arch or a regular polygon can be turned round its middle (`rotate`); a band and
 * a polygon of any points are turned by their points, and a circle looks the same either way. The helpers
 * (`rect`, `circle`, …) make them, so that a map file reads as a list of shapes.
 */

/**
 * What a shape is, which sets its colours: ground to walk on, water, a building, or a thing (a
 * landmark, a tree, a stall: anything that is something, which may link to the thing it is).
 */
export const SHAPE_KINDS = ["ground", "water", "building", "thing"] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];

/**
 * The kinds a map's shapes had before they were four, and the kind each is now: maps saved or written
 * with them are read with these.
 */
export const OLD_SHAPE_KINDS = {
  floor: "ground",
  walkway: "ground",
  landmark: "thing",
  planting: "thing",
} as const satisfies Record<string, ShapeKind>;

/** What a shape stands for, when it is a thing of the game's: its kind and its id. */
export type ShapeLink = { kind: string; id: string | number };

/**
 * Where a door or a shape leads: a map, by its id, and the door on it to arrive at. A map is one of
 * its own set (the app's maps lead to the app's, a player's to the player's), or with `atlas` one of
 * the app's own maps, which a player's map may lead to.
 */
export type MapRef = { map: string; door?: string; atlas?: boolean };

/**
 * A door: a spot on a map that leads to another map (a town's gate to the world, a house's door to
 * its inside), arriving at a door there. Each side is a door of its own, on its own map, so a way may
 * lead one way only.
 */
export type MapDoor = {
  /** Its id on its map, that a door leading here arrives at. */
  id: string;
  at: Point;
  level?: string;
  name?: string;
  to?: MapRef;
};

export type Point = [number, number];

/** A rectangle with rounded corners. */
export type RectShape = {
  type: "rect";
  kind: ShapeKind;
  level?: string;
  /** The thing it stands for (a thing's shape). */
  link?: ShapeLink;
  /** A name written on its middle, as a label that goes with it. */
  name?: string;
  /** The map it leads to: a building to its inside, a town to its map. */
  to?: MapRef;
  /** Degrees turned clockwise round its middle (`shapeCenter`). */
  rotate?: number;
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
};
/** A circle. */
export type CircleShape = {
  type: "circle";
  kind: ShapeKind;
  level?: string;
  /** The thing it stands for (a thing's shape). */
  link?: ShapeLink;
  /** A name written on its middle, as a label that goes with it. */
  name?: string;
  /** The map it leads to: a building to its inside, a town to its map. */
  to?: MapRef;
  cx: number;
  cy: number;
  r: number;
};
/** A regular polygon of `n` sides round a centre, flat on top. */
export type PolygonShape = {
  type: "polygon";
  kind: ShapeKind;
  level?: string;
  /** The thing it stands for (a thing's shape). */
  link?: ShapeLink;
  /** A name written on its middle, as a label that goes with it. */
  name?: string;
  /** The map it leads to: a building to its inside, a town to its map. */
  to?: MapRef;
  /** Degrees turned clockwise round its middle (`shapeCenter`). */
  rotate?: number;
  cx: number;
  cy: number;
  r: number;
  n: number;
};
/** An ellipse. */
export type EllipseShape = {
  type: "ellipse";
  kind: ShapeKind;
  level?: string;
  /** The thing it stands for (a thing's shape). */
  link?: ShapeLink;
  /** A name written on its middle, as a label that goes with it. */
  name?: string;
  /** The map it leads to: a building to its inside, a town to its map. */
  to?: MapRef;
  /** Degrees turned clockwise round its middle (`shapeCenter`). */
  rotate?: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
};
/** An ellipse with an ellipse cut out of its middle. */
export type RingShape = {
  type: "ring";
  kind: ShapeKind;
  level?: string;
  /** The thing it stands for (a thing's shape). */
  link?: ShapeLink;
  /** A name written on its middle, as a label that goes with it. */
  name?: string;
  /** The map it leads to: a building to its inside, a town to its map. */
  to?: MapRef;
  /** Degrees turned clockwise round its middle (`shapeCenter`). */
  rotate?: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  hx: number;
  hy: number;
};
/** The top half of a ring `w` wide, its two ends carried on down `legs` far. */
export type ArchShape = {
  type: "arch";
  kind: ShapeKind;
  level?: string;
  /** The thing it stands for (a thing's shape). */
  link?: ShapeLink;
  /** A name written on its middle, as a label that goes with it. */
  name?: string;
  /** The map it leads to: a building to its inside, a town to its map. */
  to?: MapRef;
  /** Degrees turned clockwise round its middle (`shapeCenter`). */
  rotate?: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  w: number;
  legs: number;
};
/** A straight band from one point to another, `w` wide. */
export type BandShape = {
  type: "band";
  kind: ShapeKind;
  level?: string;
  /** The thing it stands for (a thing's shape). */
  link?: ShapeLink;
  /** A name written on its middle, as a label that goes with it. */
  name?: string;
  /** The map it leads to: a building to its inside, a town to its map. */
  to?: MapRef;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  w: number;
};
/** A polygon of any points. */
export type PolyShape = {
  type: "poly";
  kind: ShapeKind;
  level?: string;
  /** The thing it stands for (a thing's shape). */
  link?: ShapeLink;
  /** A name written on its middle, as a label that goes with it. */
  name?: string;
  /** The map it leads to: a building to its inside, a town to its map. */
  to?: MapRef;
  points: Point[];
};

export type MapShape =
  | RectShape
  | CircleShape
  | PolygonShape
  | EllipseShape
  | RingShape
  | ArchShape
  | BandShape
  | PolyShape;
export type ShapeType = MapShape["type"];
export const SHAPE_TYPES = [
  "rect",
  "circle",
  "ellipse",
  "polygon",
  "ring",
  "arch",
  "band",
  "poly",
] as const satisfies readonly ShapeType[];

export type LabelAnchor = "start" | "middle" | "end";
export type MapLabel = {
  text: string;
  x: number;
  y: number;
  anchor?: LabelAnchor;
  level?: string;
};

/** A pin: the spot of a thing, by its kind and its id. */
export type MapPin<K extends string = string> = {
  kind: K;
  id: string | number;
  at: Point;
  level?: string;
};

/**
 * A level of a map: a floor of a building, drawn in its real place over the others. A map with levels
 * names one on each of its shapes, labels and pins; a shape without one is on every level.
 */
export type MapLevel = { id: string; name: string };

/** A map: its view box's size, its levels, its shapes in drawing order, its labels and its pins. */
export type MapDrawing<K extends string = string> = {
  width: number;
  height: number;
  levels?: MapLevel[];
  /** The ground level's id: the map's first level; levels above it count up, those below down. */
  ground?: string;
  shapes: MapShape[];
  labels: MapLabel[];
  pins: MapPin<K>[];
  /** The doors to other maps. */
  doors?: MapDoor[];
};

/** Defaults the helpers fill in, left out when a map is written as a file. */
export const DEFAULT_RECT_RADIUS = 6;
export const DEFAULT_POLYGON_SIDES = 8;

// ─── the helpers ──────────────────────────────────────────────────────────────────────────────────

export function rect(
  kind: ShapeKind,
  x: number,
  y: number,
  w: number,
  h: number,
  r = DEFAULT_RECT_RADIUS,
): RectShape {
  return { type: "rect", kind, x, y, w, h, r };
}

export function polygon(
  kind: ShapeKind,
  cx: number,
  cy: number,
  r: number,
  n = DEFAULT_POLYGON_SIDES,
): PolygonShape {
  return { type: "polygon", kind, cx, cy, r, n };
}

export function circle(kind: ShapeKind, cx: number, cy: number, r: number): CircleShape {
  return { type: "circle", kind, cx, cy, r };
}

export function ellipse(
  kind: ShapeKind,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): EllipseShape {
  return { type: "ellipse", kind, cx, cy, rx, ry };
}

/** A ring, for a floor round a hall or a void. */
export function ring(
  kind: ShapeKind,
  cx: number,
  cy: number,
  [rx, ry]: [number, number],
  [hx, hy]: [number, number],
): RingShape {
  return { type: "ring", kind, cx, cy, rx, ry, hx, hy };
}

/** An arch: a floor that runs round a void and ends at both sides. */
export function arch(
  kind: ShapeKind,
  cx: number,
  cy: number,
  [rx, ry]: [number, number],
  w: number,
  legs: number,
): ArchShape {
  return { type: "arch", kind, cx, cy, rx, ry, w, legs };
}

/** A band: a bridge or a corridor. */
export function band(
  kind: ShapeKind,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  w: number,
): BandShape {
  return { type: "band", kind, x1, y1, x2, y2, w };
}

/** A polygon through the points given, for an outline no other shape draws (a shore, a square). */
export function poly(kind: ShapeKind, points: Point[]): PolyShape {
  return { type: "poly", kind, points };
}

/** The shapes that keep a turn of their own, `rotate`; the others are turned by their points. */
export type TurnableShape = RectShape | PolygonShape | EllipseShape | RingShape | ArchShape;
export const isTurnable = (s: MapShape): s is TurnableShape =>
  s.type === "rect" ||
  s.type === "polygon" ||
  s.type === "ellipse" ||
  s.type === "ring" ||
  s.type === "arch";

/** A shape turned `degrees` clockwise round its middle (a map file writes `turn(30, rect(…))`). */
export function turn<S extends TurnableShape>(degrees: number, shape: S): S {
  return { ...shape, rotate: degrees };
}

/** A shape with a name written on it (a map file writes `named("Max's house", rect(…))`). */
export function named<S extends MapShape>(name: string, shape: S): S {
  return { ...shape, name };
}

/** The names on a map's shapes, as labels on their middles. */
export function shapeNameLabels(shapes: MapShape[]): MapLabel[] {
  return shapes.flatMap((s) => {
    if (!s.name) return [];
    const [x, y] = shapeCenter(s);
    return [
      {
        text: s.name,
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        ...(s.level ? { level: s.level } : {}),
      },
    ];
  });
}

/** A shape that stands for a thing (a map file writes `linked({ kind: "person", id: "donny" }, rect(…))`). */
export function linked<S extends MapShape>(link: ShapeLink, shape: S): S {
  return { ...shape, link };
}

/** A shape that leads to a map (a building to its inside, a town to its map). */
export function leadsTo<S extends MapShape>(to: MapRef, shape: S): S {
  return { ...shape, to };
}

/** The maps of its own set a map's doors and shapes lead to (not the app's, `atlas`). */
export const mapsLedTo = (m: Pick<MapDrawing, "shapes" | "doors">): string[] => [
  ...new Set(
    [...m.shapes, ...(m.doors ?? [])].flatMap((x) => (x.to && !x.to.atlas ? [x.to.map] : [])),
  ),
];

/** The map with its doors and shapes leading to maps of its own set that got new ids (old → new). */
export function withMapIds<M extends MapDrawing>(m: M, ids: Map<string, string>): M {
  const moved = <X extends { to?: MapRef }>(x: X): X =>
    x.to && !x.to.atlas && ids.has(x.to.map)
      ? { ...x, to: { ...x.to, map: ids.get(x.to.map)! } }
      : x;
  return {
    ...m,
    shapes: m.shapes.map(moved),
    ...(m.doors ? { doors: m.doors.map(moved) } : {}),
  };
}

/** Shapes on a level (a map file lists each level's shapes in a group of their own). */
export function onLevel<S extends MapShape>(level: string, shapes: S[]): S[] {
  return shapes.map((s) => ({ ...s, level }));
}

// ─── outlines ─────────────────────────────────────────────────────────────────────────────────────

const f = (n: number) => Math.round(n * 10) / 10;

const ellipsePath = (cx: number, cy: number, a: number, b: number) =>
  `M${f(cx - a)} ${f(cy)}a${f(a)} ${f(b)} 0 1 0 ${f(2 * a)} 0a${f(a)} ${f(b)} 0 1 0 ${f(-2 * a)} 0z`;

/** A band's four corners. */
export function bandCorners(s: BandShape): Point[] {
  const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1) || 1;
  const nx = (-(s.y2 - s.y1) / len) * (s.w / 2);
  const ny = ((s.x2 - s.x1) / len) * (s.w / 2);
  return [
    [s.x1 + nx, s.y1 + ny],
    [s.x2 + nx, s.y2 + ny],
    [s.x2 - nx, s.y2 - ny],
    [s.x1 - nx, s.y1 - ny],
  ];
}

/** A regular polygon's corners. */
export function polygonCorners(s: PolygonShape): Point[] {
  return Array.from({ length: Math.max(3, s.n) }, (_, i) => {
    const a = ((i + 0.5) / Math.max(3, s.n)) * 2 * Math.PI;
    return [s.cx + s.r * Math.cos(a), s.cy + s.r * Math.sin(a)];
  });
}

const through = (pts: Point[]) =>
  pts.length ? `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join("L")}z` : "";

/** The point a shape turns round: a rectangle's middle, the centre of the others, a band's or a
 * polygon's middle (by its box). */
export function shapeCenter(s: MapShape): Point {
  switch (s.type) {
    case "rect":
      return [s.x + s.w / 2, s.y + s.h / 2];
    case "band":
      return [(s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2];
    case "poly": {
      const xs = s.points.map((p) => p[0]);
      const ys = s.points.map((p) => p[1]);
      return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    }
    default:
      return [s.cx, s.cy];
  }
}

/** The degrees a shape is turned (0 for one that is turned by its points, or not at all). */
export const shapeTurn = (s: MapShape): number => (isTurnable(s) ? (s.rotate ?? 0) : 0);

/** A point turned `degrees` clockwise round `c` (y down, as on the map). */
export function turnPoint([x, y]: Point, [cx, cy]: Point, degrees: number): Point {
  if (!degrees) return [x, y];
  const a = (degrees * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
}

/** An SVG transform that turns a shape as `rotate` says, if it is turned. */
export function shapeTransform(s: MapShape): string | undefined {
  const a = shapeTurn(s);
  if (!a) return undefined;
  const [cx, cy] = shapeCenter(s);
  return `rotate(${f(a)} ${f(cx)} ${f(cy)})`;
}

/**
 * A shape's outline as an SVG path, before it is turned (drawn with the even-odd rule: a ring's middle
 * is open); `shapeTransform` turns it.
 */
export function shapePath(s: MapShape): string {
  switch (s.type) {
    case "rect": {
      const w = Math.abs(s.w);
      const h = Math.abs(s.h);
      const x = Math.min(s.x, s.x + s.w);
      const y = Math.min(s.y, s.y + s.h);
      const r = Math.max(0, Math.min(s.r, w / 2, h / 2));
      return (
        `M${f(x + r)} ${f(y)}h${f(w - 2 * r)}a${f(r)} ${f(r)} 0 0 1 ${f(r)} ${f(r)}v${f(h - 2 * r)}` +
        `a${f(r)} ${f(r)} 0 0 1 ${f(-r)} ${f(r)}h${f(-(w - 2 * r))}a${f(r)} ${f(r)} 0 0 1 ${f(-r)} ${f(-r)}` +
        `v${f(-(h - 2 * r))}a${f(r)} ${f(r)} 0 0 1 ${f(r)} ${f(-r)}z`
      );
    }
    case "circle":
      return ellipsePath(s.cx, s.cy, Math.abs(s.r), Math.abs(s.r));
    case "ellipse":
      return ellipsePath(s.cx, s.cy, Math.abs(s.rx), Math.abs(s.ry));
    case "ring":
      return (
        ellipsePath(s.cx, s.cy, Math.abs(s.rx), Math.abs(s.ry)) +
        ellipsePath(s.cx, s.cy, Math.abs(s.hx), Math.abs(s.hy))
      );
    case "polygon":
      return through(polygonCorners(s));
    case "arch": {
      const { cx, cy, rx, ry, legs } = s;
      const [ix, iy] = [Math.max(0, rx - s.w), Math.max(0, ry - s.w)];
      return (
        `M${f(cx - rx)} ${f(cy + legs)}V${f(cy)}A${f(rx)} ${f(ry)} 0 0 1 ${f(cx + rx)} ${f(cy)}V${f(cy + legs)}` +
        `H${f(cx + ix)}V${f(cy)}A${f(ix)} ${f(iy)} 0 0 0 ${f(cx - ix)} ${f(cy)}V${f(cy + legs)}z`
      );
    }
    case "band":
      return through(bandCorners(s));
    case "poly":
      return through(s.points);
  }
}
