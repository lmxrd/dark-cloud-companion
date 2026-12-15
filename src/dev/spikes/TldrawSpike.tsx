// Trial: the map editor on tldraw. Our shapes are one custom shape type (`map`) holding the spec, our
// own handle code drives its handles; pins and labels are shapes of their own; floors are a level in
// each shape's meta, hidden or faded by getShapeVisibility and the shape's own component.
import { useState } from "react";
import {
  Tldraw,
  ShapeUtil,
  SVGContainer,
  Rectangle2d,
  Polygon2d,
  Ellipse2d,
  Vec,
  T,
  atom,
  useValue,
  useEditor,
  getIndices,
  createShapeId,
  type TLShape,
  type TLHandle,
  type TLResizeInfo,
  type TLHandleDragInfo,
  type Editor,
  StateNode,
} from "tldraw";
import { ThingPicker } from "./ThingPicker";
import "tldraw/tldraw.css";
import type { MapDrawing, MapShape, Point } from "@/lib/maps/shapes";
import { shapePath, polygonCorners, bandCorners } from "@/lib/maps/shapes";
import { dragHandle, shapeBounds, shapeHandles } from "@/lib/maps/edit";
import { mapSource } from "@/lib/maps/export";
import {
  FILL,
  KIND_COLOR,
  STROKE,
  fromLocal,
  pinLabel,
  scaleShape,
  thingKey,
  toLocal,
  type SpikeProps,
  type SpikeThing,
} from "./common";

declare module "tldraw" {
  export interface TLGlobalShapePropsMap {
    map: { w: number; h: number; spec: MapShape };
    mappin: { kind: string; pid: string; label: string };
    maplabel: { text: string };
  }
}
type MapS = TLShape<"map">;
type PinS = TLShape<"mappin">;
type LabelS = TLShape<"maplabel">;

const ALL = "*";
const view$ = atom("view", ALL as string);
const front$ = atom("front", "" as string);
/** The thing the pin tool pins next. */
const armed$ = atom("armed", null as SpikeThing | null);
/** The town's things by thingKey. */
const things = new Map<string, SpikeThing>();
const currentLevel = () => (view$.get() === ALL ? front$.get() : view$.get());

/** A click on the map pins the armed thing there, on the level shown, then goes back to selecting. */
class PinTool extends StateNode {
  static override id = "pin";
  override onPointerDown() {
    const t = armed$.get();
    if (!t) return this.editor.setCurrentTool("select");
    const p = this.editor.inputs.currentPagePoint;
    const level = currentLevel();
    const id = createShapeId();
    this.editor.createShape({
      id,
      type: "mappin",
      x: Math.round(p.x) - PIN,
      y: Math.round(p.y) - PIN,
      meta: level ? { level } : {},
      props: { kind: t.kind, pid: String(t.id), label: pinLabel(t, t.kind) },
    });
    armed$.set(null);
    this.editor.setCurrentTool("select");
    this.editor.select(id);
  }
}

const levelOf = (s: TLShape) => (s.meta as { level?: string }).level;
function look(s: TLShape): "solid" | "faded" | "hidden" {
  const level = levelOf(s);
  const view = view$.get();
  if (!level) return "solid";
  if (view === ALL) return level === front$.get() ? "solid" : "faded";
  return level === view ? "solid" : "hidden";
}

class MapShapeUtil extends ShapeUtil<MapS> {
  static override type = "map" as const;
  static override props = { w: T.number, h: T.number, spec: T.any };
  getDefaultProps(): MapS["props"] {
    return { w: 40, h: 40, spec: { type: "rect", kind: "floor", x: 0, y: 0, w: 40, h: 40, r: 6 } };
  }
  override canResize = () => true;
  override hideRotateHandle = () => true;
  getGeometry(shape: MapS) {
    const s = shape.props.spec;
    const pts = (p: Point[]) =>
      new Polygon2d({ points: p.map(([x, y]) => new Vec(x, y)), isFilled: true });
    if (s.type === "poly") return pts(s.points);
    if (s.type === "polygon") return pts(polygonCorners(s));
    if (s.type === "band") return pts(bandCorners(s));
    if (s.type === "ellipse" || s.type === "circle")
      return new Ellipse2d({ width: shape.props.w, height: shape.props.h, isFilled: true });
    return new Rectangle2d({ width: shape.props.w, height: shape.props.h, isFilled: true });
  }
  component(shape: MapS) {
    const l = useValue("look", () => look(shape), [shape]);
    const s = shape.props.spec;
    return (
      <SVGContainer>
        <path
          d={shapePath(s)}
          fill={FILL[s.kind]}
          fillOpacity={l === "faded" ? 0.18 : 1}
          stroke={STROKE}
          strokeOpacity={l === "faded" ? 0.6 : 0.5}
          strokeDasharray={l === "faded" ? "5 4" : undefined}
          strokeWidth={1.5}
          fillRule="evenodd"
        />
      </SVGContainer>
    );
  }
  getIndicatorPath(shape: MapS) {
    return new Path2D(shapePath(shape.props.spec));
  }
  override getHandles(shape: MapS): TLHandle[] {
    const hs = shapeHandles(shape.props.spec);
    const idx = getIndices(hs.length);
    return hs.map((h, i) => ({ id: h.id, type: "vertex", index: idx[i]!, x: h.at[0], y: h.at[1] }));
  }
  override onHandleDrag(shape: MapS, { handle }: TLHandleDragInfo<MapS>) {
    return relocate(shape, dragHandle(shape.props.spec, handle.id, [handle.x, handle.y]));
  }
  override onResize(shape: MapS, info: TLResizeInfo<MapS>) {
    const spec = scaleShape(info.initialShape.props.spec, info.scaleX, info.scaleY);
    const b = shapeBounds(spec);
    return {
      x: info.newPoint.x + b.x,
      y: info.newPoint.y + b.y,
      props: { spec: fromLocal(spec, -b.x, -b.y), w: b.w, h: b.h },
    };
  }
}

/** A shape whose spec changed in its own frame, moved so its box starts at its frame's origin again. */
function relocate(shape: MapS, spec: MapShape) {
  const b = shapeBounds(spec);
  return {
    id: shape.id,
    type: "map" as const,
    x: shape.x + b.x,
    y: shape.y + b.y,
    props: { spec: fromLocal(spec, -b.x, -b.y), w: b.w, h: b.h },
  };
}

const PIN = 9;
class PinUtil extends ShapeUtil<PinS> {
  static override type = "mappin" as const;
  static override props = { kind: T.string, pid: T.string, label: T.string };
  getDefaultProps(): PinS["props"] {
    return { kind: "pickup", pid: "", label: "" };
  }
  override canResize = () => false;
  override hideRotateHandle = () => true;
  override hideSelectionBoundsFg = () => true;
  getGeometry() {
    return new Ellipse2d({ width: PIN * 2, height: PIN * 2, isFilled: true });
  }
  component(shape: PinS) {
    const l = useValue("look", () => look(shape), [shape]);
    return (
      <SVGContainer style={{ opacity: l === "faded" ? 0.45 : 1 }}>
        <title>
          {things.get(thingKey(shape.props.kind, shape.props.pid))?.name ?? shape.props.pid}
        </title>
        <circle
          cx={PIN}
          cy={PIN}
          r={PIN}
          fill={KIND_COLOR[shape.props.kind] ?? "#ccc"}
          stroke="#1f2330"
          strokeWidth={1.5}
        />
        <text x={PIN} y={PIN + 4} textAnchor="middle" fontSize={10} fontWeight={700} fill="#1f2330">
          {shape.props.label}
        </text>
      </SVGContainer>
    );
  }
  getIndicatorPath() {
    const p = new Path2D();
    p.arc(PIN, PIN, PIN, 0, Math.PI * 2);
    return p;
  }
}

class LabelUtil extends ShapeUtil<LabelS> {
  static override type = "maplabel" as const;
  static override props = { text: T.string };
  getDefaultProps(): LabelS["props"] {
    return { text: "Label" };
  }
  override canResize = () => false;
  override hideRotateHandle = () => true;
  getGeometry(shape: LabelS) {
    return new Rectangle2d({ width: shape.props.text.length * 7 + 4, height: 16, isFilled: true });
  }
  component(shape: LabelS) {
    const l = useValue("look", () => look(shape), [shape]);
    return (
      <SVGContainer style={{ opacity: l === "faded" ? 0.4 : 1 }}>
        <text x={2} y={12} fontSize={12} fill="#f1ebe0">
          {shape.props.text}
        </text>
      </SVGContainer>
    );
  }
  getIndicatorPath(shape: LabelS) {
    const p = new Path2D();
    p.rect(0, 0, shape.props.text.length * 7 + 4, 16);
    return p;
  }
}

function load(editor: Editor, map: MapDrawing, names: Map<string, string>) {
  const meta = (level?: string) => (level ? { level } : {});
  editor.createShapes([
    ...map.shapes.map((s) => {
      const { x, y, w, h, local } = toLocal(s);
      return {
        id: createShapeId(),
        type: "map" as const,
        x,
        y,
        meta: meta(s.level),
        props: { w, h, spec: local },
      };
    }),
    ...map.labels.map((l) => ({
      id: createShapeId(),
      type: "maplabel" as const,
      x: l.x - 20,
      y: l.y - 12,
      meta: meta(l.level),
      props: { text: l.text },
    })),
    ...map.pins.map((p) => ({
      id: createShapeId(),
      type: "mappin" as const,
      x: p.at[0] - PIN,
      y: p.at[1] - PIN,
      meta: meta(p.level),
      props: { kind: p.kind, pid: String(p.id), label: names.get(thingKey(p.kind, p.id)) ?? "?" },
    })),
  ]);
  editor.updateInstanceState({ isGridMode: true });
  editor.updateDocumentSettings({ gridSize: 12 });
  editor.zoomToFit();
}

/** The drawing back from the editor's shapes, in their order on the page. */
function save(editor: Editor, map: MapDrawing): MapDrawing {
  const all = editor.getCurrentPageShapesSorted();
  const level = (s: TLShape) => (levelOf(s) ? { level: levelOf(s)! } : {});
  return {
    width: map.width,
    height: map.height,
    levels: map.levels,
    shapes: all
      .filter((s): s is MapS => s.type === "map")
      .map((s) => ({ ...fromLocal(s.props.spec, s.x, s.y), ...level(s) }) as MapShape),
    labels: all
      .filter((s): s is LabelS => s.type === "maplabel")
      .map((s) => ({
        text: s.props.text,
        x: Math.round(s.x + 20),
        y: Math.round(s.y + 12),
        ...level(s),
      })),
    pins: all
      .filter((s): s is PinS => s.type === "mappin")
      .map((s) => {
        const id = Number(s.props.pid);
        return {
          kind: s.props.kind,
          id: Number.isNaN(id) ? s.props.pid : id,
          at: [Math.round(s.x + PIN), Math.round(s.y + PIN)] as Point,
          ...level(s),
        };
      }),
  };
}

function Floors({ map }: { map: MapDrawing }) {
  const editor = useEditor();
  const view = useValue("view", () => view$.get(), []);
  const front = useValue("front", () => front$.get(), []);
  const [out, setOut] = useState("");
  const btn = (on: boolean) => ({
    padding: "4px 10px",
    borderRadius: 8,
    border: "1px solid #888",
    background: on ? "#e2775c" : "#fff",
    color: on ? "#fff" : "#222",
    cursor: "pointer",
  });
  const add = (spec: MapShape) => {
    if (!editor) return;
    const c = editor.getViewportPageBounds().center;
    const { w, h, local } = toLocal(spec);
    const level = view === ALL ? front : view;
    editor.createShape({
      id: createShapeId(),
      type: "map",
      x: c.x - w / 2,
      y: c.y - h / 2,
      meta: level ? { level } : {},
      props: { w, h, spec: local },
    });
  };
  return (
    <div
      style={{
        pointerEvents: "all",
        display: "flex",
        gap: 6,
        padding: 8,
        flexWrap: "wrap",
        alignItems: "center",
        font: "13px system-ui",
      }}
    >
      {(map.levels ?? []).map((l) => (
        <button
          key={l.id}
          style={btn(view === l.id)}
          onClick={() => (view$.set(l.id), front$.set(l.id))}
        >
          {l.name}
        </button>
      ))}
      <button style={btn(view === ALL)} onClick={() => view$.set(ALL)}>
        All floors
      </button>
      <span style={{ width: 12 }} />
      <button
        style={btn(false)}
        onClick={() =>
          add({ type: "ring", kind: "floor", cx: 0, cy: 0, rx: 60, ry: 50, hx: 30, hy: 25 })
        }
      >
        + Ring
      </button>
      <button
        style={btn(false)}
        onClick={() =>
          add({ type: "arch", kind: "walkway", cx: 0, cy: 0, rx: 60, ry: 50, w: 20, legs: 40 })
        }
      >
        + Arch
      </button>
      <button
        style={btn(false)}
        onClick={() => add({ type: "band", kind: "walkway", x1: 0, y1: 0, x2: 120, y2: 40, w: 16 })}
      >
        + Band
      </button>
      <button
        style={btn(false)}
        onClick={() => {
          if (!editor) return;
          const d = save(editor, map);
          setOut(mapSource(d, { name: "gundoradaWorkshop", from: "./shapes", type: "TownMap" }));
        }}
      >
        Export
      </button>
      {out && (
        <textarea
          readOnly
          value={out}
          style={{
            position: "fixed",
            right: 8,
            top: 56,
            width: 420,
            height: "70vh",
            font: "11px monospace",
          }}
          onDoubleClick={() => setOut("")}
        />
      )}
    </div>
  );
}

/** The picker beside the map: arms the pin tool, and names the thing of the pin picked. */
function Picker({ list }: { list: SpikeThing[] }) {
  const editor = useEditor();
  const armed = useValue("armed", () => armed$.get(), []);
  const pinned = useValue(
    "pinned",
    () =>
      new Set(
        editor
          .getCurrentPageShapes()
          .filter((s): s is PinS => s.type === "mappin")
          .map((s) => thingKey(s.props.kind, s.props.pid)),
      ),
    [editor],
  );
  const picked = useValue(
    "picked",
    () => {
      const s = editor.getOnlySelectedShape();
      return s?.type === "mappin"
        ? things.get(thingKey((s as PinS).props.kind, (s as PinS).props.pid))
        : undefined;
    },
    [editor],
  );
  return (
    <div style={{ pointerEvents: "all" }} onPointerDown={(e) => e.stopPropagation()}>
      <ThingPicker
        things={list}
        pinned={pinned}
        armed={armed}
        picked={picked}
        onArm={(t) => {
          armed$.set(t);
          editor.setCurrentTool(t ? "pin" : "select");
        }}
      />
    </div>
  );
}

export function TldrawSpike({ map, things: list }: SpikeProps) {
  const [components] = useState(() => ({
    TopPanel: () => <Floors map={map} />,
    InFrontOfTheCanvas: () => <Picker list={list} />,
  }));
  for (const t of list) things.set(thingKey(t.kind, t.id), t);
  const names = new Map(list.map((t) => [thingKey(t.kind, t.id), pinLabel(t, t.kind)]));
  if (!front$.get()) front$.set(map.levels?.[0]?.id ?? "");
  if (view$.get() === ALL && map.levels?.length) view$.set(map.levels[0]!.id);
  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <Tldraw
        shapeUtils={[MapShapeUtil, PinUtil, LabelUtil]}
        tools={[PinTool]}
        getShapeVisibility={(s) => (look(s) === "hidden" ? "hidden" : "inherit")}
        components={components}
        onMount={(e) => {
          (window as unknown as { editor: Editor }).editor = e;
          load(e, map, names);
          (window as unknown as { spikeMap: MapDrawing }).spikeMap = map;
          (window as unknown as { spikeSave: () => MapDrawing }).spikeSave = () => save(e, map);
        }}
      />
    </div>
  );
}
