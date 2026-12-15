// The map editor: draws a map's shapes, labels and pins over a picture to trace (kept in the browser's
// memory only, never saved), and writes the map as a module of shape helper calls. Nothing here names
// a game: what pins can be, the things they can be the spots of, the maps to start from and how pins
// are drawn are given by the page.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import {
  dragHandle,
  moveItem,
  moveShape,
  shapeFromDrag,
  shapeHandles,
  snap,
  snapPoint,
  snappedMove,
} from "@/lib/maps/edit";
import type { ExportOptions } from "@/lib/maps/export";
import { commit, commitFrom, history, redo, undo, type History } from "@/lib/maps/history";
import {
  shapePath,
  type MapDrawing,
  type MapPin,
  type MapShape,
  type Point,
  type ShapeKind,
  type ShapeType,
} from "@/lib/maps/shapes";
import { ALL_LEVELS, inDrawingOrder } from "@/lib/maps/levels";
import {
  FADED_LABEL,
  FADED_SHAPE,
  MapLabelText,
  MapShapes,
  mapUnit,
  SHAPE_FILL,
} from "./MapLayers";
import {
  ExportPanel,
  InspectorPanel,
  LayersPanel,
  LevelsPanel,
  MapPanel,
  PinsPanel,
  Toolbar,
  type Reference,
} from "./editor-panels";

/** A kind of pin, as the editor names it. */
export type PinKindInfo = { kind: string; label: string };
/** A thing a pin can be the spot of. */
export type PinChoice = {
  kind: string;
  id: string | number;
  name: string;
  /** Its number, where things of its kind are numbered on the map. */
  n?: number;
  missable?: boolean;
};
/** A place maps are drawn of, whose things pins can be the spots of. */
export type EditorPlace = { id: string; name: string };
/** A map to start from. */
export type EditorPreset = {
  id: string;
  name: string;
  place: string;
  map: MapDrawing;
  withoutPins?: boolean;
};

export type MapEditorProps = {
  places: EditorPlace[];
  /** The things of each place, by place id. */
  choices: Record<string, PinChoice[]>;
  pinKinds: PinKindInfo[];
  presets: EditorPreset[];
  /** A pin's mark, drawn round (0, 0) at the size of a map 820 wide. */
  renderPin: (pin: MapPin, choice: PinChoice | undefined, active: boolean) => ReactNode;
  /** How the map is written as a module. */
  exportOptions: (o: {
    place?: EditorPlace;
    name: string;
    withoutPins: boolean;
    choiceOf: (pin: MapPin) => PinChoice | undefined;
  }) => ExportOptions;
  /** Where the draft is kept in the browser. */
  storageKey: string;
};

export type Selection = { t: "shape" | "label" | "pin"; i: number } | null;
export type Tool = "select" | ShapeType | "pin" | "label";

type Drag =
  | { mode: "move"; sel: NonNullable<Selection>; start: Point; before: MapDrawing }
  | { mode: "handle"; i: number; id: string; before: MapDrawing }
  | { mode: "create"; a: Point };

/** What is kept between visits: the map and what it is of. */
type Draft = { map: MapDrawing; place: string; name: string; withoutPins: boolean };

export const EMPTY_MAP: MapDrawing = { width: 820, height: 540, shapes: [], labels: [], pins: [] };

const isField = (t: EventTarget | null) =>
  t instanceof HTMLElement && !!t.closest("input, textarea, select, [contenteditable]");

export function MapEditor(props: MapEditorProps) {
  const { places, choices, pinKinds, presets, renderPin, storageKey } = props;
  const t = useTranslations();

  const [h, setH] = useState<History<MapDrawing>>(() => history(EMPTY_MAP));
  const [place, setPlace] = useState(places[0]?.id ?? "");
  const [name, setName] = useState("");
  const [withoutPins, setWithoutPins] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const map = h.present;

  // The draft is read once, then kept on every change.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const d = JSON.parse(raw) as Draft;
        setH(history({ ...EMPTY_MAP, ...d.map }));
        setLevel(d.map.levels?.[0]?.id ?? "");
        setPlace(d.place);
        setName(d.name);
        setWithoutPins(d.withoutPins);
      }
    } catch {
      // An unreadable draft: start afresh.
    }
    setLoaded(true);
  }, [storageKey]);
  useEffect(() => {
    if (loaded)
      localStorage.setItem(storageKey, JSON.stringify({ map, place, name, withoutPins } as Draft));
  }, [loaded, storageKey, map, place, name, withoutPins]);

  const [sel, setSel] = useState<Selection>(null);
  const [point, setPoint] = useState<number>(); // a polygon's point picked by its handle
  const [tool, setTool] = useState<Tool>("select");
  const [kind, setKind] = useState<ShapeKind>("floor");
  /** The level new things go on and that is drawn in front ("" on a map without levels). */
  const [level, setLevel] = useState("");
  const [fadeOthers, setFadeOthers] = useState(true);
  const [grid, setGrid] = useState(10);
  const [snapOn, setSnapOn] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [shapeOpacity, setShapeOpacity] = useState(1);
  const [ref, setRef] = useState<Reference>();
  const [pinNext, setPinNext] = useState<{ kind: string; id: string | number }>({
    kind: pinKinds[0]?.kind ?? "",
    id: "",
  });
  const [preview, setPreview] = useState<MapShape>();
  const [polyDraft, setPolyDraft] = useState<Point[]>([]);
  const [cursor, setCursor] = useState<Point>();
  const drag = useRef<Drag>(null);
  const svg = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement>(null);

  /** A new thing, put on the current level. */
  const onCurrent = <T extends object>(x: T): T => (level ? { ...x, level } : x);
  const levels = map.levels ?? [];
  const current = levels.some((l) => l.id === level) ? level : "";
  const ordered = <T extends { level?: string }>(things: T[]) =>
    current
      ? inDrawingOrder(things, fadeOthers ? ALL_LEVELS : current, current, levels)
      : things.map((thing, index) => ({ thing, index, look: "solid" as const }));

  const step = snapOn ? grid : 0;
  const u = mapUnit(map.width);
  const placeChoices = useMemo(() => choices[place] ?? [], [choices, place]);
  const choiceOf = useCallback(
    (p: MapPin) => placeChoices.find((c) => c.kind === p.kind && c.id === p.id),
    [placeChoices],
  );

  /** A change of the map, as a step of its own (or joined to the last one of the same key). */
  const change = useCallback(
    (f: (m: MapDrawing) => MapDrawing, key?: string) => setH((x) => commit(x, f(x.present), key)),
    [],
  );
  /** A change while dragging: the step is made when the drag ends. */
  const live = (f: (m: MapDrawing) => MapDrawing) => setH((x) => ({ ...x, present: f(x.present) }));

  /** The zoom that fits a map `width` wide in the window. */
  const fitTo = useCallback((width: number) => {
    const w = box.current?.clientWidth;
    if (w) setZoom(Math.max(0.1, Math.floor(((w - 4) / width) * 100) / 100));
  }, []);
  const fit = useCallback(() => fitTo(map.width), [fitTo, map.width]);
  useEffect(() => {
    if (loaded) fit();
    // Fitted once the draft is read; afterwards only by the button.
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const toMap = (e: { clientX: number; clientY: number }): Point => {
    const m = svg.current?.getScreenCTM();
    if (!m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };

  // ─── changes ───────────────────────────────────────────────────────────────────────────────────

  /** A new shape, picked: after the last shape on its level, so that a level's shapes stay together. */
  const addShape = useCallback(
    (shape: MapShape) => {
      const i = shape.level
        ? map.shapes.findLastIndex((s) => s.level === shape.level) + 1 || map.shapes.length
        : map.shapes.length;
      change((m) => ({ ...m, shapes: [...m.shapes.slice(0, i), shape, ...m.shapes.slice(i)] }));
      setSel({ t: "shape", i });
    },
    [map.shapes, change],
  );

  const remove = useCallback(() => {
    if (!sel) return;
    const key = ({ shape: "shapes", label: "labels", pin: "pins" } as const)[sel.t];
    change((m) => ({ ...m, [key]: m[key].filter((_, j) => j !== sel.i) }));
    setSel(null);
  }, [sel, change]);

  const duplicate = useCallback(() => {
    if (!sel || sel.t === "pin") return;
    const d = grid || 10;
    if (sel.t === "shape") {
      addShape(moveShape(map.shapes[sel.i], d, d));
    } else {
      change((m) => {
        const l = m.labels[sel.i];
        return { ...m, labels: [...m.labels, { ...l, x: l.x + d, y: l.y + d }] };
      });
      setSel({ t: "label", i: map.labels.length });
    }
  }, [sel, grid, change, addShape, map.shapes, map.labels.length]);

  const nudge = useCallback(
    (dx: number, dy: number) => {
      if (!sel) return;
      change((m) => {
        if (sel.t === "shape")
          return { ...m, shapes: m.shapes.map((s, j) => (j === sel.i ? moveShape(s, dx, dy) : s)) };
        if (sel.t === "label")
          return {
            ...m,
            labels: m.labels.map((l, j) => (j === sel.i ? { ...l, x: l.x + dx, y: l.y + dy } : l)),
          };
        return {
          ...m,
          pins: m.pins.map((p, j) =>
            j === sel.i ? { ...p, at: [p.at[0] + dx, p.at[1] + dy] as Point } : p,
          ),
        };
      }, `nudge:${sel.t}:${sel.i}`);
    },
    [sel, change],
  );

  const finishPoly = useCallback(() => {
    if (polyDraft.length >= 3) {
      addShape(onCurrent({ type: "poly", kind, points: polyDraft }));
    }
    setPolyDraft([]);
  }, [polyDraft, addShape, onCurrent, kind]);

  /** The next thing of the same kind still without a pin, after placing one for `id`. */
  const nextUnpinned = (k: string, pinned: MapPin[]) =>
    placeChoices.find((c) => c.kind === k && !pinned.some((p) => p.kind === k && p.id === c.id))
      ?.id ?? "";

  // ─── keys ──────────────────────────────────────────────────────────────────────────────────────

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isField(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        setH((x) => (e.shiftKey ? redo(x) : undo(x)));
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        setH(redo);
      } else if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicate();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (sel) {
          e.preventDefault();
          remove();
        }
      } else if (e.key === "Escape") {
        if (polyDraft.length) setPolyDraft([]);
        else if (tool !== "select") setTool("select");
        else setSel(null);
      } else if (e.key === "Enter" && polyDraft.length) {
        finishPoly();
      } else if (e.key.startsWith("Arrow") && sel) {
        e.preventDefault();
        const d = e.shiftKey ? grid || 10 : 1;
        const [dx, dy] = {
          ArrowLeft: [-d, 0],
          ArrowRight: [d, 0],
          ArrowUp: [0, -d],
          ArrowDown: [0, d],
        }[e.key] ?? [0, 0];
        nudge(dx, dy);
      } else if (!mod && !e.altKey) {
        const keyTool: Record<string, Tool> = {
          v: "select",
          r: "rect",
          c: "circle",
          e: "ellipse",
          o: "polygon",
          i: "ring",
          a: "arch",
          b: "band",
          g: "poly",
          p: "pin",
          t: "label",
        };
        const next = keyTool[e.key.toLowerCase()];
        if (next) {
          setTool(next);
          setPolyDraft([]);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel, tool, polyDraft, grid, remove, duplicate, nudge, finishPoly]);

  // ─── the pointer ───────────────────────────────────────────────────────────────────────────────

  const startMove = (e: React.PointerEvent, s: NonNullable<Selection>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setSel(s);
    setPoint(undefined);
    drag.current = { mode: "move", sel: s, start: toMap(e), before: map };
    svg.current?.setPointerCapture(e.pointerId);
  };

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const p = snapPoint(toMap(e), step);
    if (tool === "select") {
      setSel(null);
      return;
    }
    if (tool === "poly") {
      const first = polyDraft[0];
      if (polyDraft.length >= 3 && Math.hypot(p[0] - first[0], p[1] - first[1]) < 8 * u)
        finishPoly();
      else setPolyDraft((d) => [...d, p]);
      return;
    }
    if (tool === "pin") {
      const pin: MapPin = onCurrent({ kind: pinNext.kind, id: pinNext.id, at: p });
      const pins = [...map.pins, pin];
      change((m) => ({ ...m, pins }));
      setSel({ t: "pin", i: map.pins.length });
      setPinNext({ kind: pinNext.kind, id: nextUnpinned(pinNext.kind, pins) });
      return;
    }
    if (tool === "label") {
      change((m) => ({
        ...m,
        labels: [...m.labels, onCurrent({ text: t("mapEditor.newLabel"), x: p[0], y: p[1] })],
      }));
      setSel({ t: "label", i: map.labels.length });
      setTool("select");
      requestAnimationFrame(() => document.getElementById("map-label-text")?.focus());
      return;
    }
    drag.current = { mode: "create", a: p };
    setPreview(onCurrent(shapeFromDrag(tool, kind, p, p)));
    svg.current?.setPointerCapture(e.pointerId);
  };

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const raw = toMap(e);
    setCursor(raw);
    const d = drag.current;
    if (!d) return;
    if (d.mode === "create") {
      setPreview(onCurrent(shapeFromDrag(tool as ShapeType, kind, d.a, snapPoint(raw, step))));
    } else if (d.mode === "handle") {
      const s0 = d.before.shapes[d.i];
      const next = dragHandle(s0, d.id, snapPoint(raw, step));
      live((m) => ({ ...m, shapes: m.shapes.map((s, j) => (j === d.i ? next : s)) }));
    } else {
      const delta: Point = [raw[0] - d.start[0], raw[1] - d.start[1]];
      const { t: kindOf, i } = d.sel;
      if (kindOf === "shape") {
        const s0 = d.before.shapes[i];
        const [dx, dy] = snappedMove(s0, delta, step);
        live((m) => ({
          ...m,
          shapes: m.shapes.map((s, j) => (j === i ? moveShape(s0, dx, dy) : s)),
        }));
      } else if (kindOf === "label") {
        const l0 = d.before.labels[i];
        const [x, y] = snapPoint([l0.x + delta[0], l0.y + delta[1]], step);
        live((m) => ({ ...m, labels: m.labels.map((l, j) => (j === i ? { ...l, x, y } : l)) }));
      } else {
        const p0 = d.before.pins[i];
        const at = snapPoint([p0.at[0] + delta[0], p0.at[1] + delta[1]], step);
        live((m) => ({ ...m, pins: m.pins.map((p, j) => (j === i ? { ...p, at } : p)) }));
      }
    }
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.mode === "create") {
      if (preview) {
        addShape(preview);
      }
      setPreview(undefined);
    } else {
      setH((x) => commitFrom(x, d.before, x.present));
    }
  };

  // ─── loading ───────────────────────────────────────────────────────────────────────────────────

  const load = (preset: EditorPreset | undefined) => {
    if (
      map.shapes.length + map.labels.length + map.pins.length > 0 &&
      !confirm(t("mapEditor.replace"))
    )
      return;
    change(() => (preset ? preset.map : EMPTY_MAP));
    setLevel(preset?.map.levels?.[0]?.id ?? "");
    if (preset) {
      setPlace(preset.place);
      setName(preset.id);
      setWithoutPins(!!preset.withoutPins);
    } else setName("");
    setSel(null);
    fitTo((preset?.map ?? EMPTY_MAP).width);
  };

  const selShape = sel?.t === "shape" ? map.shapes[sel.i] : undefined;
  const handleSize = 5 / zoom;

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Toolbar
          levels={levels}
          level={current}
          setLevel={setLevel}
          fadeOthers={fadeOthers}
          setFadeOthers={setFadeOthers}
          tool={tool}
          setTool={(x) => {
            setTool(x);
            setPolyDraft([]);
          }}
          kind={kind}
          setKind={setKind}
          grid={grid}
          setGrid={setGrid}
          snapOn={snapOn}
          setSnapOn={setSnapOn}
          showGrid={showGrid}
          setShowGrid={setShowGrid}
          zoom={zoom}
          setZoom={setZoom}
          fit={fit}
          canUndo={h.past.length > 0}
          canRedo={h.future.length > 0}
          undo={() => setH(undo)}
          redo={() => setH(redo)}
        />
        <div
          ref={box}
          className="bg-muted/30 max-h-[calc(100vh-12rem)] overflow-auto rounded-lg border-2"
        >
          <svg
            ref={svg}
            viewBox={`0 0 ${map.width} ${map.height}`}
            width={map.width * zoom}
            height={map.height * zoom}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onPointerLeave={() => setCursor(undefined)}
            onDoubleClick={() => tool === "poly" && finishPoly()}
            className={cn(
              "bg-card block touch-none select-none",
              tool !== "select" && "cursor-crosshair",
            )}
            role="application"
            aria-label={t("mapEditor.canvas")}
          >
            <defs>
              <pattern id="map-grid" width={grid} height={grid} patternUnits="userSpaceOnUse">
                <path
                  d={`M${grid} 0H0V${grid}`}
                  fill="none"
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                  className="stroke-border/60"
                />
              </pattern>
            </defs>
            {ref?.visible && (
              <image
                href={ref.url}
                x={ref.x}
                y={ref.y}
                width={ref.w * ref.scale}
                height={ref.h * ref.scale}
                opacity={ref.opacity}
                preserveAspectRatio="none"
                className="pointer-events-none"
              />
            )}
            {showGrid && grid >= 2 && (
              <rect
                width={map.width}
                height={map.height}
                fill="url(#map-grid)"
                className="pointer-events-none"
              />
            )}
            <g opacity={shapeOpacity}>
              {ordered(map.shapes).map(({ thing: s, index: i, look: l }) => (
                <path
                  key={i}
                  d={shapePath(s)}
                  fillRule="evenodd"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                  className={cn(
                    SHAPE_FILL[s.kind],
                    l === "faded"
                      ? cn(FADED_SHAPE, "pointer-events-none")
                      : tool === "select" && "cursor-move",
                  )}
                  onPointerDown={(e) =>
                    tool === "select" && l === "solid" && startMove(e, { t: "shape", i })
                  }
                />
              ))}
              {preview && <MapShapes shapes={[preview]} />}
            </g>
            {selShape && (
              <path
                d={shapePath(selShape)}
                fill="none"
                fillRule="evenodd"
                strokeWidth={2}
                strokeDasharray="6 4"
                vectorEffect="non-scaling-stroke"
                className="stroke-primary pointer-events-none"
              />
            )}
            {polyDraft.length > 0 && (
              <polyline
                points={[...polyDraft, ...(cursor ? [snapPoint(cursor, step)] : [])]
                  .map((p) => p.join(","))
                  .join(" ")}
                fill="none"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                className="stroke-primary pointer-events-none"
              />
            )}
            {ordered(map.labels).map(({ thing: l, index: i, look: lk }) => (
              <g
                key={i}
                onPointerDown={(e) =>
                  tool === "select" && lk === "solid" && startMove(e, { t: "label", i })
                }
                className={cn(
                  lk === "faded"
                    ? cn(FADED_LABEL, "pointer-events-none")
                    : tool === "select" && "cursor-move",
                )}
              >
                <MapLabelText label={l} unit={u} />
                {sel?.t === "label" && sel.i === i && (
                  <circle cx={l.x} cy={l.y} r={handleSize} className="fill-primary" />
                )}
              </g>
            ))}
            {ordered(map.pins).map(({ thing: p, index: i, look: lk }) => (
              <g
                key={i}
                transform={`translate(${p.at[0]} ${p.at[1]}) scale(${u})`}
                onPointerDown={(e) =>
                  (tool === "select" || tool === "pin") &&
                  lk === "solid" &&
                  startMove(e, { t: "pin", i })
                }
                className={cn(
                  lk === "faded"
                    ? "pointer-events-none opacity-35"
                    : (tool === "select" || tool === "pin") && "cursor-move",
                )}
              >
                <title>{choiceOf(p)?.name ?? t("mapEditor.unchosen")}</title>
                {renderPin(p, choiceOf(p), sel?.t === "pin" && sel.i === i)}
                {!choiceOf(p) && (
                  <circle
                    r={17}
                    fill="none"
                    strokeWidth={2.5}
                    strokeDasharray="4 3"
                    className="stroke-destructive"
                  />
                )}
              </g>
            ))}
            {selShape &&
              tool === "select" &&
              shapeHandles(selShape).map((hd) => (
                <rect
                  key={hd.id}
                  x={hd.at[0] - handleSize}
                  y={hd.at[1] - handleSize}
                  width={2 * handleSize}
                  height={2 * handleSize}
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                  className={cn(
                    "stroke-primary cursor-pointer",
                    selShape.type === "poly" && point === Number(hd.id.slice(1))
                      ? "fill-primary"
                      : "fill-background",
                  )}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    if (selShape.type === "poly") setPoint(Number(hd.id.slice(1)));
                    drag.current = { mode: "handle", i: sel!.i, id: hd.id, before: map };
                    svg.current?.setPointerCapture(e.pointerId);
                  }}
                />
              ))}
          </svg>
        </div>
        <p className="text-muted-foreground flex flex-wrap gap-x-4 text-xs tabular-nums">
          <span>{cursor ? `${Math.round(cursor[0])}, ${Math.round(cursor[1])}` : "–"}</span>
          {step > 0 && cursor && (
            <span>
              {t("mapEditor.snapped", { x: snap(cursor[0], step), y: snap(cursor[1], step) })}
            </span>
          )}
          <span>
            {t(
              `mapEditor.hint.${tool === "select" || tool === "pin" || tool === "label" || tool === "poly" ? tool : "shape"}`,
            )}
          </span>
        </p>
      </div>
      <aside className="flex w-full flex-col gap-3 lg:w-96 lg:shrink-0">
        <MapPanel
          places={places}
          place={place}
          setPlace={setPlace}
          presets={presets}
          load={load}
          map={map}
          setSize={(w, hh) => change((m) => ({ ...m, width: w, height: hh }), "size")}
          reference={ref}
          setReference={setRef}
          shapeOpacity={shapeOpacity}
          setShapeOpacity={setShapeOpacity}
        />
        <LevelsPanel map={map} current={current} setCurrent={setLevel} change={change} />
        <InspectorPanel
          map={map}
          sel={sel}
          point={point}
          setPoint={setPoint}
          change={change}
          remove={remove}
          duplicate={duplicate}
          pinKinds={pinKinds}
          choices={placeChoices}
        />
        <PinsPanel
          pins={map.pins}
          pinKinds={pinKinds}
          choices={placeChoices}
          next={pinNext}
          setNext={(n) => {
            setPinNext(n);
            setTool("pin");
          }}
          select={(i) => {
            setSel({ t: "pin", i });
            if (map.pins[i]?.level) setLevel(map.pins[i].level!);
          }}
        />
        <LayersPanel
          map={map}
          sel={sel}
          select={(s) => {
            setSel(s);
            setTool("select");
            const on = s && (s.t === "shape" ? map.shapes : map.labels)[s.i]?.level;
            if (on) setLevel(on);
          }}
          reorder={(i, j) => {
            change((m) => ({ ...m, shapes: moveItem(m.shapes, i, j) }));
            setSel({ t: "shape", i: j });
          }}
        />
        <ExportPanel
          map={map}
          name={name}
          setName={setName}
          withoutPins={withoutPins}
          setWithoutPins={setWithoutPins}
          options={props.exportOptions({
            place: places.find((p) => p.id === place),
            name,
            withoutPins,
            choiceOf,
          })}
        />
      </aside>
    </div>
  );
}
