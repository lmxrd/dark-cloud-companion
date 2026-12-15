/**
 * Town maps, drawn for the app: plain shapes (floors, walkways, buildings) and labels in a view box,
 * themed by the page's colours, and the spot of each pickup in the town (by its id in the database).
 * They are drawn after the layout of the town, not traced from any picture.
 */

/**
 * What a shape is, which sets its colours: a floor to walk on, a walkway, a building, a landmark,
 * water, or planting (trees, flower beds).
 */
export type ShapeKind = "floor" | "walkway" | "building" | "landmark" | "water" | "planting";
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

/** An ellipse. */
export function ellipse(kind: ShapeKind, cx: number, cy: number, rx: number, ry: number): MapShape {
  return {
    kind,
    d: `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 -${2 * rx} 0z`,
  };
}

/** A ring: an ellipse with an ellipse cut out of its middle, for a floor round a hall or a void. */
export function ring(
  kind: ShapeKind,
  cx: number,
  cy: number,
  [rx, ry]: [number, number],
  [hx, hy]: [number, number],
): MapShape {
  const e = (a: number, b: number) =>
    `M${cx - a} ${cy}a${a} ${b} 0 1 0 ${2 * a} 0a${a} ${b} 0 1 0 -${2 * a} 0z`;
  return { kind, d: e(rx, ry) + e(hx, hy) };
}

/**
 * An arch: the top half of a ring `w` wide, its two ends carried on down `legs` far. A floor that runs
 * round a void and ends at both sides.
 */
export function arch(
  kind: ShapeKind,
  cx: number,
  cy: number,
  [rx, ry]: [number, number],
  w: number,
  legs: number,
): MapShape {
  const [ix, iy] = [rx - w, ry - w];
  return {
    kind,
    d:
      `M${cx - rx} ${cy + legs}V${cy}A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}V${cy + legs}` +
      `H${cx + ix}V${cy}A${ix} ${iy} 0 0 0 ${cx - ix} ${cy}V${cy + legs}z`,
  };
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
