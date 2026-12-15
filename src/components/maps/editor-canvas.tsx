// The map editor's canvas on tldraw: a map's shapes, stamps, labels and pins as tldraw shapes, the
// tools that draw them, the floors shown, and the map read back from the canvas. tldraw's coordinates
// are the map's. Nothing here names a game: how a pin is drawn comes from the page, through context.
import { createContext, useContext, type ReactNode } from "react";
import {
  Ellipse2d,
  Polygon2d,
  Rectangle2d,
  SVGContainer,
  ShapeUtil,
  StateNode,
  T,
  Vec,
  atom,
  createShapeId,
  getIndices,
  useValue,
  type Editor,
  type TLHandle,
  type TLHandleDragInfo,
  type TLResizeInfo,
  type TLShape,
  type TLShapeId,
} from "tldraw";
import {
  bandCorners,
  polygonCorners,
  type MapDrawing,
  type MapLabel,
  type MapPin,
  type MapShape,
  type Point,
  type ShapeKind,
  type ShapeType,
  type LabelAnchor,
} from "@/lib/maps/shapes";
import {
  dragHandle,
  moveShape,
  shapeBounds,
  shapeFromDrag,
  shapeHandles,
  snapPoint,
} from "@/lib/maps/edit";
import { ALL_LEVELS, levelLook } from "@/lib/maps/levels";
import { STAMPS, type MapStamp, type StampLink, type StampName } from "@/lib/maps/stamps";
import { FADED_LABEL, FADED_SHAPE, MapLabelText, MapShapes, mapUnit } from "./MapLayers";

declare module "tldraw" {
  export interface TLGlobalShapePropsMap {
    "map-shape": { w: number; h: number; spec: MapShape };
    "map-stamp": { stamp: StampName; scale: number; link: StampLink | null };
    "map-pin": { kind: string; pid: string; num: boolean };
    "map-label": { text: string; anchor: LabelAnchor; w: number; h: number };
  }
}
export type ShapeS = TLShape<"map-shape">;
export type StampS = TLShape<"map-stamp">;
export type PinS = TLShape<"map-pin">;
export type LabelS = TLShape<"map-label">;
export type MapThing = ShapeS | StampS | PinS | LabelS;
export const isMapThing = (s: TLShape): s is MapThing =>
  s.type === "map-shape" ||
  s.type === "map-stamp" ||
  s.type === "map-pin" ||
  s.type === "map-label";

// ─── what the editor is showing and making (one editor on the page) ──────────────────────────────

/** The floor shown (a level's id, or every level), and which is in front when all are. */
export const view$ = atom("map view", ALL_LEVELS as string);
export const front$ = atom("map front", "" as string);
/** The map's levels, lowest first: a thing on no level is on every one. */
export const levels$ = atom("map levels", [] as { id: string; name: string }[]);
/** The map's width, which sets the size pins and labels are drawn at. */
export const width$ = atom("map width", 820);
export const height$ = atom("map height", 540);
/** The kind of shape the drawing tools make. */
export const kind$ = atom("map kind", "floor" as ShapeKind);
/** What the pin tool pins next, and what the stamp tool stamps. */
export const armedPin$ = atom("armed pin", null as { kind: string; id: string | number } | null);
export const armedStamp$ = atom(
  "armed stamp",
  null as { stamp: StampName; link?: StampLink } | null,
);

/** The level new things go on: the one shown, or the one in front of all of them. */
export const currentLevel = () => (view$.get() === ALL_LEVELS ? front$.get() : view$.get());
const levelOf = (s: TLShape) => (s.meta as { level?: string }).level || undefined;
const levelMeta = (level?: string) => (level ? { level } : {});

/** How a thing on a level looks with the floors shown now. */
export function lookOf(s: TLShape) {
  if (levels$.get().length < 2) return "solid";
  return levelLook(levelOf(s), view$.get(), front$.get());
}

/** The editor's own hiding: things on a floor not shown. */
export const shapeVisibility = (s: TLShape) => (lookOf(s) === "hidden" ? "hidden" : "inherit");

/**
 * Things on a faded floor can't be picked: they are locked while all floors are shown, without
 * touching the undo history, and unlocked again when their floor is.
 */
export function lockFaded(editor: Editor) {
  const changes = editor
    .getCurrentPageShapes()
    .filter(isMapThing)
    .flatMap((s) => {
      const locked = lookOf(s) === "faded";
      return s.isLocked === locked ? [] : [{ id: s.id, type: s.type, isLocked: locked }];
    });
  if (changes.length)
    editor.run(() => editor.updateShapes(changes), { history: "ignore", ignoreShapeLock: true });
}

// ─── how pins are drawn, given by the page ────────────────────────────────────────────────────────

export type CanvasLook = {
  /** A pin's mark, drawn round (0, 0) at the size of a map 820 wide. */
  renderPin: (pin: MapPin) => ReactNode;
  /** A thing's name, shown when its pin or stamp is pointed at. */
  nameOf: (kind: string, id: string | number) => string | undefined;
};
export const CanvasLookContext = createContext<CanvasLook>({
  renderPin: () => null,
  nameOf: () => undefined,
});

/** A pin is this many units round on a map 820 wide. */
const PIN_R = 16;

// ─── the shapes ───────────────────────────────────────────────────────────────────────────────────

/** A shape in its box's frame: the box's corner, and the shape moved there from the origin. */
function framed(s: MapShape) {
  const b = shapeBounds(s);
  return { x: b.x, y: b.y, props: { w: b.w, h: b.h, spec: moveShape(s, -b.x, -b.y) } };
}

/** A shape whose spec changed in its frame, moved so that its box starts at the frame's origin again. */
function reframed(shape: ShapeS, spec: MapShape) {
  const f = framed(spec);
  return {
    id: shape.id,
    type: "map-shape" as const,
    x: shape.x + f.x,
    y: shape.y + f.y,
    props: f.props,
  };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** A shape in its box's frame scaled by sx, sy from the box's corner. */
function scaled(s: MapShape, sx: number, sy: number): MapShape {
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

const outline = (pts: Point[]) =>
  new Polygon2d({ points: pts.map(([x, y]) => new Vec(x, y)), isFilled: true });

export class MapShapeUtil extends ShapeUtil<ShapeS> {
  static override type = "map-shape" as const;
  static override props = { w: T.number, h: T.number, spec: T.any };
  getDefaultProps(): ShapeS["props"] {
    return framed({ type: "rect", kind: "floor", x: 0, y: 0, w: 40, h: 40, r: 6 }).props;
  }
  override canResize = () => true;
  override hideRotateHandle = () => true;
  getGeometry(shape: ShapeS) {
    const s = shape.props.spec;
    if (s.type === "poly" && s.points.length > 2) return outline(s.points);
    if (s.type === "polygon") return outline(polygonCorners(s));
    if (s.type === "band") return outline(bandCorners(s));
    if (s.type === "circle" || s.type === "ellipse")
      return new Ellipse2d({
        width: Math.max(1, shape.props.w),
        height: Math.max(1, shape.props.h),
        isFilled: true,
      });
    return new Rectangle2d({
      width: Math.max(1, shape.props.w),
      height: Math.max(1, shape.props.h),
      isFilled: true,
    });
  }
  component(shape: ShapeS) {
    const look = useValue("look", () => lookOf(shape), [shape]);
    return (
      <SVGContainer className={look === "faded" ? FADED_SHAPE : undefined}>
        <MapShapes shapes={[shape.props.spec]} />
      </SVGContainer>
    );
  }
  getIndicatorPath(shape: ShapeS) {
    const p = new Path2D();
    p.rect(0, 0, shape.props.w, shape.props.h);
    return p;
  }
  override getHandles(shape: ShapeS): TLHandle[] {
    const hs = shapeHandles(shape.props.spec);
    const idx = getIndices(hs.length);
    return hs.map((h, i) => ({ id: h.id, type: "vertex", index: idx[i]!, x: h.at[0], y: h.at[1] }));
  }
  override onHandleDrag(shape: ShapeS, { handle }: TLHandleDragInfo<ShapeS>) {
    return reframed(shape, dragHandle(shape.props.spec, handle.id, [handle.x, handle.y]));
  }
  override onResize(shape: ShapeS, info: TLResizeInfo<ShapeS>) {
    const f = framed(scaled(info.initialShape.props.spec, info.scaleX, info.scaleY));
    return { x: info.newPoint.x + f.x, y: info.newPoint.y + f.y, props: f.props };
  }
}

const stampSize = (name: StampName, scale: number) => {
  const d = STAMPS[name] ?? STAMPS.marker;
  return { w: d.w * scale, h: d.h * scale };
};

export class MapStampUtil extends ShapeUtil<StampS> {
  static override type = "map-stamp" as const;
  static override props = { stamp: T.string, scale: T.number, link: T.any };
  getDefaultProps(): StampS["props"] {
    return { stamp: "marker", scale: 1, link: null };
  }
  override canResize = () => true;
  override isAspectRatioLocked = () => true;
  getGeometry(shape: StampS) {
    const { w, h } = stampSize(shape.props.stamp, shape.props.scale);
    return new Rectangle2d({ width: w, height: h, isFilled: true });
  }
  component(shape: StampS) {
    const look = useValue("look", () => lookOf(shape), [shape]);
    const { nameOf } = useContext(CanvasLookContext);
    const { w, h } = stampSize(shape.props.stamp, shape.props.scale);
    const link = shape.props.link;
    return (
      <SVGContainer className={look === "faded" ? FADED_SHAPE : undefined}>
        {link && <title>{nameOf(link.kind, link.id) ?? String(link.id)}</title>}
        <g transform={`translate(${w / 2} ${h / 2}) scale(${shape.props.scale})`}>
          <MapShapes shapes={(STAMPS[shape.props.stamp] ?? STAMPS.marker).shapes} />
        </g>
        {link && (
          // A linked stamp is marked by a dot in its corner.
          <circle cx={w} cy={0} r={3} className="fill-primary stroke-background" strokeWidth={1} />
        )}
      </SVGContainer>
    );
  }
  getIndicatorPath(shape: StampS) {
    const { w, h } = stampSize(shape.props.stamp, shape.props.scale);
    const p = new Path2D();
    p.rect(0, 0, w, h);
    return p;
  }
  override onResize(shape: StampS, info: TLResizeInfo<StampS>) {
    return {
      x: info.newPoint.x,
      y: info.newPoint.y,
      props: { scale: r1(info.initialShape.props.scale * Math.abs(info.scaleX) * 100) / 100 },
    };
  }
}

export class MapPinUtil extends ShapeUtil<PinS> {
  static override type = "map-pin" as const;
  static override props = { kind: T.string, pid: T.string, num: T.boolean };
  getDefaultProps(): PinS["props"] {
    return { kind: "", pid: "", num: false };
  }
  override canResize = () => false;
  override hideRotateHandle = () => true;
  override hideSelectionBoundsFg = () => true;
  getGeometry() {
    const d = 2 * PIN_R * mapUnit(width$.get());
    return new Ellipse2d({ width: d, height: d, isFilled: true });
  }
  component(shape: PinS) {
    const look = useValue("look", () => lookOf(shape), [shape]);
    const u = useValue("unit", () => mapUnit(width$.get()), []);
    const { renderPin, nameOf } = useContext(CanvasLookContext);
    const pin = pinOf(shape);
    return (
      <SVGContainer style={{ opacity: look === "faded" ? 0.45 : 1 }}>
        <title>{nameOf(pin.kind, pin.id) ?? String(pin.id)}</title>
        <g transform={`translate(${PIN_R * u} ${PIN_R * u}) scale(${u})`}>{renderPin(pin)}</g>
      </SVGContainer>
    );
  }
  getIndicatorPath() {
    const r = PIN_R * mapUnit(width$.get());
    const p = new Path2D();
    p.arc(r, r, r, 0, Math.PI * 2);
    return p;
  }
}

/** A label's box, worked out from its text (in units of the map's width). */
function labelBox(text: string) {
  const u = mapUnit(width$.get());
  return { w: Math.max(12, text.length * 8.6 * u + 8 * u), h: 22 * u };
}
const anchorX = (anchor: LabelAnchor, w: number) =>
  anchor === "start" ? 0 : anchor === "end" ? w : w / 2;

export class MapLabelUtil extends ShapeUtil<LabelS> {
  static override type = "map-label" as const;
  static override props = { text: T.string, anchor: T.string, w: T.number, h: T.number };
  getDefaultProps(): LabelS["props"] {
    return { text: "Label", anchor: "middle", ...labelBox("Label") };
  }
  override canResize = () => false;
  override hideRotateHandle = () => true;
  getGeometry(shape: LabelS) {
    return new Rectangle2d({ width: shape.props.w, height: shape.props.h, isFilled: true });
  }
  component(shape: LabelS) {
    const look = useValue("look", () => lookOf(shape), [shape]);
    const u = useValue("unit", () => mapUnit(width$.get()), []);
    const { text, anchor, w, h } = shape.props;
    return (
      <SVGContainer className={look === "faded" ? FADED_LABEL : undefined}>
        <MapLabelText label={{ text, anchor, x: anchorX(anchor, w), y: h / 2 }} unit={u} />
      </SVGContainer>
    );
  }
  getIndicatorPath(shape: LabelS) {
    const p = new Path2D();
    p.rect(0, 0, shape.props.w, shape.props.h);
    return p;
  }
}

export const SHAPE_UTILS = [MapShapeUtil, MapStampUtil, MapPinUtil, MapLabelUtil];

// ─── from a map to the canvas and back ────────────────────────────────────────────────────────────

const pinOf = (s: PinS): MapPin => ({
  kind: s.props.kind,
  id: s.props.num ? Number(s.props.pid) : s.props.pid,
  at: [0, 0],
});

const rotate = ([x, y]: Point, a: number): Point => [
  x * Math.cos(a) - y * Math.sin(a),
  x * Math.sin(a) + y * Math.cos(a),
];

type NewShape = Parameters<Editor["createShapes"]>[0][number];

export function shapeRecord(s: MapShape): NewShape {
  const { level, ...spec } = s;
  const f = framed(spec as MapShape);
  return {
    id: createShapeId(),
    type: "map-shape",
    x: f.x,
    y: f.y,
    meta: levelMeta(level),
    props: f.props,
  };
}

export function stampRecord(s: MapStamp): NewShape {
  const scale = s.scale ?? 1;
  const { w, h } = stampSize(s.stamp, scale);
  const a = ((s.rotate ?? 0) * Math.PI) / 180;
  // tldraw turns a shape round its corner; a stamp is placed by its middle.
  const [ox, oy] = rotate([w / 2, h / 2], a);
  return {
    id: createShapeId(),
    type: "map-stamp",
    x: s.at[0] - ox,
    y: s.at[1] - oy,
    rotation: a,
    meta: levelMeta(s.level),
    props: { stamp: s.stamp, scale, link: s.link ?? null },
  };
}

export function pinRecord(p: MapPin): NewShape {
  const r = PIN_R * mapUnit(width$.get());
  return {
    id: createShapeId(),
    type: "map-pin",
    x: p.at[0] - r,
    y: p.at[1] - r,
    meta: levelMeta(p.level),
    props: { kind: p.kind, pid: String(p.id), num: typeof p.id === "number" },
  };
}

export function labelRecord(l: MapLabel): NewShape {
  const anchor = l.anchor ?? "middle";
  const box = labelBox(l.text);
  return {
    id: createShapeId(),
    type: "map-label",
    x: l.x - anchorX(anchor, box.w),
    y: l.y - box.h / 2,
    meta: levelMeta(l.level),
    props: { text: l.text, anchor, ...box },
  };
}

/** The canvas set to a map: everything of the map's own replaced (a picture to trace stays). */
export function loadMap(editor: Editor, map: MapDrawing) {
  width$.set(map.width);
  height$.set(map.height);
  levels$.set(map.levels ?? []);
  const first = map.levels?.[0]?.id ?? "";
  front$.set(first);
  view$.set(first || ALL_LEVELS);
  editor.run(
    () => {
      editor.deleteShapes(
        editor
          .getCurrentPageShapes()
          .filter(isMapThing)
          .map((s) => s.id),
      );
      editor.createShapes([
        ...map.shapes.map(shapeRecord),
        ...(map.stamps ?? []).map(stampRecord),
        ...map.labels.map(labelRecord),
        ...map.pins.map(pinRecord),
      ]);
    },
    { history: "ignore" },
  );
  editor.clearHistory();
}

/** The map as drawn on the canvas, in the canvas's drawing order. */
export function readMap(
  editor: Editor,
  base: Pick<MapDrawing, "width" | "height" | "levels">,
): MapDrawing {
  const all = editor.getCurrentPageShapesSorted();
  const level = (s: TLShape) => levelMeta(levelOf(s));
  const r = PIN_R * mapUnit(base.width);
  const stamps = all.filter((s): s is StampS => s.type === "map-stamp").map(stampOf);
  return {
    width: base.width,
    height: base.height,
    ...(base.levels?.length ? { levels: base.levels } : {}),
    shapes: all
      .filter((s): s is ShapeS => s.type === "map-shape")
      .map((s) => ({ ...moveShape(s.props.spec, s.x, s.y), ...level(s) }) as MapShape),
    ...(stamps.length ? { stamps } : {}),
    labels: all
      .filter((s): s is LabelS => s.type === "map-label")
      .map((s) => ({
        text: s.props.text,
        x: r1(s.x + anchorX(s.props.anchor, s.props.w)),
        y: r1(s.y + s.props.h / 2),
        ...(s.props.anchor !== "middle" ? { anchor: s.props.anchor } : {}),
        ...level(s),
      })),
    pins: all
      .filter((s): s is PinS => s.type === "map-pin")
      .map((s) => ({ ...pinOf(s), at: [r1(s.x + r), r1(s.y + r)] as Point, ...level(s) })),
  };
}

/** A pin's spot on the canvas. */
export const pinAt = (s: PinS): Point => {
  const r = PIN_R * mapUnit(width$.get());
  return [s.x + r, s.y + r];
};

/** A thing moved to another level (or to every one). */
export const setLevel = (editor: Editor, s: MapThing, level: string | undefined) =>
  editor.updateShape({ id: s.id, type: s.type, meta: { ...s.meta, level: level ?? "" } });

// ─── the tools ────────────────────────────────────────────────────────────────────────────────────

function pagePoint(editor: Editor): Point {
  const p = editor.inputs.currentPagePoint;
  const grid = editor.getInstanceState().isGridMode ? editor.getDocumentSettings().gridSize : 0;
  return snapPoint([p.x, p.y], grid);
}

/** A tool that draws a shape of one type: dragged out from where the pointer goes down. */
function drawTool(type: ShapeType) {
  return class extends StateNode {
    static override id = `draw-${type}`;
    private from: Point | null = null;
    private shape: TLShapeId | null = null;
    override onEnter() {
      this.editor.setCursor({ type: "cross", rotation: 0 });
    }
    override onPointerDown() {
      this.editor.markHistoryStoppingPoint(`draw ${type}`);
      this.from = pagePoint(this.editor);
      const rec = shapeRecord({
        ...shapeFromDrag(type, kind$.get(), this.from, this.from),
        level: currentLevel() || undefined,
      });
      this.shape = rec.id as TLShapeId;
      this.editor.createShape(rec);
    }
    override onPointerMove() {
      if (!this.from || !this.shape || !this.editor.inputs.isDragging) return;
      const f = framed(shapeFromDrag(type, kind$.get(), this.from, pagePoint(this.editor)));
      this.editor.updateShape({
        id: this.shape,
        type: "map-shape",
        x: f.x,
        y: f.y,
        props: f.props,
      });
    }
    override onPointerUp() {
      const id = this.shape;
      this.from = this.shape = null;
      this.editor.setCurrentTool("select");
      if (id) this.editor.select(id);
    }
    override onCancel() {
      this.editor.setCurrentTool("select");
    }
  };
}
export const DRAW_TOOLS = (
  ["rect", "circle", "ellipse", "polygon", "ring", "arch", "band", "poly"] as const
).map(drawTool);

/** Places a thing where the map is clicked, then goes back to selecting. */
abstract class PlaceTool extends StateNode {
  abstract place(at: Point, level: string | undefined): NewShape | null;
  override onEnter() {
    this.editor.setCursor({ type: "cross", rotation: 0 });
  }
  override onPointerDown() {
    const rec = this.place(pagePoint(this.editor), currentLevel() || undefined);
    this.editor.setCurrentTool("select");
    if (!rec) return;
    this.editor.markHistoryStoppingPoint("place");
    this.editor.createShape(rec);
    this.editor.select(rec.id as TLShapeId);
  }
  override onCancel() {
    this.editor.setCurrentTool("select");
  }
}

export class PinTool extends PlaceTool {
  static override id = "pin";
  place(at: Point, level?: string) {
    const t = armedPin$.get();
    armedPin$.set(null);
    return t ? pinRecord({ kind: t.kind, id: t.id, at, level }) : null;
  }
}

export class StampTool extends PlaceTool {
  static override id = "stamp";
  place(at: Point, level?: string) {
    const t = armedStamp$.get();
    armedStamp$.set(null);
    return t
      ? stampRecord({ stamp: t.stamp, at, level, ...(t.link ? { link: t.link } : {}) })
      : null;
  }
}

export class LabelTool extends PlaceTool {
  static override id = "label";
  label = "Label";
  place(at: Point, level?: string) {
    return labelRecord({ text: this.label, x: at[0], y: at[1], level });
  }
}

export const TOOLS = [...DRAW_TOOLS, PinTool, StampTool, LabelTool];

/** A label's text changed, its box worked out again round the same anchor point. */
export function setLabelText(editor: Editor, s: LabelS, text: string) {
  const box = labelBox(text);
  const ax = s.x + anchorX(s.props.anchor, s.props.w);
  const ay = s.y + s.props.h / 2;
  editor.updateShape({
    id: s.id,
    type: "map-label",
    x: ax - anchorX(s.props.anchor, box.w),
    y: ay - box.h / 2,
    props: { text, ...box },
  });
}

/** A label's anchor changed, the label staying where it reads from. */
export function setLabelAnchor(editor: Editor, s: LabelS, anchor: LabelAnchor) {
  editor.markHistoryStoppingPoint("edit");
  const ax = s.x + anchorX(s.props.anchor, s.props.w);
  editor.updateShape({
    id: s.id,
    type: "map-label",
    x: ax - anchorX(anchor, s.props.w),
    props: { anchor },
  });
}

/** A shape's spec where it is on the map. */
export const specOf = (s: ShapeS): MapShape => moveShape(s.props.spec, s.x, s.y);

/** A shape set to a spec placed on the map. */
export function setSpec(editor: Editor, s: ShapeS, spec: MapShape) {
  editor.markHistoryStoppingPoint("edit");
  const { level: _, ...rest } = spec;
  const f = framed(rest as MapShape);
  editor.updateShape({ id: s.id, type: "map-shape", x: f.x, y: f.y, props: f.props });
}

/** A stamp as placed on the map. */
export function stampOf(s: StampS): MapStamp {
  const { w, h } = stampSize(s.props.stamp, s.props.scale);
  const [ox, oy] = rotate([w / 2, h / 2], s.rotation);
  const deg = r1(((((s.rotation * 180) / Math.PI) % 360) + 360) % 360);
  return {
    stamp: s.props.stamp,
    at: [r1(s.x + ox), r1(s.y + oy)],
    ...(deg ? { rotate: deg } : {}),
    ...(s.props.scale !== 1 ? { scale: s.props.scale } : {}),
    ...levelMeta(levelOf(s)),
    ...(s.props.link ? { link: s.props.link } : {}),
  };
}

/** A stamp set to a placing (its drawing, middle, turn, size and link). */
export function setStamp(editor: Editor, s: StampS, next: MapStamp) {
  editor.markHistoryStoppingPoint("edit");
  const { id: _, meta: __, ...rec } = stampRecord(next) as StampS;
  editor.updateShape({ ...rec, id: s.id, type: "map-stamp" });
}

/** The level a thing is on. */
export const thingLevel = (s: TLShape) => levelOf(s);
