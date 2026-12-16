// The map editor's model: what its canvas is given and reports, what is picked and armed, small
// changes to the map, and the page's colours read for the canvas.
import { useEffect, useState } from "react";
import { shapeBounds, snapPoint } from "@/lib/maps/edit";
import { levelLook, type LevelLook } from "@/lib/maps/levels";
import {
  MAP_COLORS,
  pathNode,
  pathPoint,
  SHAPE_KINDS,
  type MapColor,
  type MapDrawing,
  type MapShape,
  type Point,
  type ShapeKind,
  type ShapeLink,
  type ShapeType,
} from "@/lib/maps/shapes";
import { SHAPE_COLOR, SHAPE_FILL } from "./MapLayers";

export type Tool = "select" | "hand" | `draw-${ShapeType}` | "pin" | "label" | "door";
export type ListName = "shapes" | "pins" | "labels" | "doors";
/** What is picked: an entry of one of the map's lists. */
export type Sel = { list: ListName; i: number } | null;
/** The picture to trace, on the canvas only: never saved or written out. */
export type Reference = {
  src: string;
  w: number;
  h: number;
  x: number;
  y: number;
  scale: number;
  opacity: number;
  locked: boolean;
};
/** A canvas's view: scale and offset, as in a 2D transform [k, 0, 0, k, x, y]. */
export type Viewport = { k: number; x: number; y: number };

export type CanvasProps = {
  map: MapDrawing;
  view: string;
  front: string;
  tool: Tool;
  kind: ShapeKind;
  /** The thing a shape drawn now stands for, as it was armed in the list of things. */
  drawFor?: ShapeLink;
  /** The grid's step, or 0 when off. */
  grid: number;
  /** The level new things go on. */
  level: string | undefined;
  selected: Sel;
  colors: MapColors;
  reference: Reference | null;
  /** Bumped to fit the map in the window. */
  fit: number;
  /** The room the cards over the canvas take at each edge, in px, left free when fitting or focusing. */
  inset: { top: number; right: number; bottom: number; left: number };
  /** A point to bring to the middle of the window, bumped by `n`. */
  focus: { at: Point; n: number } | null;
  onSelect: (sel: Sel) => void;
  /** A change of the map; changes with one `key` in a row are one step of the undo history. */
  onChange: (next: MapDrawing, key?: string) => void;
  /** A click with the pin or label tool. */
  onPlace: (at: Point) => void;
  /** The label whose text is being typed on the canvas, if any. */
  editing: number | null;
  /** Starts typing a label's text on the canvas, or stops (null). */
  onEdit: (i: number | null) => void;
  onTool: (tool: Tool) => void;
  onViewport: (v: Viewport) => void;
  onReference: (r: Reference) => void;
};

/** How a thing on a level looks with the floors shown now. */
export function lookOf(map: MapDrawing, level: string | undefined, view: string, front: string) {
  if ((map.levels?.length ?? 0) < 2) return "solid" as LevelLook;
  return levelLook(level, view, front);
}

export const snapped = (p: Point, grid: number) => snapPoint(p, grid);

/** A grid's lines over the map, as one path. */
export function gridPath(w: number, h: number, step: number) {
  if (step <= 0) return "";
  const d: string[] = [];
  for (let x = step; x < w; x += step) d.push(`M${x} 0V${h}`);
  for (let y = step; y < h; y += step) d.push(`M0 ${y}H${w}`);
  return d.join("");
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** A shape in its box's frame, scaled from the box's corner. */
export function scaleShape(s: MapShape, sx: number, sy: number): MapShape {
  const sa = (Math.abs(sx) + Math.abs(sy)) / 2;
  const X = (n: number) => r1(n * sx);
  const Y = (n: number) => r1(n * sy);
  switch (s.type) {
    case "rect":
      return { ...s, x: X(s.x), y: Y(s.y), w: X(s.w), h: Y(s.h) };
    case "ellipse":
      return {
        ...s,
        cx: X(s.cx),
        cy: Y(s.cy),
        rx: X(s.rx),
        ry: Y(s.ry),
        ...(s.hx !== undefined ? { hx: X(s.hx) } : {}),
        ...(s.hy !== undefined ? { hy: Y(s.hy) } : {}),
      };
    case "path": {
      const h = (q: Point | null): Point | null => (q ? [X(q[0]), Y(q[1])] : null);
      return {
        ...s,
        points: s.points.map((p) => {
          const n = pathNode(p);
          return pathPoint({ at: [X(n.at[0]), Y(n.at[1])], in: h(n.in), out: h(n.out) });
        }),
        ...(s.w !== undefined ? { w: r1(s.w * sa) } : {}),
      };
    }
  }
}

// ─── the page's colours, read for a canvas ─────────────────────────────────────────────────────────

export type Paint = { fill: string; stroke: string };
export type MapColors = {
  kinds: Record<ShapeKind, Paint>;
  /** The shapes' own colours. */
  tints: Record<MapColor, Paint>;
  label: Paint;
  frame: string;
  grid: string;
  pick: string;
};

/** The colours the page's classes give, read from elements drawn with them out of sight. */
function readColors(): MapColors {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("style", "position:absolute;width:0;height:0;overflow:hidden");
  const paint = (cls: string): Paint => {
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("class", cls);
    svg.appendChild(p);
    const s = getComputedStyle(p);
    return { fill: s.fill, stroke: s.stroke };
  };
  document.body.appendChild(svg);
  const kinds = Object.fromEntries(SHAPE_KINDS.map((k) => [k, paint(SHAPE_FILL[k])])) as Record<
    ShapeKind,
    Paint
  >;
  const tints = Object.fromEntries(MAP_COLORS.map((c) => [c, paint(SHAPE_COLOR[c])])) as Record<
    MapColor,
    Paint
  >;
  const label = paint("fill-muted-foreground stroke-card");
  const frame = paint("stroke-muted-foreground").stroke;
  const grid = paint("stroke-border").stroke;
  const pick = paint("stroke-primary").stroke;
  svg.remove();
  return { kinds, tints, label, frame, grid, pick };
}

/** The colours a shape is drawn in: its own, or its kind's. */
export const shapePaint = (colors: MapColors, s: MapShape) =>
  s.color ? colors.tints[s.color] : colors.kinds[s.kind];

/** The page's colours, read again when the theme changes. */
export function useMapColors() {
  const [colors, setColors] = useState<MapColors | null>(null);
  useEffect(() => {
    setColors(readColors());
    const o = new MutationObserver(() => setColors(readColors()));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => o.disconnect();
  }, []);
  return colors;
}

// ─── what is picked and armed, and small changes to the map ──────────────────────────────────────

export type Armed = {
  pin?: { kind: string; id: string | number };
  /** A thing the next shape drawn stands for (a thing's shape, linked to it). */
  shape?: ShapeLink;
};
export const entry = (map: MapDrawing, sel: Sel) =>
  sel ? ((map[sel.list] ?? []) as { level?: string }[])[sel.i] : undefined;
/** The map with one entry of a list replaced, or removed when `next` is null. */
export function setEntry<T>(
  map: MapDrawing,
  list: ListName,
  i: number,
  next: T | null,
): MapDrawing {
  const xs = (map[list] ?? []) as T[];
  return {
    ...map,
    [list]: next === null ? xs.filter((_, j) => j !== i) : xs.map((x, j) => (j === i ? next : x)),
  };
}
/** Where an entry is, to bring it into view. */
export function entryAt(map: MapDrawing, sel: Exclude<Sel, null>): Point {
  if (sel.list === "shapes") {
    const b = shapeBounds(map.shapes[sel.i]!);
    return [b.x + b.w / 2, b.y + b.h / 2];
  }
  if (sel.list === "labels") return [map.labels[sel.i]!.x, map.labels[sel.i]!.y];
  if (sel.list === "doors") return map.doors![sel.i]!.at;
  return map.pins[sel.i]!.at;
}

/** A new door's id on a map: the next free `d<n>`. */
export function nextDoorId(map: MapDrawing): string {
  const ids = new Set((map.doors ?? []).map((d) => d.id));
  let n = 1;
  while (ids.has(`d${n}`)) n++;
  return `d${n}`;
}

/**
 * A map a door or a shape can lead to: how it is led to (`ref`, without a door), its name, the group
 * it is listed under (the player's maps, the app's), and its doors to arrive at.
 */
export type MapTarget = {
  ref: { map: string; atlas?: boolean };
  name: string;
  group: string;
  doors: { id: string; name?: string }[];
};
/** A target's key in a list: its map's id, the app's marked. */
export const targetKey = (r: { map: string; atlas?: boolean }) =>
  `${r.atlas ? "atlas:" : ""}${r.map}`;
