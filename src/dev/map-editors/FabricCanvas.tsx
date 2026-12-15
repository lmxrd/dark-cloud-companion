// The comparison editor's canvas on Fabric.js: the map drawn afresh from its state whenever it changes,
// shapes as paths with Fabric's resize controls and our handles as Fabric controls, stamps as groups
// Fabric turns and sizes, labels as text edited in place (double-click). Dev server only.
import { useEffect, useRef } from "react";
import {
  Canvas,
  Control,
  FabricImage,
  Group,
  IText,
  Path,
  Point,
  Rect,
  controlsUtils,
  util,
  type FabricObject,
  type TPointerEvent,
  type Transform,
} from "fabric";
import type { MapLabel, MapShape, Point as MapPoint } from "@/lib/maps/shapes";
import { shapePath } from "@/lib/maps/shapes";
import { STAMPS, type MapStamp } from "@/lib/maps/stamps";
import { dragHandle, moveShape, shapeBounds, shapeFromDrag, shapeHandles } from "@/lib/maps/edit";
import { mapUnit } from "@/components/maps/MapLayers";
import { gridPath, lookOf, scaleShape, snapped, type CanvasProps, type ListName } from "./canvas";

type Meta = { list: ListName; i: number; spec?: MapShape };
const metaOf = (o: unknown) => (o as { meta?: Meta } | undefined)?.meta;
const r1 = (n: number) => Math.round(n * 10) / 10;
const ORIGIN_X = { start: "left", middle: "center", end: "right" } as const;

/** A shape's point where it is drawn now, from the path's own frame. */
const toScene = (o: Path, x: number, y: number) =>
  new Point(x - o.pathOffset.x, y - o.pathOffset.y).transform(o.calcTransformMatrix());

export function FabricCanvas(props: CanvasProps) {
  const host = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLCanvasElement>(null);
  const canvas = useRef<Canvas | null>(null);
  // The props as they are now, for Fabric's handlers, which are set up once.
  const now = useRef(props);
  now.current = props;
  const rebuilding = useRef(false);

  const report = () => {
    const v = canvas.current!.viewportTransform;
    now.current.onViewport({ k: v[0], x: v[4], y: v[5] });
  };
  const fitMap = () => {
    const c = canvas.current!;
    const { width, height } = now.current.map;
    const k = Math.min((c.width - 40) / width, (c.height - 40) / height);
    c.setViewportTransform([k, 0, 0, k, (c.width - width * k) / 2, (c.height - height * k) / 2]);
    report();
  };

  // The canvas, once, with its handlers.
  useEffect(() => {
    const c = new Canvas(el.current!, {
      width: host.current!.clientWidth,
      height: host.current!.clientHeight,
      preserveObjectStacking: true,
      selection: false,
      fireMiddleClick: true,
    });
    canvas.current = c;
    (window as unknown as { mapCanvas: Canvas }).mapCanvas = c;
    let sized = false;
    const resize = new ResizeObserver(() => {
      c.setDimensions({ width: host.current!.clientWidth, height: host.current!.clientHeight });
      // The first fit waits for the canvas's own size.
      if (!sized) fitMap();
      sized = true;
    });
    resize.observe(host.current!);

    let pan: { x: number; y: number } | null = null;
    let space = false;
    let drawing: { from: MapPoint; path: Path | null } | null = null;
    const point = (e: TPointerEvent): MapPoint => {
      const p = c.getScenePoint(e);
      return snapped([p.x, p.y], now.current.grid);
    };
    c.on("mouse:wheel", ({ e }) => {
      e.preventDefault();
      c.zoomToPoint(new Point(e.offsetX, e.offsetY), c.getZoom() * (e.deltaY > 0 ? 0.92 : 1.08));
      report();
    });
    c.on("mouse:down", (o) => {
      const e = o.e as MouseEvent;
      const p = now.current;
      if (p.tool === "hand" || space || e.button === 1 || e.altKey) {
        pan = { x: e.clientX, y: e.clientY };
        return;
      }
      if (p.tool.startsWith("draw-")) {
        drawing = { from: point(o.e), path: null };
        return;
      }
      if (p.tool === "pin" || p.tool === "stamp" || p.tool === "label") {
        p.onPlace(point(o.e));
        return;
      }
      if (!o.target) p.onSelect(null);
    });
    c.on("mouse:move", (o) => {
      const e = o.e as MouseEvent;
      if (pan) {
        c.relativePan(new Point(e.clientX - pan.x, e.clientY - pan.y));
        pan = { x: e.clientX, y: e.clientY };
        report();
        return;
      }
      if (drawing) {
        const p = now.current;
        const type = p.tool.slice(5) as MapShape["type"];
        const spec = shapeFromDrag(type, p.kind, drawing.from, point(o.e));
        if (drawing.path) c.remove(drawing.path);
        const paint = p.colors.kinds[p.kind];
        drawing.path = new Path(shapePath(spec), {
          fill: paint.fill,
          stroke: paint.stroke,
          strokeWidth: 1.5,
          strokeUniform: true,
          fillRule: "evenodd",
          selectable: false,
          evented: false,
        });
        c.add(drawing.path);
      }
    });
    c.on("mouse:up", (o) => {
      pan = null;
      if (!drawing) return;
      const p = now.current;
      const type = p.tool.slice(5) as MapShape["type"];
      const spec: MapShape = {
        ...shapeFromDrag(type, p.kind, drawing.from, point(o.e)),
        ...(p.level ? { level: p.level } : {}),
      };
      if (drawing.path) c.remove(drawing.path);
      drawing = null;
      p.onChange({ ...p.map, shapes: [...p.map.shapes, spec] }, "draw");
      p.onSelect({ list: "shapes", i: p.map.shapes.length });
      p.onTool("select");
    });
    // Moving snaps a shape's box, a stamp's middle and a label's point to the grid.
    c.on("object:moving", ({ target }) => {
      const m = metaOf(target);
      const g = now.current.grid;
      if (!m || !g) return;
      if (m.list === "shapes" && m.spec) {
        const p = target as Path;
        const b = shapeBounds(m.spec);
        const corner = toScene(p, b.x, b.y);
        const [sx, sy] = snapped([corner.x, corner.y], g);
        p.set({ left: p.left + sx - corner.x, top: p.top + sy - corner.y });
      } else {
        const [x, y] = snapped([target.left, target.top], g);
        target.set({ left: x, top: y });
      }
    });
    const picked = (o: FabricObject | undefined) => {
      if (rebuilding.current) return;
      const m = metaOf(o);
      now.current.onSelect(m ? { list: m.list, i: m.i } : null);
    };
    c.on("selection:created", ({ selected }) => picked(selected[0]));
    c.on("selection:updated", ({ selected }) => picked(selected[0]));
    // Every change ends here: the object read back into the map, one step of the undo history.
    c.on("object:modified", ({ target }) => {
      const p = now.current;
      if ((target as { reference?: boolean }).reference) {
        const r = p.reference!;
        p.onReference({ ...r, x: target.left, y: target.top, scale: target.scaleX });
        return;
      }
      const m = metaOf(target);
      if (!m) return;
      const set = (next: unknown) =>
        p.onChange({
          ...p.map,
          [m.list]: (p.map[m.list] as unknown[]).map((x, j) => (j === m.i ? next : x)),
        });
      if (m.list === "shapes" && m.spec) {
        const o = target as Path;
        const b = shapeBounds(m.spec);
        const corner = toScene(o, b.x, b.y);
        const scaled = (s: MapShape) => {
          // Fabric scales the path; the spec is scaled the same from its box's corner.
          const sx = o.scaleX;
          const sy = o.scaleY;
          if (sx === 1 && sy === 1) return s;
          const local = moveShape(s, -b.x, -b.y);
          return scaleShape(local, sx, sy);
        };
        const spec = moveShape(scaled(m.spec), r1(corner.x), r1(corner.y));
        set({ ...spec, ...(m.spec.level ? { level: m.spec.level } : {}) });
      } else if (m.list === "stamps") {
        const at = target.getCenterPoint();
        const s = p.map.stamps![m.i]!;
        const angle = r1(((target.angle % 360) + 360) % 360);
        const k = Math.round(target.scaleX * 100) / 100;
        const { rotate: _, scale: __, ...rest } = s;
        set({
          ...rest,
          at: [r1(at.x), r1(at.y)],
          ...(angle ? { rotate: angle } : {}),
          ...(k !== 1 ? { scale: k } : {}),
        });
      } else if (m.list === "labels") {
        const l = p.map.labels[m.i]!;
        set({ ...l, x: r1(target.left), y: r1(target.top) });
      }
    });
    c.on("text:editing:exited", ({ target }) => {
      const m = metaOf(target);
      const p = now.current;
      if (m?.list !== "labels") return;
      const text = (target as IText).text;
      const l = p.map.labels[m.i]!;
      if (text && text !== l.text)
        p.onChange({
          ...p.map,
          labels: p.map.labels.map((x, j) => (j === m.i ? { ...l, text } : x)),
        });
    });
    const keys = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      if (e.code === "Space") space = e.type === "keydown";
    };
    window.addEventListener("keydown", keys);
    window.addEventListener("keyup", keys);
    fitMap();
    return () => {
      resize.disconnect();
      window.removeEventListener("keydown", keys);
      window.removeEventListener("keyup", keys);
      void c.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The map drawn afresh whenever it, the floors shown or what is picked changes.
  const { map, view, front, selected, colors, reference, grid, tool } = props;
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    rebuilding.current = true;
    c.discardActiveObject();
    c.remove(...c.getObjects());
    c.skipTargetFind = tool !== "select";
    c.defaultCursor = tool === "hand" ? "grab" : tool === "select" ? "default" : "crosshair";
    c.hoverCursor = tool === "select" ? "move" : c.defaultCursor;
    const unit = mapUnit(map.width);
    let again: FabricObject | undefined;

    // Under everything: the picture to trace, the map's frame and the grid.
    if (reference) {
      const img = new Image();
      img.onload = () => c.requestRenderAll();
      img.src = reference.src;
      const pic = new FabricImage(img, {
        left: reference.x,
        top: reference.y,
        originX: "left",
        originY: "top",
        scaleX: reference.scale,
        scaleY: reference.scale,
        opacity: reference.opacity,
        selectable: !reference.locked,
        evented: !reference.locked,
        lockRotation: true,
      });
      (pic as unknown as { reference: boolean }).reference = true;
      pic.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false, mtr: false });
      c.add(pic);
    }
    c.add(
      new Rect({
        left: 0,
        top: 0,
        originX: "left",
        originY: "top",
        width: map.width,
        height: map.height,
        fill: "transparent",
        stroke: colors.frame,
        strokeWidth: 2,
        strokeUniform: true,
        strokeDashArray: [8, 6],
        selectable: false,
        evented: false,
      }),
    );
    if (grid)
      c.add(
        new Path(gridPath(map.width, map.height, grid) || "M0 0", {
          left: 0,
          top: 0,
          originX: "left",
          originY: "top",
          stroke: colors.grid,
          strokeWidth: 0.5,
          strokeUniform: true,
          opacity: 0.6,
          fill: "",
          selectable: false,
          evented: false,
        }),
      );

    const add = (o: FabricObject, meta: Meta, faded: boolean) => {
      (o as unknown as { meta: Meta }).meta = meta;
      if (faded) o.set({ opacity: 0.35, selectable: false, evented: false });
      o.set({
        borderColor: colors.pick,
        cornerColor: colors.pick,
        cornerStrokeColor: colors.pick,
        transparentCorners: false,
      });
      c.add(o);
      if (selected && selected.list === meta.list && selected.i === meta.i && !faded) again = o;
    };
    const order = [undefined, ...(map.levels ?? []).map((l) => l.id)];
    for (const level of order) {
      const look = (lv?: string) => lookOf(map, lv, view, front);
      const shown = <T extends { level?: string }>(x: T) =>
        x.level === level && look(x.level) !== "hidden";
      map.shapes.forEach((s, i) => {
        if (!shown(s)) return;
        const faded = look(s.level) === "faded";
        const paint = colors.kinds[s.kind];
        const p = new Path(shapePath(s), {
          fill: paint.fill,
          stroke: paint.stroke,
          strokeWidth: 1.5,
          strokeUniform: true,
          fillRule: "evenodd",
          objectCaching: false,
          strokeDashArray: faded ? [5, 4] : undefined,
        });
        (p as unknown as { meta: Meta }).meta = { list: "shapes", i, spec: s };
        p.controls = {
          ...controlsUtils.createObjectDefaultControls(),
          ...handleControls(
            p,
            () => c.requestRenderAll(),
            () => now.current.grid,
          ),
        };
        p.setControlVisible("mtr", false);
        add(p, { list: "shapes", i, spec: s }, faded);
      });
      (map.stamps ?? []).forEach((s, i) => {
        if (!shown(s)) return;
        const g = stampGroup(s, colors.kinds);
        g.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false });
        add(g, { list: "stamps", i }, look(s.level) === "faded");
      });
      map.labels.forEach((l, i) => {
        if (!shown(l)) return;
        add(labelText(l, unit, colors.label), { list: "labels", i }, look(l.level) === "faded");
      });
    }
    if (again) c.setActiveObject(again);
    rebuilding.current = false;
    c.requestRenderAll();
  }, [map, view, front, selected, colors, reference, grid, tool]);

  useEffect(() => {
    if (props.fit && canvas.current) fitMap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.fit]);
  useEffect(() => {
    const c = canvas.current;
    const f = props.focus;
    if (!c || !f) return;
    const k = c.getZoom();
    c.setViewportTransform([k, 0, 0, k, c.width / 2 - f.at[0] * k, c.height / 2 - f.at[1] * k]);
    report();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.focus]);

  return (
    <div ref={host} className="absolute inset-0">
      <canvas ref={el} />
    </div>
  );
}

/** Our handles as Fabric controls: at the spec's handle points, each dragging its point. */
function handleControls(o: Path, redraw: () => void, grid: () => number): Record<string, Control> {
  const spec = (obj: unknown) => metaOf(obj)!.spec!;
  return Object.fromEntries(
    shapeHandles(spec(o)).map((h) => [
      `h${h.id}`,
      new Control({
        cursorStyle: "pointer",
        actionName: "handle",
        positionHandler: (_dim, finalMatrix, obj) => {
          const at = shapeHandles(spec(obj)).find((x) => x.id === h.id)?.at ?? h.at;
          const p = obj as unknown as Path;
          return new Point(at[0] - p.pathOffset.x, at[1] - p.pathOffset.y).transform(finalMatrix);
        },
        actionHandler: (_e: TPointerEvent, t: Transform, x: number, y: number) => {
          const obj = t.target as Path;
          const m = metaOf(obj)!;
          const q = new Point(x, y).transform(util.invertTransform(obj.calcTransformMatrix()));
          m.spec = dragHandle(
            m.spec!,
            h.id,
            snapped([q.x + obj.pathOffset.x, q.y + obj.pathOffset.y], grid()),
          );
          obj._setPath(shapePath(m.spec), true);
          obj.setCoords();
          redraw();
          return true;
        },
        render: (ctx, left, top) => {
          ctx.save();
          ctx.fillStyle = "#fff";
          ctx.strokeStyle = "#3b82f6";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(left, top, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        },
      }),
    ]),
  );
}

/** A stamp's drawing as a group round its middle; a clear box keeps the group's middle at (0, 0). */
function stampGroup(s: MapStamp, kinds: CanvasProps["colors"]["kinds"]) {
  const d = STAMPS[s.stamp] ?? STAMPS.marker;
  return new Group(
    [
      new Rect({ left: 0, top: 0, width: d.w, height: d.h, fill: "transparent", strokeWidth: 0 }),
      ...d.shapes.map(
        (x) =>
          new Path(shapePath(x), {
            fill: kinds[x.kind].fill,
            stroke: kinds[x.kind].stroke,
            strokeWidth: 1,
            fillRule: "evenodd",
          }),
      ),
    ],
    {
      left: s.at[0],
      top: s.at[1],
      angle: s.rotate ?? 0,
      scaleX: s.scale ?? 1,
      scaleY: s.scale ?? 1,
      lockScalingFlip: true,
      centeredScaling: true,
    },
  );
}

/** A label: text outlined in the card's colour, read from its anchor; double-click edits it. */
function labelText(l: MapLabel, unit: number, paint: { fill: string; stroke: string }) {
  return new IText(l.text, {
    left: l.x,
    top: l.y,
    originX: ORIGIN_X[l.anchor ?? "middle"],
    originY: "center",
    fontSize: 15 * unit,
    fontWeight: 600,
    fontFamily: getComputedStyle(document.body).fontFamily,
    fill: paint.fill,
    stroke: paint.stroke,
    strokeWidth: 4 * unit,
    paintFirst: "stroke",
    strokeLineJoin: "round",
    hasControls: false,
  });
}
