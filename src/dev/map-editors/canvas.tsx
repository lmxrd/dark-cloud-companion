// What the comparison editors' canvases (Fabric, Konva) are given and report, the page's colours read
// for them, and the pins drawn over either one. Served by the dev server only, to compare libraries.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "cn";
import { snapPoint } from "@/lib/maps/edit";
import { levelLook, type LevelLook } from "@/lib/maps/levels";
import type { MapDrawing, MapPin, MapShape, Point, ShapeKind, ShapeType } from "@/lib/maps/shapes";
import { SHAPE_KINDS } from "@/lib/maps/shapes";
import { SHAPE_FILL, mapUnit } from "@/components/maps/MapLayers";

export type Tool = "select" | "hand" | `draw-${ShapeType}` | "pin" | "stamp" | "label";
export type ListName = "shapes" | "stamps" | "pins" | "labels";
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
  /** The grid's step, or 0 when off. */
  grid: number;
  /** The level new things go on. */
  level: string | undefined;
  selected: Sel;
  colors: MapColors;
  reference: Reference | null;
  /** Bumped to fit the map in the window. */
  fit: number;
  /** A point to bring to the middle of the window, bumped by `n`. */
  focus: { at: Point; n: number } | null;
  onSelect: (sel: Sel) => void;
  /** A change of the map; changes with one `key` in a row are one step of the undo history. */
  onChange: (next: MapDrawing, key?: string) => void;
  /** A click with the pin, stamp or label tool. */
  onPlace: (at: Point) => void;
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

// ─── the page's colours, read for a canvas ─────────────────────────────────────────────────────────

export type Paint = { fill: string; stroke: string };
export type MapColors = {
  kinds: Record<ShapeKind, Paint>;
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
  const label = paint("fill-muted-foreground stroke-card");
  const frame = paint("stroke-muted-foreground").stroke;
  const grid = paint("stroke-border").stroke;
  const pick = paint("stroke-primary").stroke;
  svg.remove();
  return { kinds, label, frame, grid, pick };
}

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

// ─── the pins, drawn over the canvas by the page's own marks ───────────────────────────────────────

export function PinLayer({
  map,
  viewport,
  view,
  front,
  tool,
  grid,
  selected,
  renderPin,
  nameOf,
  onSelect,
  onChange,
}: {
  map: MapDrawing;
  viewport: Viewport;
  view: string;
  front: string;
  tool: Tool;
  grid: number;
  selected: Sel;
  renderPin: (pin: MapPin) => ReactNode;
  nameOf: (pin: MapPin) => string | undefined;
  onSelect: (sel: Sel) => void;
  onChange: (next: MapDrawing, key?: string) => void;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const drag = useRef<{ i: number; from: Point; at: Point } | null>(null);
  const unit = mapUnit(map.width);
  const live = tool === "select";
  const scene = (e: React.PointerEvent): Point => {
    const r = ref.current!.getBoundingClientRect();
    return [
      (e.clientX - r.left - viewport.x) / viewport.k,
      (e.clientY - r.top - viewport.y) / viewport.k,
    ];
  };
  return (
    <svg ref={ref} className="pointer-events-none absolute inset-0 size-full overflow-hidden">
      <g transform={`matrix(${viewport.k} 0 0 ${viewport.k} ${viewport.x} ${viewport.y})`}>
        {map.pins.map((p, i) => {
          const look = lookOf(map, p.level, view, front);
          if (look === "hidden") return null;
          const on = selected?.list === "pins" && selected.i === i;
          return (
            <g
              key={i}
              transform={`translate(${p.at[0]} ${p.at[1]}) scale(${unit})`}
              className={cn(
                live && look === "solid" ? "pointer-events-auto cursor-move" : "",
                look === "faded" && "opacity-40",
              )}
              onPointerDown={(e) => {
                if (!live || look !== "solid") return;
                e.stopPropagation();
                (e.currentTarget as Element).setPointerCapture(e.pointerId);
                onSelect({ list: "pins", i });
                drag.current = { i, from: scene(e), at: p.at };
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d || d.i !== i) return;
                const s = scene(e);
                const at = snapped([d.at[0] + s[0] - d.from[0], d.at[1] + s[1] - d.from[1]], grid);
                if (at[0] === p.at[0] && at[1] === p.at[1]) return;
                onChange(
                  { ...map, pins: map.pins.map((x, j) => (j === i ? { ...x, at } : x)) },
                  `pin${i}`,
                );
              }}
              onPointerUp={() => (drag.current = null)}
            >
              <title>{nameOf(p) ?? String(p.id)}</title>
              {on && <circle r={20} className="fill-none stroke-primary" strokeWidth={3} />}
              {renderPin(p)}
            </g>
          );
        })}
      </g>
    </svg>
  );
}
