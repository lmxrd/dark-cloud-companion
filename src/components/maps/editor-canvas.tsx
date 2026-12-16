// The map editor's canvas, on Konva (react-konva): the map as React components, a group per floor;
// shapes as paths resized by Konva's Transformer, with our handles as circles dragged on them; labels
// moved on the canvas and their text typed there (double-click). The pins are drawn over the canvas by the page's own marks.
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Circle,
  Group,
  Image as KImage,
  Layer,
  Line,
  Path,
  Rect,
  Stage,
  Text,
  Transformer,
} from "react-konva";
import type Konva from "konva";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import type { MapDrawing, MapLabel, MapPin, MapShape, PathPoint, Point } from "@/lib/maps/shapes";
import {
  DEFAULT_PATH_WIDTH,
  pathNode,
  shapeCenter,
  shapeNameLabels,
  shapePath,
  shapeTurn,
} from "@/lib/maps/shapes";
import {
  dragTurnedHandle,
  isCurveHandle,
  moveShape,
  penDrag,
  shapeBounds,
  shapeFromDrag,
  togglePointCurve,
  turnedHandles,
  turnShape,
  type DragShapeType,
} from "@/lib/maps/edit";
import { DoorMark, mapUnit } from "./MapLayers";
import {
  gridPath,
  lookOf,
  scaleShape,
  shapePaint,
  snapped,
  type CanvasProps,
  type ListName,
  type Sel,
  type Tool,
  type Viewport,
} from "./editor-model";

const r1 = (n: number) => Math.round(n * 10) / 10;
type View = { k: number; x: number; y: number };

export function MapCanvas(props: CanvasProps) {
  const t = useTranslations();
  const { map, view, front, tool, selected, colors, reference, grid } = props;
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Konva.Stage>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [vp, setVp] = useState<View>({ k: 1, x: 0, y: 0 });
  const [drawing, setDrawing] = useState<{ from: Point; to: Point; even: boolean } | null>(null);
  /** A path being drawn with the pen: its points so far, whether the last is being dragged, the pointer. */
  const [pen, setPen] = useState<{ points: PathPoint[]; down: boolean; at: Point } | null>(null);
  const [space, setSpace] = useState(false);
  const [refImage, setRefImage] = useState<HTMLImageElement | null>(null);
  const shapeTr = useRef<Konva.Transformer>(null);
  const refTr = useRef<Konva.Transformer>(null);
  const nodes = useRef(new Map<string, Konva.Node>());
  const refNode = useRef<Konva.Image>(null);
  const unit = mapUnit(map.width);
  const isSel = (list: ListName, i: number) => selected?.list === list && selected.i === i;
  const panning = tool === "hand" || space;

  /** The view as last set, for events that come faster than renders (a trackpad's wheel). */
  const vpNow = useRef(vp);
  /** Whether the view is as last fitted, so that it fits again when the cards over it change size. */
  const fitted = useRef(false);
  const setView = (v: View, fit = false) => {
    fitted.current = fit;
    vpNow.current = v;
    setVp(v);
    props.onViewport(v);
  };
  /** Zoomed to `k`, keeping the map's point under `p` (a point on the canvas) where it is. */
  const zoomAt = (p: { x: number; y: number }, k: number) => {
    const v = vpNow.current;
    k = Math.min(40, Math.max(0.05, k));
    setView({ k, x: p.x - ((p.x - v.x) / v.k) * k, y: p.y - ((p.y - v.y) / v.k) * k });
  };
  // Safari tells of a pinch by gesture events, not wheels.
  const zoomRef = useRef(zoomAt);
  zoomRef.current = zoomAt;
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    type Gesture = UIEvent & { scale: number; clientX: number; clientY: number };
    let start = 1;
    const begin = (e: Event) => {
      e.preventDefault();
      start = vpNow.current.k;
    };
    const change = (e: Event) => {
      const g = e as Gesture;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomRef.current({ x: g.clientX - r.left, y: g.clientY - r.top }, start * g.scale);
    };
    el.addEventListener("gesturestart", begin);
    el.addEventListener("gesturechange", change);
    return () => {
      el.removeEventListener("gesturestart", begin);
      el.removeEventListener("gesturechange", change);
    };
  }, []);
  /** The map fitted to the canvas, as big as it is now. */
  const fitMap = () => {
    const { top, right, bottom, left } = props.inset;
    const w = host.current!.clientWidth - left - right;
    const h = host.current!.clientHeight - top - bottom;
    const k = Math.min((w - 40) / map.width, (h - 40) / map.height);
    setView({ k, x: left + (w - map.width * k) / 2, y: top + (h - map.height * k) / 2 }, true);
  };
  const { top, right, bottom, left } = props.inset;
  useEffect(() => {
    if (fitted.current) fitMap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top, right, bottom, left, size.w, size.h]);

  useEffect(() => {
    const el = host.current!;
    const resize = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    resize();
    const o = new ResizeObserver(resize);
    o.observe(el);
    fitMap();
    const keys = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      if (e.code === "Space") setSpace(e.type === "keydown");
    };
    window.addEventListener("keydown", keys);
    window.addEventListener("keyup", keys);
    return () => {
      o.disconnect();
      window.removeEventListener("keydown", keys);
      window.removeEventListener("keyup", keys);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (props.fit) fitMap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.fit]);
  useEffect(() => {
    const f = props.focus;
    const { top, right, bottom, left } = props.inset;
    const cx = left + (size.w - left - right) / 2;
    const cy = top + (size.h - top - bottom) / 2;
    if (f) setView({ k: vp.k, x: cx - f.at[0] * vp.k, y: cy - f.at[1] * vp.k });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.focus]);
  useEffect(() => {
    if (!reference) return setRefImage(null);
    const img = new window.Image();
    img.onload = () => setRefImage(img);
    img.src = reference.src;
  }, [reference?.src]);
  // The transformers hold what is picked.
  useEffect(() => {
    const n = selected ? nodes.current.get(`${selected.list}:${selected.i}`) : undefined;
    shapeTr.current?.nodes(n && selected?.list === "shapes" ? [n] : []);
    refTr.current?.nodes(
      reference && !reference.locked && refNode.current ? [refNode.current] : [],
    );
  });

  const scenePoint = (): Point => {
    const p = stage.current!.getRelativePointerPosition()!;
    return snapped([p.x, p.y], grid);
  };
  const set = (list: ListName, i: number, next: unknown, key?: string) =>
    props.onChange(
      { ...map, [list]: (map[list] as unknown[]).map((x, j) => (j === i ? next : x)) },
      key,
    );
  const ref = (key: string) => (n: Konva.Node | null) =>
    void (n ? nodes.current.set(key, n) : nodes.current.delete(key));
  const live = tool === "select" && !panning;
  const shapeSel = selected?.list === "shapes" ? map.shapes[selected.i] : undefined;
  const drawType = tool.startsWith("draw-") ? (tool.slice(5) as MapShape["type"]) : null;
  const dragType = drawType && drawType !== "path" ? (drawType as DragShapeType) : null;
  /** How near a point a click lands on it, in map units. */
  const near = 8 / vp.k;
  const close = (a: Point, b: PathPoint | undefined) =>
    !!b && Math.hypot(a[0] - b[0], a[1] - b[1]) <= near;

  /** The path drawn with the pen added to the map, closed or as a line, and picked. */
  const finishPen = (closed: boolean) => {
    const points = pen?.points ?? [];
    setPen(null);
    if (points.length < (closed ? 3 : 2)) return;
    const link = props.drawFor;
    const spec: MapShape = {
      type: "path",
      kind: link ? "thing" : props.kind,
      points,
      ...(closed ? {} : { w: DEFAULT_PATH_WIDTH }),
      ...(props.level ? { level: props.level } : {}),
      ...(link ? { link } : {}),
    };
    props.onChange({ ...map, shapes: [...map.shapes, spec] }, "draw");
    props.onSelect({ list: "shapes", i: map.shapes.length });
    props.onTool("select");
  };
  // The pen's keys, ahead of the editor's own: Enter or Escape ends the line, Backspace takes back
  // the last point.
  const penKeys = useRef<(e: KeyboardEvent) => void>(() => {});
  penKeys.current = (e) => {
    if (!pen || (e.target as HTMLElement).closest("input, textarea, select")) return;
    if (e.key === "Enter" || e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      finishPen(false);
    } else if (e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      e.stopPropagation();
      setPen(pen.points.length > 1 ? { ...pen, points: pen.points.slice(0, -1) } : null);
    }
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => penKeys.current(e);
    window.addEventListener("keydown", k, { capture: true });
    return () => window.removeEventListener("keydown", k, { capture: true });
  }, []);
  // Another tool leaves a path not yet ended.
  useEffect(() => {
    if (drawType !== "path") setPen(null);
  }, [drawType]);
  const order = [undefined, ...(map.levels ?? []).map((l) => l.id)];
  const editLabel = props.editing === null ? undefined : map.labels[props.editing];

  return (
    <div
      ref={host}
      className="absolute inset-0"
      style={{ cursor: panning ? "grab" : tool === "select" ? "default" : "crosshair" }}
    >
      <Stage
        ref={stage}
        width={size.w}
        height={size.h}
        x={vp.x}
        y={vp.y}
        scaleX={vp.k}
        scaleY={vp.k}
        draggable={panning}
        onDragEnd={(e) => {
          if (e.target === stage.current) setView({ k: vp.k, x: e.target.x(), y: e.target.y() });
        }}
        onWheel={(e) => {
          const w = e.evt;
          w.preventDefault();
          const v = vpNow.current;
          // A pinch on a trackpad comes as a wheel with Ctrl held; ⌘ or Ctrl with a mouse wheel too.
          if (w.ctrlKey || w.metaKey) {
            const p = stage.current!.getPointerPosition()!;
            zoomAt(p, v.k * Math.exp(-w.deltaY * (w.deltaMode ? 0.05 : 0.01)));
            return;
          }
          // Two fingers on a trackpad, or a mouse wheel, move the map; lines count as 16 px.
          const line = w.deltaMode ? 16 : 1;
          setView({ ...v, x: v.x - w.deltaX * line, y: v.y - w.deltaY * line });
        }}
        onMouseDown={(e) => {
          if (panning) return;
          if (drawType === "path") {
            const at = scenePoint();
            const pts = pen?.points ?? [];
            // On the first point, the path closes; on the last, it ends as a line.
            if (pts.length >= 3 && close(at, pts[0])) return finishPen(true);
            if (pts.length >= 2 && close(at, pts.at(-1))) return finishPen(false);
            setPen({ points: [...pts, at], down: true, at });
            return;
          }
          if (drawType) {
            const at = scenePoint();
            setDrawing({ from: at, to: at, even: e.evt.shiftKey });
            return;
          }
          if (tool === "pin" || tool === "label" || tool === "door") {
            // The press doesn't take focus, so that a new label's text field keeps it.
            e.evt.preventDefault();
            props.onPlace(scenePoint());
            return;
          }
          if (e.target === stage.current) props.onSelect(null);
        }}
        onMouseMove={(e) => {
          if (drawing) setDrawing({ ...drawing, to: scenePoint(), even: e.evt.shiftKey });
          if (pen) {
            const at = scenePoint();
            setPen({ ...pen, at, points: pen.down ? penDrag(pen.points, at) : pen.points });
          }
        }}
        onMouseUp={(e) => {
          if (pen?.down) setPen({ ...pen, down: false });
          if (!drawing || !dragType) return;
          // A shape drawn for a thing is that thing's: a thing's shape linked to it.
          const link = props.drawFor;
          const spec: MapShape = {
            ...shapeFromDrag(
              dragType,
              link ? "thing" : props.kind,
              drawing.from,
              scenePoint(),
              e.evt.shiftKey,
            ),
            ...(props.level ? { level: props.level } : {}),
            ...(link ? { link } : {}),
          };
          setDrawing(null);
          props.onChange({ ...map, shapes: [...map.shapes, spec] }, "draw");
          props.onSelect({ list: "shapes", i: map.shapes.length });
          props.onTool("select");
        }}
      >
        {/* Under everything: the picture to trace, the map's frame and the grid. */}
        <Layer listening={!!reference && !reference.locked}>
          {reference && refImage && (
            <>
              <KImage
                ref={refNode}
                image={refImage}
                x={reference.x}
                y={reference.y}
                scaleX={reference.scale}
                scaleY={reference.scale}
                opacity={reference.opacity}
                draggable={!reference.locked}
                onDragEnd={(e) =>
                  props.onReference({ ...reference, x: e.target.x(), y: e.target.y() })
                }
                onTransformEnd={(e) =>
                  props.onReference({
                    ...reference,
                    x: e.target.x(),
                    y: e.target.y(),
                    scale: e.target.scaleX(),
                  })
                }
              />
              <Transformer ref={refTr} keepRatio rotateEnabled={false} />
            </>
          )}
        </Layer>
        <Layer listening={false}>
          <Rect
            width={map.width}
            height={map.height}
            stroke={colors.frame}
            strokeWidth={2}
            strokeScaleEnabled={false}
            dash={[8, 6]}
          />
          {grid > 0 && (
            <Path
              data={gridPath(map.width, map.height, grid)}
              stroke={colors.grid}
              strokeWidth={0.5}
              strokeScaleEnabled={false}
              opacity={0.6}
            />
          )}
        </Layer>
        <Layer>
          {order.map((level) => {
            const look = lookOf(map, level, view, front);
            if (look === "hidden") return null;
            const faded = look === "faded";
            const listen = live && !faded;
            return (
              <Group key={level ?? "-"} listening={listen} opacity={faded ? 0.4 : 1}>
                {map.shapes.map((s, i) =>
                  s.level !== level ? null : (
                    <ShapeNode
                      key={`s${i}`}
                      nodeRef={ref(`shapes:${i}`)}
                      shape={s}
                      paint={shapePaint(colors, s)}
                      faded={faded}
                      draggable={listen}
                      onPick={() => props.onSelect({ list: "shapes", i })}
                      grid={grid}
                      onChange={(next) => set("shapes", i, next)}
                    />
                  ),
                )}
                {/* The names on shapes, which go with their shapes: picked and moved by them. */}
                <Group listening={false}>
                  {shapeNameLabels(map.shapes).map((l, i) =>
                    l.level !== level ? null : (
                      <LabelNode
                        key={`n${i}`}
                        hidden={false}
                        onEdit={() => {}}
                        x={l.x}
                        y={l.y}
                        text={l.text}
                        anchor="middle"
                        unit={unit}
                        paint={colors.label}
                        picked={false}
                        pick={colors.pick}
                        draggable={false}
                        onPick={() => {}}
                        onMove={() => {}}
                        snap={(at) => at}
                      />
                    ),
                  )}
                </Group>
                {map.labels.map((l, i) =>
                  l.level !== level ? null : (
                    <LabelNode
                      key={`l${i}`}
                      hidden={props.editing === i}
                      onEdit={() => props.onEdit(i)}
                      x={l.x}
                      y={l.y}
                      text={l.text}
                      anchor={l.anchor ?? "middle"}
                      unit={unit}
                      paint={colors.label}
                      picked={isSel("labels", i)}
                      pick={colors.pick}
                      draggable={listen}
                      onPick={() => props.onSelect({ list: "labels", i })}
                      onMove={(at) => set("labels", i, { ...l, x: at[0], y: at[1] })}
                      snap={(at) => snapped(at, grid)}
                    />
                  ),
                )}
              </Group>
            );
          })}
          <Transformer
            ref={shapeTr}
            // A round ellipse looks the same turned.
            rotateEnabled={
              !(shapeSel?.type === "ellipse" && shapeSel.rx === shapeSel.ry && !shapeSel.hx)
            }
            // A path is changed by its points, not sized by its box.
            resizeEnabled={shapeSel?.type !== "path"}
            rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]}
            borderStroke={colors.pick}
            anchorStroke={colors.pick}
          />
          {/* A path's curve handles: a line from each point to the end of its handle. */}
          {shapeSel?.type === "path" &&
            live &&
            lookOf(map, shapeSel.level, view, front) === "solid" &&
            shapeSel.points.flatMap((p, k) => {
              const n = pathNode(p);
              return (["in", "out"] as const).flatMap((side) => {
                const h = n[side];
                return h
                  ? [
                      <Line
                        key={`${side}${k}`}
                        points={[n.at[0], n.at[1], n.at[0] + h[0], n.at[1] + h[1]]}
                        stroke="#3b82f6"
                        strokeWidth={1 / vp.k}
                        listening={false}
                      />,
                    ]
                  : [];
              });
            })}
          {/* Our handles on the picked shape. */}
          {shapeSel &&
            live &&
            lookOf(map, shapeSel.level, view, front) === "solid" &&
            turnedHandles(shapeSel).map((hd) => (
              <Circle
                key={hd.id}
                x={hd.at[0]}
                y={hd.at[1]}
                radius={(isCurveHandle(hd.id) ? 3.5 : 5) / vp.k}
                fill={isCurveHandle(hd.id) ? "#3b82f6" : "#fff"}
                stroke="#3b82f6"
                strokeWidth={1.5 / vp.k}
                // Double-clicked, a path's point turns from a corner to a curve, or back.
                onDblClick={() => {
                  if (hd.id[0] === "p" && shapeSel.type === "path")
                    set("shapes", selected!.i, togglePointCurve(shapeSel, Number(hd.id.slice(1))));
                }}
                draggable
                onDragMove={(e) => {
                  // A turned shape's handles don't snap: the grid is square to the map, not to it.
                  const at: Point = shapeTurn(shapeSel)
                    ? [r1(e.target.x()), r1(e.target.y())]
                    : snapped([e.target.x(), e.target.y()], grid);
                  e.target.position({ x: at[0], y: at[1] });
                  set("shapes", selected!.i, dragTurnedHandle(shapeSel, hd.id, at), `h${hd.id}`);
                }}
              />
            ))}
          {pen && (
            <PenPreview
              points={pen.points}
              at={pen.down ? null : pen.at}
              k={vp.k}
              closing={pen.points.length >= 3 && close(pen.at, pen.points[0])}
              paint={colors.kinds[props.kind]}
              pick={colors.pick}
            />
          )}
          {drawing && dragType && (
            <Path
              data={shapePath(
                shapeFromDrag(dragType, props.kind, drawing.from, drawing.to, drawing.even),
              )}
              fill={colors.kinds[props.kind].fill}
              stroke={colors.kinds[props.kind].stroke}
              strokeWidth={1.5}
              strokeScaleEnabled={false}
              fillRule="evenodd"
              listening={false}
            />
          )}
        </Layer>
      </Stage>
      {drawType === "path" && (
        // In the middle of the room the cards over the canvas leave, along its top.
        <p
          className="bg-card text-muted-foreground pointer-events-none absolute z-10 w-max max-w-sm -translate-x-1/2 rounded-lg border-2 px-3 py-1.5 text-center text-xs"
          style={{ left: left + (size.w - left - right) / 2, top: top + 12 }}
        >
          {t("mapEditor.penHint")}
        </p>
      )}
      {editLabel && (
        <LabelInput
          key={props.editing}
          label={editLabel}
          at={[editLabel.x * vp.k + vp.x, editLabel.y * vp.k + vp.y]}
          size={15 * unit * vp.k}
          color={colors.label.fill}
          onDone={(text) => {
            const i = props.editing!;
            props.onEdit(null);
            if (text === null || text === editLabel.text) return;
            // A label left empty is removed.
            if (!text) {
              props.onChange({ ...map, labels: map.labels.filter((_, j) => j !== i) });
              props.onSelect(null);
            } else set("labels", i, { ...editLabel, text });
          }}
        />
      )}
    </div>
  );
}
/**
 * A shape on the canvas: its outline before it is turned, drawn turned round its middle, so that
 * Konva's Transformer sizes it in its own frame and turns it. Moved, sized or turned, the shape is
 * worked out again from the node and the node put back to match it.
 */
function ShapeNode({
  nodeRef,
  shape: s,
  paint,
  faded,
  draggable,
  onPick,
  grid,
  onChange,
}: {
  nodeRef: (n: Konva.Node | null) => void;
  shape: MapShape;
  paint: { fill: string; stroke: string };
  faded: boolean;
  draggable: boolean;
  onPick: () => void;
  grid: number;
  onChange: (s: MapShape) => void;
}) {
  const [cx, cy] = shapeCenter(s);
  const turn = shapeTurn(s);
  const settle = (n: Konva.Node, next: MapShape) => {
    const [x, y] = shapeCenter(next);
    n.setAttrs({ x, y, offsetX: x, offsetY: y, rotation: shapeTurn(next), scaleX: 1, scaleY: 1 });
    onChange(next);
  };
  return (
    <Path
      ref={nodeRef}
      data={shapePath(s)}
      x={cx}
      y={cy}
      offsetX={cx}
      offsetY={cy}
      rotation={turn}
      fill={paint.fill}
      stroke={paint.stroke}
      strokeWidth={1.5}
      strokeScaleEnabled={false}
      dash={faded ? [5, 4] : undefined}
      fillRule="evenodd"
      draggable={draggable}
      onMouseDown={onPick}
      onDragMove={(e) => {
        // Moving snaps the shape's box to the grid.
        const b = shapeBounds(s);
        const [dx, dy] = [e.target.x() - cx, e.target.y() - cy];
        const [x, y] = snapped([b.x + dx, b.y + dy], grid);
        e.target.position({ x: cx + x - b.x, y: cy + y - b.y });
      }}
      onDragEnd={(e) => {
        const n = e.target;
        settle(n, moveShape(s, r1(n.x() - cx), r1(n.y() - cy)));
      }}
      onTransformEnd={(e) => {
        const n = e.target;
        // Sized in the shape's own frame round its middle, which the node has moved to (x, y).
        const sized = moveShape(
          scaleShape(moveShape(s, -cx, -cy), n.scaleX(), n.scaleY()),
          r1(n.x()),
          r1(n.y()),
        );
        const by = n.rotation() - turn;
        settle(n, Math.abs(by) < 0.05 ? sized : turnShape(sized, by));
      }}
    />
  );
}

/**
 * A path while the pen draws it: the line so far and on to the pointer, its points and the handles of
 * the last, the first point ringed when a click there would close it.
 */
function PenPreview({
  points,
  at,
  k,
  closing,
  paint,
  pick,
}: {
  points: PathPoint[];
  at: Point | null;
  k: number;
  closing: boolean;
  paint: { fill: string; stroke: string };
  pick: string;
}) {
  const shown: PathPoint[] = at ? [...points, at] : points;
  const last = points.at(-1) ? pathNode(points.at(-1)!) : null;
  return (
    <Group listening={false}>
      {shown.length >= 2 && (
        <Path
          data={shapePath({ type: "path", kind: "ground", points: shown, w: 1 / k })}
          fill={pick}
        />
      )}
      {last?.out && (
        <Line
          points={[
            last.at[0] - last.out[0],
            last.at[1] - last.out[1],
            last.at[0] + last.out[0],
            last.at[1] + last.out[1],
          ]}
          stroke={pick}
          strokeWidth={1 / k}
        />
      )}
      {points.map((p, i) => (
        <Circle
          key={i}
          x={p[0]}
          y={p[1]}
          radius={(i === 0 && closing ? 7 : 4) / k}
          fill={i === 0 && closing ? paint.fill : "#fff"}
          stroke={pick}
          strokeWidth={1.5 / k}
        />
      ))}
    </Group>
  );
}

/** A label's text typed on the canvas, over the label: Enter or leaving it keeps it, Escape doesn't. */
function LabelInput({
  label,
  at,
  size,
  color,
  onDone,
}: {
  label: MapLabel;
  at: Point;
  size: number;
  color: string;
  onDone: (text: string | null) => void;
}) {
  const t = useTranslations();
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const finish = (text: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(text === null ? null : text.trim());
  };
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const shift = { start: "0%", middle: "-50%", end: "-100%" }[label.anchor ?? "middle"];
  return (
    <input
      ref={ref}
      aria-label={t("mapEditor.text")}
      defaultValue={label.text}
      onBlur={(e) => finish(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(e.currentTarget.value);
        else if (e.key === "Escape") finish(null);
      }}
      className="bg-card ring-primary absolute rounded-sm px-1 font-semibold outline-none ring-2"
      style={{
        left: at[0],
        top: at[1],
        transform: `translate(${shift}, -50%)`,
        fontSize: Math.max(size, 11),
        color,
        minWidth: "4ch",
        fieldSizing: "content",
      }}
    />
  );
}

function LabelNode(p: {
  hidden: boolean;
  onEdit: () => void;
  x: number;
  y: number;
  text: string;
  anchor: "start" | "middle" | "end";
  unit: number;
  paint: { fill: string; stroke: string };
  picked: boolean;
  pick: string;
  draggable: boolean;
  onPick: () => void;
  onMove: (at: Point) => void;
  snap: (at: Point) => Point;
}) {
  const text = useRef<Konva.Text>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const n = text.current;
    if (n) setBox({ w: n.width(), h: n.height() });
  }, [p.text, p.unit]);
  const ox = p.anchor === "middle" ? box.w / 2 : p.anchor === "end" ? box.w : 0;
  return (
    <Group
      x={p.x}
      y={p.y}
      visible={!p.hidden}
      draggable={p.draggable}
      onMouseDown={p.onPick}
      onDblClick={p.onEdit}
      onDragMove={(e) => {
        const [x, y] = p.snap([e.target.x(), e.target.y()]);
        e.target.position({ x, y });
      }}
      onDragEnd={(e) => p.onMove([r1(e.target.x()), r1(e.target.y())])}
    >
      {p.picked && (
        <Rect
          x={-ox - 3}
          y={-box.h / 2 - 2}
          width={box.w + 6}
          height={box.h + 4}
          stroke={p.pick}
          strokeWidth={1.5}
          strokeScaleEnabled={false}
        />
      )}
      <Text
        ref={text}
        text={p.text}
        offsetX={ox}
        offsetY={box.h / 2}
        fontSize={15 * p.unit}
        fontStyle="600"
        fontFamily={getComputedStyle(document.body).fontFamily}
        fill={p.paint.fill}
        stroke={p.paint.stroke}
        strokeWidth={4 * p.unit}
        fillAfterStrokeEnabled
        lineJoin="round"
      />
    </Group>
  );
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
  const drag = useRef<{ list: "pins" | "doors"; i: number; from: Point; at: Point } | null>(null);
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
        {[
          ...(map.doors ?? []).map((d, i) => ({
            list: "doors" as const,
            i,
            at: d.at,
            level: d.level,
          })),
          ...map.pins.map((p, i) => ({ list: "pins" as const, i, at: p.at, level: p.level })),
        ].map(({ list, i, at: spot, level }) => {
          const look = lookOf(map, level, view, front);
          if (look === "hidden") return null;
          const on = selected?.list === list && selected.i === i;
          const door = list === "doors" ? map.doors![i]! : undefined;
          const pin = list === "pins" ? map.pins[i]! : undefined;
          return (
            <g
              key={`${list}${i}`}
              transform={`translate(${spot[0]} ${spot[1]}) scale(${unit})`}
              className={cn(
                live && look === "solid" ? "pointer-events-auto cursor-move" : "",
                look === "faded" && "opacity-40",
              )}
              onPointerDown={(e) => {
                if (!live || look !== "solid") return;
                e.stopPropagation();
                (e.currentTarget as Element).setPointerCapture(e.pointerId);
                onSelect({ list, i });
                drag.current = { list, i, from: scene(e), at: spot };
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d || d.list !== list || d.i !== i) return;
                const s = scene(e);
                const at = snapped([d.at[0] + s[0] - d.from[0], d.at[1] + s[1] - d.from[1]], grid);
                if (at[0] === spot[0] && at[1] === spot[1]) return;
                const xs = (map[list] ?? []) as { at: Point }[];
                onChange(
                  { ...map, [list]: xs.map((x, j) => (j === i ? { ...x, at } : x)) },
                  `${list}${i}`,
                );
              }}
              onPointerUp={() => (drag.current = null)}
            >
              <title>{door ? (door.name ?? door.id) : (nameOf(pin!) ?? String(pin!.id))}</title>
              {on && <circle r={20} className="fill-none stroke-primary" strokeWidth={3} />}
              {door ? <DoorMark leads={!!door.to} /> : renderPin(pin!)}
            </g>
          );
        })}
      </g>
    </svg>
  );
}
