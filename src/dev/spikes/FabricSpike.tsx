// Trial: the map editor on Fabric.js. The canvas is drawn from the map (our state, with our undo) each
// time it changes; each shape is a Path from our spec with Fabric's own scaling controls and our
// handles as Fabric controls of its own (drawn, hit-tested and dragged by Fabric); stamps are groups
// Fabric turns and sizes; pins are groups that only move.
import { useEffect, useRef, useState } from "react";
import {
  Canvas,
  Circle,
  Control,
  type FabricObject,
  FabricText,
  Group,
  Path,
  Point,
  Rect,
  controlsUtils,
  util,
  type TPointerEvent,
  type Transform,
} from "fabric";
import type { MapDrawing, MapShape } from "@/lib/maps/shapes";
import { shapePath } from "@/lib/maps/shapes";
import { STAMPS, type MapStamp, type StampName } from "@/lib/maps/stamps";
import { dragHandle, moveShape, shapeBounds, shapeHandles, snap } from "@/lib/maps/edit";
import { commit, history, redo, undo } from "./history";
import {
  FILL,
  KIND_COLOR,
  STROKE,
  pinLabel,
  scaleShape,
  thingKey,
  type SpikeProps,
  type SpikeThing,
} from "./common";
import { ThingPicker } from "./ThingPicker";

const ALL = "*";
const GRID = 12;
const r1 = (n: number) => Math.round(n * 10) / 10;

type Meta =
  | { what: "shape"; i: number; spec: MapShape }
  | { what: "stamp"; i: number }
  | { what: "pin"; i: number }
  | { what: "label"; i: number };
const metaOf = (o: FabricObject | undefined) => (o as { meta?: Meta } | undefined)?.meta;

/** A shape's point where it is drawn, from the path's own frame. */
function toScene(o: Path, x: number, y: number) {
  return new Point(x - o.pathOffset.x, y - o.pathOffset.y).transform(o.calcTransformMatrix());
}

/** Our handles as Fabric controls: placed at the spec's handle points, each dragging its point. */
function handleControls(o: Path, onDrag: () => void): Record<string, Control> {
  const meta = metaOf(o) as Extract<Meta, { what: "shape" }>;
  return Object.fromEntries(
    shapeHandles(meta.spec).map((h) => [
      `h${h.id}`,
      new Control({
        cursorStyle: "pointer",
        actionName: "handle",
        positionHandler: (_dim, finalMatrix, obj) => {
          const spec = (metaOf(obj as unknown as FabricObject) as Extract<Meta, { what: "shape" }>)
            .spec;
          const at = shapeHandles(spec).find((x) => x.id === h.id)?.at ?? h.at;
          return new Point(
            at[0] - (obj as Path).pathOffset.x,
            at[1] - (obj as Path).pathOffset.y,
          ).transform(finalMatrix);
        },
        actionHandler: (_e: TPointerEvent, t: Transform, x: number, y: number) => {
          const obj = t.target as Path;
          const m = metaOf(obj) as Extract<Meta, { what: "shape" }>;
          // The pointer in the spec's frame: the object is drawn unmoved from its spec until committed.
          const p = new Point(x, y).transform(util.invertTransform(obj.calcTransformMatrix()));
          const at: [number, number] = [
            snap(p.x + obj.pathOffset.x, GRID),
            snap(p.y + obj.pathOffset.y, GRID),
          ];
          m.spec = dragHandle(m.spec, h.id, at);
          obj._setPath(shapePath(m.spec), true);
          obj.setCoords();
          onDrag();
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

/** A stamp's drawing as a group round its middle, a clear box keeping the group's middle at (0, 0). */
function stampGroup(s: MapStamp) {
  const d = STAMPS[s.stamp];
  const parts: FabricObject[] = [
    new Rect({ left: 0, top: 0, width: d.w, height: d.h, fill: "transparent", strokeWidth: 0 }),
    ...d.shapes.map(
      (x) => new Path(shapePath(x), { fill: FILL[x.kind], stroke: STROKE, strokeWidth: 1 }),
    ),
  ];
  return new Group(parts, {
    left: s.at[0],
    top: s.at[1],
    angle: s.rotate ?? 0,
    scaleX: s.scale ?? 1,
    scaleY: s.scale ?? 1,
    lockScalingFlip: true,
    centeredScaling: true,
    subTargetCheck: false,
  });
}

export function FabricSpike({ map, things }: SpikeProps) {
  const [h, setH] = useState(() => history<MapDrawing>({ ...map, stamps: map.stamps ?? [] }));
  const d = h.present;
  const dRef = useRef(d);
  dRef.current = d;
  const set = (next: MapDrawing) => setH((x) => commit(x, next, undefined, Date.now()));
  const levels = map.levels ?? [];
  const [view, setView] = useState(levels[0]?.id ?? ALL);
  const [front, setFront] = useState(levels[0]?.id ?? "");
  const [armed, setArmed] = useState<SpikeThing | null>(null);
  const armedRef = useRef<SpikeThing | null>(null);
  armedRef.current = armed;
  const [picked, setPicked] = useState<Meta | null>(null);
  const pickedRef = useRef<Meta | null>(null);
  pickedRef.current = picked;
  const [hover, setHover] = useState<{ x: number; y: number; text: string } | null>(null);
  const byKey = new Map(things.map((t) => [thingKey(t.kind, t.id), t]));
  const el = useRef<HTMLCanvasElement>(null);
  const canvas = useRef<Canvas | null>(null);
  const levelRef = useRef<string | undefined>(undefined);
  levelRef.current = (view === ALL ? front : view) || undefined;

  // The canvas, once: zoom on the wheel, pan with Alt held, pins placed where the map is clicked.
  useEffect(() => {
    const c = new Canvas(el.current!, {
      width: window.innerWidth,
      height: window.innerHeight - 50,
      backgroundColor: "#1a1d26",
      preserveObjectStacking: true,
      selection: false,
    });
    c.setViewportTransform([1.2, 0, 0, 1.2, 20, 10]);
    canvas.current = c;
    (window as unknown as { spikeCanvas: Canvas }).spikeCanvas = c;
    let pan: Point | null = null;
    c.on("mouse:wheel", (o) => {
      const e = o.e;
      e.preventDefault();
      c.zoomToPoint(new Point(e.offsetX, e.offsetY), c.getZoom() * (e.deltaY > 0 ? 0.95 : 1.05));
    });
    c.on("mouse:down", (o) => {
      const e = o.e as MouseEvent;
      if (e.altKey) {
        pan = new Point(e.clientX, e.clientY);
        return;
      }
      const thing = armedRef.current;
      if (thing) {
        const p = c.getScenePoint(o.e);
        const at: [number, number] = [Math.round(p.x), Math.round(p.y)];
        const level = levelRef.current;
        const cur = dRef.current;
        if (thing.kind === "georama") {
          const s: MapStamp = {
            stamp: "tree",
            at,
            ...(level ? { level } : {}),
            link: { kind: thing.kind, id: thing.id },
          };
          set({ ...cur, stamps: [...(cur.stamps ?? []), s] });
        } else {
          set({
            ...cur,
            pins: [
              ...cur.pins,
              { kind: thing.kind, id: thing.id, at, ...(level ? { level } : {}) },
            ],
          });
        }
        setArmed(null);
        return;
      }
      if (!o.target) setPicked(null);
    });
    c.on("mouse:move", (o) => {
      if (!pan) return;
      const e = o.e as MouseEvent;
      c.relativePan(new Point(e.clientX - pan.x, e.clientY - pan.y));
      pan = new Point(e.clientX, e.clientY);
    });
    c.on("mouse:up", () => (pan = null));
    // Moving snaps a shape's box to the grid.
    c.on("object:moving", ({ target }) => {
      const m = metaOf(target);
      if (m?.what !== "shape") return;
      const p = target as Path;
      const b = shapeBounds(m.spec);
      const corner = toScene(p, b.x, b.y);
      p.set({
        left: p.left + snap(corner.x, GRID) - corner.x,
        top: p.top + snap(corner.y, GRID) - corner.y,
      });
    });
    c.on("selection:created", ({ selected }) => setPicked(metaOf(selected[0]) ?? null));
    c.on("selection:updated", ({ selected }) => setPicked(metaOf(selected[0]) ?? null));
    c.on("mouse:over", ({ target }) => {
      const m = metaOf(target);
      const cur = dRef.current;
      if (m?.what === "pin") {
        const p = cur.pins[m.i]!;
        setHover({
          x: p.at[0],
          y: p.at[1],
          text: byKey.get(thingKey(p.kind, p.id))?.name ?? String(p.id),
        });
      } else if (m?.what === "stamp") {
        const s = cur.stamps![m.i]!;
        setHover({
          x: s.at[0],
          y: s.at[1],
          text: s.link ? (byKey.get(thingKey(s.link.kind, s.link.id))?.name ?? "") : s.stamp,
        });
      }
    });
    c.on("mouse:out", () => setHover(null));
    // Every change ends here: read the object back into the map, one step of the history.
    c.on("object:modified", ({ target }) => {
      const m = metaOf(target);
      const cur = dRef.current;
      if (!m) return;
      if (m.what === "shape") {
        const p = target as Path;
        const b = shapeBounds(m.spec);
        const corner = toScene(p, b.x, b.y);
        const local = scaleShape(moveShape(m.spec, -b.x, -b.y), p.scaleX, p.scaleY);
        const spec = moveShape(local, r1(corner.x), r1(corner.y));
        set({ ...cur, shapes: cur.shapes.map((x, j) => (j === m.i ? spec : x)) });
      } else if (m.what === "stamp") {
        const g = target as Group;
        const at = g.getCenterPoint();
        const angle = r1(((g.angle % 360) + 360) % 360);
        const s = cur.stamps![m.i]!;
        const next: MapStamp = {
          ...s,
          at: [r1(at.x), r1(at.y)],
          ...(angle ? { rotate: angle } : { rotate: undefined }),
          ...(g.scaleX !== 1 ? { scale: r1(g.scaleX * 100) / 100 } : { scale: undefined }),
        };
        set({ ...cur, stamps: cur.stamps!.map((x, j) => (j === m.i ? next : x)) });
      } else if (m.what === "pin") {
        const at: [number, number] = [Math.round(target.left), Math.round(target.top)];
        set({ ...cur, pins: cur.pins.map((x, j) => (j === m.i ? { ...x, at } : x)) });
      } else {
        const l = cur.labels[m.i]!;
        set({
          ...cur,
          labels: cur.labels.map((x, j) =>
            j === m.i ? { ...l, x: Math.round(target.left), y: Math.round(target.top) } : x,
          ),
        });
      }
    });
    const key = (e: KeyboardEvent) => {
      if (e.key === "z" && (e.metaKey || e.ctrlKey)) setH((x) => (e.shiftKey ? redo(x) : undo(x)));
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      void c.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The map drawn afresh whenever it or the floor shown changes, the picked thing picked again.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    c.discardActiveObject();
    c.remove(...c.getObjects());
    const lookOf = (level?: string) =>
      !level
        ? "solid"
        : view === ALL
          ? level === front
            ? "solid"
            : "faded"
          : level === view
            ? "solid"
            : "hidden";
    const order = [undefined, ...levels.map((l) => l.id)];
    let again: FabricObject | undefined;
    const add = (o: FabricObject, meta: Meta, faded: boolean) => {
      (o as unknown as { meta: Meta }).meta = meta;
      if (faded) o.set({ opacity: 0.35, selectable: false, evented: false });
      c.add(o);
      const p = pickedRef.current;
      if (p && p.what === meta.what && p.i === meta.i && !faded) again = o;
    };
    for (const level of order) {
      const look = lookOf(level);
      if (look === "hidden") continue;
      const faded = look === "faded";
      d.shapes.forEach((s, i) => {
        if (s.level !== level) return;
        const p = new Path(shapePath(s), {
          fill: FILL[s.kind],
          stroke: STROKE,
          strokeWidth: 1.5,
          strokeUniform: true,
          fillRule: "evenodd",
          objectCaching: false,
        });
        (p as unknown as { meta: Meta }).meta = { what: "shape", i, spec: s };
        p.controls = {
          ...controlsUtils.createObjectDefaultControls(),
          ...handleControls(p, () => c.requestRenderAll()),
        };
        p.setControlVisible("mtr", false);
        add(p, { what: "shape", i, spec: s }, faded);
      });
      (d.stamps ?? []).forEach((s, i) => {
        if (s.level !== level) return;
        const g = stampGroup(s);
        g.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false });
        add(g, { what: "stamp", i }, faded);
      });
      d.labels.forEach((l, i) => {
        if (l.level !== level) return;
        const t = new FabricText(l.text, {
          left: l.x,
          top: l.y,
          fontSize: 12,
          fill: "#f1ebe0",
          hasControls: false,
        });
        add(t, { what: "label", i }, faded);
      });
      d.pins.forEach((p, i) => {
        if (p.level !== level) return;
        const g = new Group(
          [
            new Circle({
              radius: 9,
              fill: KIND_COLOR[p.kind] ?? "#ccc",
              stroke: "#1f2330",
              strokeWidth: 1.5,
            }),
            new FabricText(pinLabel(byKey.get(thingKey(p.kind, p.id)), p.kind), {
              fontSize: 10,
              fontWeight: "bold",
              fill: "#1f2330",
            }),
          ],
          { left: p.at[0], top: p.at[1], hasControls: false },
        );
        add(g, { what: "pin", i }, faded);
      });
    }
    if (again) c.setActiveObject(again);
    c.requestRenderAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, view, front]);

  const btn = (on: boolean) => ({
    padding: "4px 10px",
    borderRadius: 8,
    border: "1px solid #888",
    background: on ? "#e2775c" : "#fff",
    color: on ? "#fff" : "#222",
  });
  (window as unknown as { spikeSave: () => MapDrawing }).spikeSave = () => d;
  const placeStamp = (stamp: StampName) => {
    const level = levelRef.current;
    set({
      ...d,
      stamps: [
        ...(d.stamps ?? []),
        { stamp, at: [d.width / 2, d.height / 2], ...(level ? { level } : {}) },
      ],
    });
  };
  const z = canvas.current?.viewportTransform ?? [1, 0, 0, 1, 0, 0];
  const pickedThing =
    picked?.what === "pin"
      ? byKey.get(thingKey(d.pins[picked.i]!.kind, d.pins[picked.i]!.id))
      : picked?.what === "stamp" && d.stamps![picked.i]?.link
        ? byKey.get(thingKey(d.stamps![picked.i]!.link!.kind, d.stamps![picked.i]!.link!.id))
        : undefined;
  return (
    <div style={{ position: "fixed", inset: 0, font: "13px system-ui" }}>
      <div style={{ display: "flex", gap: 6, padding: 8 }}>
        {levels.map((l) => (
          <button
            key={l.id}
            style={btn(view === l.id)}
            onClick={() => {
              setView(l.id);
              setFront(l.id);
            }}
          >
            {l.name}
          </button>
        ))}
        {levels.length > 0 && (
          <button style={btn(view === ALL)} onClick={() => setView(ALL)}>
            All floors
          </button>
        )}
        <button style={btn(false)} onClick={() => setH(undo)}>
          Undo
        </button>
        <button style={btn(false)} onClick={() => placeStamp("house")}>
          + House stamp
        </button>
        <span style={{ alignSelf: "center", opacity: 0.7 }}>Alt-drag pans, wheel zooms</span>
      </div>
      <canvas ref={el} />
      {hover && (
        <div
          style={{
            position: "fixed",
            left: hover.x * z[0] + z[4],
            top: hover.y * z[3] + z[5] + 50 - 30,
            background: "#000c",
            padding: "2px 6px",
            borderRadius: 4,
            pointerEvents: "none",
          }}
        >
          {hover.text}
        </div>
      )}
      <ThingPicker
        things={things}
        pinned={
          new Set([
            ...d.pins.map((p) => thingKey(p.kind, p.id)),
            ...(d.stamps ?? []).flatMap((s) => (s.link ? [thingKey(s.link.kind, s.link.id)] : [])),
          ])
        }
        armed={armed}
        onArm={setArmed}
        picked={pickedThing}
      />
    </div>
  );
}
