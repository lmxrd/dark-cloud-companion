/**
 * Town maps, drawn for the app: plain shapes (floors, walkways, buildings) and labels in a view box,
 * themed by the page's colours, and the spot of each pickup in the town (by its id in the database).
 * They are drawn after the layout of the town, not traced from any picture.
 */

/** What a shape is, which sets its colours: a floor to walk on, a walkway, a building, a landmark. */
export type ShapeKind = "floor" | "walkway" | "building" | "landmark";
export type MapShape = { kind: ShapeKind; d: string };
export type MapLabel = { text: string; x: number; y: number; anchor?: "start" | "middle" | "end" };

export type TownMap = {
  width: number;
  height: number;
  shapes: MapShape[];
  labels: MapLabel[];
  /** Each pickup's spot, by its id. */
  pins: Record<number, [number, number]>;
};

const f = (n: number) => Math.round(n * 10) / 10;

/** A rectangle with rounded corners. */
export function rect(kind: ShapeKind, x: number, y: number, w: number, h: number, r = 6): MapShape {
  return {
    kind,
    d: `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 -${r} ${r}h-${w - 2 * r}a${r} ${r} 0 0 1 -${r} -${r}v-${h - 2 * r}a${r} ${r} 0 0 1 ${r} -${r}z`,
  };
}

/** A regular polygon of `n` sides around a centre, flat on top. */
export function polygon(kind: ShapeKind, cx: number, cy: number, r: number, n = 8): MapShape {
  const pts = Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.5) / n) * 2 * Math.PI;
    return `${f(cx + r * Math.cos(a))} ${f(cy + r * Math.sin(a))}`;
  });
  return { kind, d: `M${pts.join("L")}z` };
}

/** A circle. */
export function circle(kind: ShapeKind, cx: number, cy: number, r: number): MapShape {
  return { kind, d: `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 -${2 * r} 0z` };
}

/** A ring: a circle with a hole, for a round floor around something. */
export function ring(kind: ShapeKind, cx: number, cy: number, r: number, hole: number): MapShape {
  const c = (rr: number, sweep: 0 | 1) =>
    `M${cx - rr} ${cy}a${rr} ${rr} 0 1 ${sweep} ${2 * rr} 0a${rr} ${rr} 0 1 ${sweep} -${2 * rr} 0z`;
  return { kind, d: `${c(r, 0)}${c(hole, 1)}` };
}

/** A straight band from one point to another, `w` wide: a bridge or a corridor. */
export function band(
  kind: ShapeKind,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  w: number,
): MapShape {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const nx = (-(y2 - y1) / len) * (w / 2);
  const ny = ((x2 - x1) / len) * (w / 2);
  return {
    kind,
    d: `M${f(x1 + nx)} ${f(y1 + ny)}L${f(x2 + nx)} ${f(y2 + ny)}L${f(x2 - nx)} ${f(y2 - ny)}L${f(x1 - nx)} ${f(y1 - ny)}z`,
  };
}
