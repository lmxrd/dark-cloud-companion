/**
 * Maps drawn for the app: plain shapes (floors, walkways, buildings) and labels in a view box, themed
 * by the page's colours, and pins on the spots of things. Nothing here names a game: a game's maps
 * give their pins kinds of their own.
 *
 * A shape is kept as what it is and its measures (a rectangle's corner, size and rounding), so that
 * the map editor can change it; its outline is worked out when it is drawn (`shapePath`). There are
 * four: a rectangle, a circle and an ellipse (either with a hole in its middle, a ring), and a path of
 * any points, straight or curved between them, a line of a width or a closed area. A rectangle and an
 * ellipse can be turned round their middles (`rotate`); a path is turned by its points, and a circle
 * looks the same either way. The helpers (`rect`, `circle`, …) make them, so that a map file reads as
 * a list of shapes; maps saved with the shapes there were before are read as these (`old-shapes.ts`).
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
/** A circle; with `h`, a ring: a circle of that radius cut out of its middle. */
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
  /** The radius of the hole in its middle, if it has one. */
  h?: number;
};
/** An ellipse; with `hx` and `hy`, a ring: an ellipse of those radii cut out of its middle. */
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
  /** The radii of the hole in its middle, if it has one. */
  hx?: number;
  hy?: number;
};
/**
 * A point of a path: `[x, y]` a corner; `[x, y, ox, oy]` a smooth point, the curve leaving it toward
 * (ox, oy) from it and arriving from the opposite side; `[x, y, ix, iy, ox, oy]` a point whose two
 * handles go their own ways, the curve arriving from (ix, iy) and leaving toward (ox, oy). A handle of
 * (0, 0) is none.
 */
export type PathPoint =
  | [number, number]
  | [number, number, number, number]
  | [number, number, number, number, number, number];
/**
 * A path through points, straight or curved between them (as a pen draws in a drawing program): with a
 * width `w`, a line that wide (a river, a road, a wall); without one, closed, an area (a shore, a
 * square, a lake).
 */
export type PathShape = {
  type: "path";
  kind: ShapeKind;
  level?: string;
  /** The thing it stands for (a thing's shape). */
  link?: ShapeLink;
  /** A name written on its middle, as a label that goes with it. */
  name?: string;
  /** The map it leads to: a building to its inside, a town to its map. */
  to?: MapRef;
  points: PathPoint[];
  /** A line's width; a path without one is closed. */
  w?: number;
};

export type MapShape = RectShape | CircleShape | EllipseShape | PathShape;
export type ShapeType = MapShape["type"];
export const SHAPE_TYPES = [
  "rect",
  "circle",
  "ellipse",
  "path",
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
/** A line's width when it is drawn. */
export const DEFAULT_PATH_WIDTH = 20;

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

export function circle(
  kind: ShapeKind,
  cx: number,
  cy: number,
  r: number,
  h?: number,
): CircleShape {
  return { type: "circle", kind, cx, cy, r, ...(h ? { h } : {}) };
}

/** An ellipse; with `hole`, the radii of a hole in its middle (a floor round a hall or a void). */
export function ellipse(
  kind: ShapeKind,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  hole?: [number, number],
): EllipseShape {
  return { type: "ellipse", kind, cx, cy, rx, ry, ...(hole ? { hx: hole[0], hy: hole[1] } : {}) };
}

/** A path through the points: a line `w` wide (a bridge, a corridor, a river), or closed without one. */
export function path(kind: ShapeKind, points: PathPoint[], w?: number): PathShape {
  return { type: "path", kind, points, ...(w !== undefined ? { w } : {}) };
}

/**
 * A closed path round a regular polygon of `n` corners (flat on top when it has four, six or eight),
 * turned `degrees` clockwise: for maps whose shapes are worked out in code (a map file writes the
 * path's points).
 */
export function regular(
  kind: ShapeKind,
  cx: number,
  cy: number,
  r: number,
  n: number,
  degrees = 0,
): PathShape {
  const k = Math.max(3, n);
  const rr = (v: number) => Math.round(v * 10) / 10;
  return path(
    kind,
    Array.from({ length: k }, (_, i) => {
      const [x, y] = turnPoint(
        [
          cx + r * Math.cos(((i + 0.5) / k) * 2 * Math.PI),
          cy + r * Math.sin(((i + 0.5) / k) * 2 * Math.PI),
        ],
        [cx, cy],
        degrees,
      );
      return [rr(x), rr(y)];
    }),
  );
}

/** The shapes that keep a turn of their own, `rotate`; the others are turned by their points. */
export type TurnableShape = RectShape | EllipseShape;
export const isTurnable = (s: MapShape): s is TurnableShape =>
  s.type === "rect" || s.type === "ellipse";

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

// ─── paths ────────────────────────────────────────────────────────────────────────────────────────

/** A path's point as where it is and its handles (offsets from it; none is null). */
export type PathNode = { at: Point; in: Point | null; out: Point | null };

const none = (h: Point | null | undefined): h is null | undefined => !h || (!h[0] && !h[1]);

export function pathNode(p: PathPoint): PathNode {
  const at: Point = [p[0], p[1]];
  if (p.length === 4) return { at, in: [-p[2], -p[3]], out: [p[2], p[3]] };
  if (p.length === 6)
    return {
      at,
      in: none([p[2], p[3]]) ? null : [p[2], p[3]],
      out: none([p[4], p[5]]) ? null : [p[4], p[5]],
    };
  return { at, in: null, out: null };
}

/** A path's point written as short as it goes: a corner, a smooth point, or one of two handles. */
export function pathPoint({ at, in: i, out: o }: PathNode): PathPoint {
  const [x, y] = at;
  if (none(i) && none(o)) return [x, y];
  if (i && o && i[0] === -o[0] && i[1] === -o[1]) return [x, y, o[0], o[1]];
  const [ix, iy] = i ?? [0, 0];
  const [ox, oy] = o ?? [0, 0];
  return [x, y, ix, iy, ox, oy];
}

/** The segments of a path, each from a point to the next (and back to the first if it is closed). */
function segments(points: PathPoint[], closed: boolean) {
  const nodes = points.map(pathNode);
  const n = closed ? nodes.length : nodes.length - 1;
  return Array.from({ length: Math.max(0, n) }, (_, i) => {
    const a = nodes[i]!;
    const b = nodes[(i + 1) % nodes.length]!;
    const curved = !!(a.out || b.in);
    const c1: Point = a.out ? [a.at[0] + a.out[0], a.at[1] + a.out[1]] : a.at;
    const c2: Point = b.in ? [b.at[0] + b.in[0], b.at[1] + b.in[1]] : b.at;
    return { a: a.at, b: b.at, c1, c2, curved };
  });
}

const cubic = (a: number, c1: number, c2: number, b: number, t: number) => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * c1 + 3 * u * t * t * c2 + t * t * t * b;
};

/** A path as points close together along it: a curve in short straight pieces. */
export function flattenPath(points: PathPoint[], closed: boolean): Point[] {
  const segs = segments(points, closed);
  if (!segs.length) return points.slice(0, 1).map((p) => [p[0], p[1]]);
  const out: Point[] = [segs[0]!.a];
  for (const s of segs) {
    if (!s.curved) {
      out.push(s.b);
      continue;
    }
    const len =
      Math.hypot(s.c1[0] - s.a[0], s.c1[1] - s.a[1]) +
      Math.hypot(s.c2[0] - s.c1[0], s.c2[1] - s.c1[1]) +
      Math.hypot(s.b[0] - s.c2[0], s.b[1] - s.c2[1]);
    const steps = Math.min(64, Math.max(6, Math.ceil(len / 4)));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      out.push([
        cubic(s.a[0], s.c1[0], s.c2[0], s.b[0], t),
        cubic(s.a[1], s.c1[1], s.c2[1], s.b[1], t),
      ]);
    }
  }
  if (closed) out.pop();
  return out;
}

/**
 * The outline of a line `w` wide along points: square at its ends, its corners mitred (cut off where
 * they would reach far out).
 */
export function lineOutline(pts: Point[], w: number): Point[] {
  const p = pts.filter((q, i) => !i || q[0] !== pts[i - 1]![0] || q[1] !== pts[i - 1]![1]);
  if (p.length < 2) return [];
  const half = w / 2;
  const normal = (a: Point, b: Point): Point => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
  };
  const left: Point[] = [];
  const right: Point[] = [];
  p.forEach((q, i) => {
    const n0 = i > 0 ? normal(p[i - 1]!, q) : null;
    const n1 = i < p.length - 1 ? normal(q, p[i + 1]!) : null;
    if (!n0 || !n1) {
      const n = (n0 ?? n1)!;
      left.push([q[0] + n[0] * half, q[1] + n[1] * half]);
      right.push([q[0] - n[0] * half, q[1] - n[1] * half]);
      return;
    }
    const mx = n0[0] + n1[0];
    const my = n0[1] + n1[1];
    const ml = Math.hypot(mx, my);
    const cos = ml / 2;
    if (ml < 1e-6 || 1 / cos > 4) {
      // Too sharp a corner to mitre: cut off.
      left.push(
        [q[0] + n0[0] * half, q[1] + n0[1] * half],
        [q[0] + n1[0] * half, q[1] + n1[1] * half],
      );
      right.push(
        [q[0] - n0[0] * half, q[1] - n0[1] * half],
        [q[0] - n1[0] * half, q[1] - n1[1] * half],
      );
      return;
    }
    const k = half / cos;
    const [ux, uy] = [mx / ml, my / ml];
    left.push([q[0] + ux * k, q[1] + uy * k]);
    right.push([q[0] - ux * k, q[1] - uy * k]);
  });
  return [...left, ...right.reverse()];
}

/** The points a path's shape is drawn round: a closed path's own, a line's outline. */
export function pathOutline(s: PathShape): Point[] {
  const pts = flattenPath(s.points, s.w === undefined);
  return s.w === undefined ? pts : lineOutline(pts, s.w);
}

// ─── outlines ─────────────────────────────────────────────────────────────────────────────────────

const f = (n: number) => Math.round(n * 10) / 10;

const ellipsePath = (cx: number, cy: number, a: number, b: number) =>
  `M${f(cx - a)} ${f(cy)}a${f(a)} ${f(b)} 0 1 0 ${f(2 * a)} 0a${f(a)} ${f(b)} 0 1 0 ${f(-2 * a)} 0z`;

const through = (pts: Point[]) =>
  pts.length ? `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join("L")}z` : "";

/** The point a shape turns round: a rectangle's middle, a circle's or an ellipse's centre, a path's
 * middle (by the box round its points). */
export function shapeCenter(s: MapShape): Point {
  switch (s.type) {
    case "rect":
      return [s.x + s.w / 2, s.y + s.h / 2];
    case "path": {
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

/** A closed path's outline as SVG, its curves as curves. */
function closedPath(points: PathPoint[]): string {
  const segs = segments(points, true);
  if (!segs.length) return "";
  const xy = ([x, y]: Point) => `${f(x)} ${f(y)}`;
  return (
    `M${xy(segs[0]!.a)}` +
    segs.map((s) => (s.curved ? `C${xy(s.c1)} ${xy(s.c2)} ${xy(s.b)}` : `L${xy(s.b)}`)).join("") +
    "z"
  );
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
      return (
        ellipsePath(s.cx, s.cy, Math.abs(s.r), Math.abs(s.r)) +
        (s.h ? ellipsePath(s.cx, s.cy, Math.abs(s.h), Math.abs(s.h)) : "")
      );
    case "ellipse":
      return (
        ellipsePath(s.cx, s.cy, Math.abs(s.rx), Math.abs(s.ry)) +
        (s.hx && s.hy ? ellipsePath(s.cx, s.cy, Math.abs(s.hx), Math.abs(s.hy)) : "")
      );
    case "path":
      return s.w === undefined ? closedPath(s.points) : through(pathOutline(s));
  }
}
