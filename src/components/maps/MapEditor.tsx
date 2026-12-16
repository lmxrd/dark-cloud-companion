// The map editor: draws a map's shapes, labels and pins, floor by floor, over a picture to
// trace (kept on the canvas only, never saved or written out), and writes the map as a module of
// helper calls. The map is plain state with an undo history; the canvas is Konva's. Nothing here names
// a game: what pins and shapes can stand for, the maps to start from and how pins are drawn are given
// by the page.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CodeIcon,
  MapPinIcon,
  SquareDashedMousePointerIcon,
  MaximizeIcon,
  Redo2Icon,
  SettingsIcon,
  Undo2Icon,
} from "lucide-react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import type { ExportOptions } from "@/lib/maps/export";
import { commit, history, redo, undo } from "@/lib/maps/history";
import {
  addLevel,
  ALL_LEVELS,
  groundLevel,
  levelMark,
  levelNumber,
  moveLevel,
} from "@/lib/maps/levels";
import { type MapDrawing, type MapPin, type Point, type ShapeKind } from "@/lib/maps/shapes";
import { Button } from "@/components/ui/button";
import { MapCanvas, PinLayer } from "./editor-canvas";
import { LevelPicker } from "./editor-levels";
import {
  entry,
  entryAt,
  nextDoorId,
  setEntry,
  useMapColors,
  type Armed,
  type Reference,
  type Sel,
  type MapTarget,
  type Tool,
  type Viewport,
} from "./editor-model";
import {
  Modal,
  ModuleTab,
  SelectionTools,
  SettingsPanel,
  ThingsPanel,
  KindButtons,
  ToolButtons,
} from "./editor-side";

/** A kind of thing a pin or a shape can stand for, as the editor names it. */
export type KindInfo = { kind: string; label: string };
/** A thing a pin can be the spot of. */
export type PinChoice = {
  kind: string;
  id: string | number;
  name: string;
  /** Its number, where things of its kind are numbered on the map. */
  n?: number;
  missable?: boolean;
  /** The towns that have it, on a map of no town, which lists every town's things. */
  towns?: string[];
};
/** A thing drawn as a shape of its own (a Georama part), not pinned. */
export type ShapeChoice = {
  kind: string;
  id: string | number;
  name: string;
  /** The towns that have it, on a map of no town. */
  towns?: string[];
};
/** A place maps are drawn of. */
export type EditorPlace = {
  id: string;
  name: string;
  /** The section it is listed under, if places are listed in sections. */
  group?: string;
  /** Whether it has Georama parts, so that a map of its Georama layout can be drawn. */
  georama?: boolean;
};
export type MapEditorProps = {
  /** The map to start from; the editor reports each change to it with `onChange`. */
  map: MapDrawing;
  onChange: (map: MapDrawing) => void;
  /** The place the map is of, for the module it is written as. */
  place?: EditorPlace;
  /** A map without pins (a layout of where things go): its things to pin aren't listed. */
  withoutPins?: boolean;
  /** The things of the place a pin can be the spot of. */
  choices: PinChoice[];
  /** The things of the place drawn as shapes of their own. */
  shapeChoices: ShapeChoice[];
  pinKinds: KindInfo[];
  shapeKinds: KindInfo[];
  /** A pin's mark, drawn round (0, 0) at the size of a map 820 wide. */
  renderPin: (pin: MapPin, choice: PinChoice | undefined) => ReactNode;
  /** The maps a door or a shape can lead to. */
  targets?: MapTarget[];
  /** How the map is written as a module; without it, the toolbar has no Export. */
  exportOptions?: (o: {
    place?: EditorPlace;
    name: string;
    withoutPins: boolean;
    choiceOf: (pin: MapPin) => PinChoice | undefined;
  }) => ExportOptions;
};

export const EMPTY_MAP: MapDrawing = { width: 820, height: 540, shapes: [], labels: [], pins: [] };

const KEYS: Record<string, Tool> = {
  v: "select",
  h: "hand",
  r: "draw-rect",
  e: "draw-ellipse",
  p: "draw-path",
  t: "label",
  d: "door",
};

/** The panel's tabs, with their icons on the folded rail. */
const TABS = [
  ["things", MapPinIcon],
  ["object", SquareDashedMousePointerIcon],
  ["settings", SettingsIcon],
] as const;
const PANEL_FOLDED_KEY = "gw:map-editor:panel-folded";
/** A card over the canvas, as the levels are. */
const CARD = "bg-card absolute z-10 rounded-xl border-2 shadow-[4px_4px_0_rgb(0_0_0/0.3)]";

export function MapEditor(props: MapEditorProps) {
  const { choices, shapeChoices, renderPin, withoutPins = false } = props;
  const t = useTranslations();
  const colors = useMapColors();
  const [h, setH] = useState(() => history<MapDrawing>(EMPTY_MAP));
  const map = h.present;
  const change = (next: MapDrawing, key?: string) => setH((x) => commit(x, next, key, Date.now()));
  // The module's name, while the map is open.
  const [moduleName, setModuleName] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("things");
  // The panel shows what is picked while something is, and the tab it was on once nothing is.
  const tabBefore = useRef<(typeof TABS)[number][0]>("things");
  const [exporting, setExporting] = useState(false);
  const [sel, setSel] = useState<Sel>(null);
  const picked = sel !== null;
  useEffect(() => {
    if (picked) {
      setTab((x) => {
        if (x !== "object") tabBefore.current = x;
        return "object";
      });
    } else setTab((x) => (x === "object" ? tabBefore.current : x));
  }, [picked]);
  const [editing, setEditing] = useState<number | null>(null);
  // Typing stops when the label goes (an undo, another map loaded).
  if (editing !== null && !h.present.labels[editing]) setEditing(null);
  const [tool, setTool] = useState<Tool>("select");
  const [kind, setKind] = useState<ShapeKind>("ground");
  const [view, setView] = useState<string>(ALL_LEVELS);
  const [front, setFront] = useState("");
  const [grid, setGrid] = useState({ on: true, size: 12 });
  const [armed, setArmed] = useState<Armed>({});
  const [reference, setReference] = useState<Reference | null>(null);
  const [fit, setFit] = useState(0);
  const [focus, setFocus] = useState<{ at: Point; n: number } | null>(null);
  const [viewport, setViewport] = useState<Viewport>({ k: 1, x: 0, y: 0 });
  const levels = map.levels ?? [];
  const level = (view === ALL_LEVELS ? front : view) || undefined;

  /** The editor set to a map, showing its ground level, fitted to the window. */
  const load = (next: MapDrawing) => {
    setH(history(next));
    setSel(null);
    const first = groundLevel(next);
    setView(first ?? ALL_LEVELS);
    setFront(first ?? "");
    setFit((n) => n + 1);
  };
  useEffect(() => {
    load(props.map);
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Each change is reported (not the map it was given).
  const onChange = useRef(props.onChange);
  onChange.current = props.onChange;
  const reported = useRef(props.map);
  useEffect(() => {
    if (!loaded || map === reported.current) return;
    reported.current = map;
    onChange.current(map);
  }, [map, loaded]);

  const placeChoices = choices;
  const placeShapes = shapeChoices;
  // What a thing's shape can stand for: any of the place's things, by kind.
  const linkChoices = useMemo(
    () =>
      [...props.pinKinds, ...props.shapeKinds].map((k) => ({
        label: k.label,
        options: [...placeChoices, ...placeShapes]
          .filter((c) => c.kind === k.kind)
          .map((c) => ({ kind: c.kind, id: c.id, name: c.name })),
      })),
    [props.pinKinds, props.shapeKinds, placeChoices, placeShapes],
  );
  const choiceOf = (pin: Pick<MapPin, "kind" | "id">) =>
    placeChoices.find((c) => c.kind === pin.kind && c.id === pin.id);

  const pickTool = (next: Tool) => {
    setTool(next);
    // A pin stays armed for the pin tool, a thing to draw for the shape tools.
    setArmed((a) =>
      next === "pin" ? a : next.startsWith("draw-") && a.shape ? { shape: a.shape } : {},
    );
  };
  const select = (next: Sel) => setSel(next);
  /** A click with a placing tool: the armed pin, or a new label, where the map was clicked. */
  const place = (at: Point) => {
    const lv = level ? { level } : {};
    if (tool === "pin" && armed.pin) {
      change({ ...map, pins: [...map.pins, { ...armed.pin, at, ...lv }] }, "place");
      select({ list: "pins", i: map.pins.length });
    } else if (tool === "door") {
      const doors = map.doors ?? [];
      change({ ...map, doors: [...doors, { id: nextDoorId(map), at, ...lv }] });
      select({ list: "doors", i: doors.length });
    } else if (tool === "label") {
      change({ ...map, labels: [...map.labels, { text: "Label", x: at[0], y: at[1], ...lv }] });
      select({ list: "labels", i: map.labels.length });
      // A new label's text is typed straight away.
      setEditing(map.labels.length);
    }
    pickTool("select");
  };
  const reveal = (s: Exclude<Sel, null>) => {
    const lv = entry(map, s)?.level;
    if (lv && view !== ALL_LEVELS && view !== lv) setView(lv);
    if (lv) setFront(lv);
    pickTool("select");
    select(s);
    setFocus((f) => ({ at: entryAt(map, s), n: (f?.n ?? 0) + 1 }));
  };
  const showLevel = (id: string) => {
    setView(id);
    if (id !== ALL_LEVELS) setFront(id);
    setSel(null);
  };

  // Shortcuts: undo and redo, delete, the tools by letter, Escape back to selecting.
  const keyState = useRef({ sel, map });
  keyState.current = { sel, map };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable=true]")) return;
      if (e.key.toLowerCase() === "z" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setH((x) => (e.shiftKey ? redo(x) : undo(x)));
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const { sel: s, map: m } = keyState.current;
      if ((e.key === "Delete" || e.key === "Backspace") && s) {
        change(setEntry(m, s.list, s.i, null));
        setSel(null);
      } else if (e.key === "Escape") {
        pickTool("select");
        setSel(null);
      } else if (KEYS[e.key.toLowerCase()]) pickTool(KEYS[e.key.toLowerCase()]!);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The panel over the canvas folds to a rail of its tabs; kept between visits.
  const [panelFolded, setPanelFolded] = useState(
    () => localStorage.getItem(PANEL_FOLDED_KEY) === "1",
  );
  const foldPanel = (f: boolean) => {
    setPanelFolded(f);
    localStorage.setItem(PANEL_FOLDED_KEY, f ? "1" : "0");
  };
  /** What the panel takes of the canvas's right, so that the toolbar and a fitted map stay clear. */
  const panelRight = panelFolded ? 12 + 48 + 12 : 12 + 320 + 12;
  // The toolbar sits beside the panel while it fits there on one line; when it doesn't, it spans
  // the canvas's top, edge to edge, and the panel goes under it. A fitted map goes under it either way.
  const canvasRef = useRef<HTMLElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [toolbarH, setToolbarH] = useState(56);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = toolbarRef.current;
    const box = canvasRef.current;
    if (!el || !box) return;
    const measure = () => {
      const kids = [...el.children] as HTMLElement[];
      const style = getComputedStyle(el);
      const gap = parseFloat(style.columnGap) || 0;
      // Its width on one line: its parts, the gaps between them, its padding and border.
      const line =
        kids.reduce((w, k) => w + k.offsetWidth, 0) +
        gap * Math.max(0, kids.length - 1) +
        (el.offsetWidth - el.clientWidth) +
        parseFloat(style.paddingLeft) +
        parseFloat(style.paddingRight);
      setNarrow(box.clientWidth - 12 - panelRight < line + 1);
      setToolbarH(el.offsetHeight);
    };
    const o = new ResizeObserver(measure);
    o.observe(el);
    o.observe(box);
    for (const k of el.children) o.observe(k);
    return () => o.disconnect();
  }, [panelRight, sel, tool]);
  /** Where the panel and a fitted map start: under the toolbar, or beside it. */
  const belowBar = narrow ? toolbarH + 12 : 12;

  const tabs = TABS.map(([x]) => (
    <button
      key={x}
      type="button"
      role="tab"
      aria-selected={tab === x}
      onClick={() => setTab(x)}
      className={cn(
        "flex-1 px-2 py-2 text-xs font-bold",
        tab === x ? "bg-primary text-primary-foreground" : "hover:bg-muted",
      )}
    >
      {t(`mapEditor.tab.${x}`)}
    </button>
  ));

  return (
    <div className="flex flex-col gap-2">
      {props.exportOptions && (
        <Modal open={exporting} onClose={() => setExporting(false)} title={t("mapEditor.export")}>
          <ModuleTab
            map={map}
            name={moduleName}
            setName={setModuleName}
            options={props.exportOptions({
              place: props.place,
              name: moduleName,
              withoutPins,
              choiceOf,
            })}
          />
        </Modal>
      )}
      <div className="flex h-[calc(100dvh-11rem)] min-h-[560px]">
        <section
          ref={canvasRef}
          aria-label={t("mapEditor.canvas")}
          className="bg-background relative min-w-0 flex-1 overflow-hidden rounded-lg border-2"
        >
          {colors && loaded && (
            <MapCanvas
              map={map}
              view={view}
              front={front}
              tool={tool}
              kind={kind}
              drawFor={tool.startsWith("draw-") ? armed.shape : undefined}
              grid={grid.on ? grid.size : 0}
              level={level}
              selected={sel}
              colors={colors}
              reference={reference}
              fit={fit}
              inset={{
                top: toolbarH + (narrow ? 12 : 24),
                right: panelRight,
                bottom: 12,
                left: 12,
              }}
              focus={focus}
              onSelect={select}
              onChange={change}
              onPlace={place}
              onTool={pickTool}
              onViewport={setViewport}
              onReference={setReference}
              editing={editing}
              onEdit={setEditing}
            />
          )}
          <LevelPicker
            levels={levels}
            view={view}
            front={front}
            onShow={showLevel}
            onFront={setFront}
            ground={groundLevel(map)}
            mark={(id) => levelMark(levelNumber(map, id))}
            onAdd={(where) => {
              const added = addLevel(
                map,
                (n) =>
                  n === 0
                    ? t("mapEditor.groundName")
                    : t("mapEditor.levelName", { n: levelMark(n) }),
                where,
              );
              change(added.map);
              showLevel(added.id);
            }}
            onMove={(i, d) => change(moveLevel(map, i, d))}
            inUse={(id) =>
              [...map.shapes, ...map.labels, ...map.pins, ...(map.doors ?? [])].filter(
                (x) => x.level === id,
              ).length
            }
            onRemove={(i) => {
              const gone = levels[i]!.id;
              // The ground level stays, so that the others keep their numbers.
              if (gone === groundLevel(map)) return;
              change({ ...map, levels: levels.filter((_, j) => j !== i) });
              const next = levels.find((l) => l.id !== gone)?.id;
              if (view === gone) setView(next ?? ALL_LEVELS);
              if (front === gone) setFront(next ?? "");
            }}
            onRename={(i, name) =>
              change({ ...map, levels: levels.map((l, j) => (j === i ? { ...l, name } : l)) })
            }
          />
          <PinLayer
            map={map}
            viewport={viewport}
            view={view}
            front={front}
            tool={tool}
            grid={grid.on ? grid.size : 0}
            selected={sel}
            renderPin={(p) => renderPin(p, choiceOf(p))}
            nameOf={(p) => choiceOf(p)?.name}
            onSelect={select}
            onChange={change}
          />
          {/* The toolbar over the canvas: tools, the kind of new shapes, the grid, undo and fit. */}
          <div
            ref={toolbarRef}
            style={narrow ? undefined : { right: panelRight }}
            className={cn(
              CARD,
              "flex flex-wrap items-center gap-x-3 gap-y-2 px-2 py-1.5",
              narrow
                ? "inset-x-0 top-0 z-20 rounded-none border-x-0 border-t-0 shadow-none"
                : "top-3 left-3 w-fit",
            )}
          >
            <ToolButtons tool={tool} onTool={pickTool} />
            {/* The tools, then the kind of new shapes or what is picked. */}
            <div aria-hidden className="bg-border/60 h-6 w-0.5 self-center" />
            <KindButtons label={t("mapEditor.newKind")} value={kind} onChange={setKind} />
            <div className="ml-auto flex gap-0.5">
              <Button
                size="icon-sm"
                variant="ghost"
                disabled={!h.past.length}
                aria-label={t("mapEditor.undo")}
                title={t("mapEditor.undo")}
                onClick={() => setH(undo)}
              >
                <Undo2Icon />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                disabled={!h.future.length}
                aria-label={t("mapEditor.redo")}
                title={t("mapEditor.redo")}
                onClick={() => setH(redo)}
              >
                <Redo2Icon />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={t("mapEditor.fit")}
                title={t("mapEditor.fit")}
                onClick={() => setFit((n) => n + 1)}
              >
                <MaximizeIcon />
              </Button>
              {props.exportOptions && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("mapEditor.export")}
                  title={t("mapEditor.export")}
                  onClick={() => setExporting(true)}
                >
                  <CodeIcon />
                </Button>
              )}
            </div>
          </div>
          {panelFolded ? (
            <aside
              aria-label={t("mapEditor.panel")}
              style={{ top: belowBar }}
              className={cn(CARD, "right-3 flex w-12 flex-col items-center gap-0.5 p-0.5")}
            >
              <button
                type="button"
                aria-label={t("mapEditor.panelUnfold")}
                title={t("mapEditor.panelUnfold")}
                onClick={() => foldPanel(false)}
                className="hover:bg-muted flex size-10 items-center justify-center rounded-lg"
              >
                <ChevronLeftIcon className="size-4" />
              </button>
              <div className="bg-border/40 my-0.5 h-0.5 w-7" />
              {TABS.map(([x, Icon]) => (
                <button
                  key={x}
                  type="button"
                  aria-label={t(`mapEditor.tab.${x}`)}
                  title={t(`mapEditor.tab.${x}`)}
                  onClick={() => {
                    setTab(x);
                    foldPanel(false);
                  }}
                  className={cn(
                    "flex size-10 items-center justify-center rounded-lg",
                    tab === x ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                  )}
                >
                  <Icon className="size-4" />
                </button>
              ))}
            </aside>
          ) : (
            <aside
              aria-label={t("mapEditor.panel")}
              style={{ top: belowBar }}
              className={cn(CARD, "right-3 bottom-3 flex w-80 flex-col overflow-hidden")}
            >
              <div role="tablist" className="flex border-b-2">
                {tabs}
                <button
                  type="button"
                  aria-label={t("mapEditor.panelFold")}
                  title={t("mapEditor.panelFold")}
                  onClick={() => foldPanel(true)}
                  className="hover:bg-muted flex w-10 shrink-0 items-center justify-center border-l-2"
                >
                  <ChevronRightIcon className="size-4" />
                </button>
              </div>
              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
                {tab === "things" && (
                  <ThingsPanel
                    map={map}
                    pinKinds={props.pinKinds}
                    shapeKinds={props.shapeKinds}
                    choices={placeChoices}
                    shapeChoices={placeShapes}
                    armed={armed}
                    arm={(a, next) => {
                      setArmed(a);
                      setTool(next);
                    }}
                    reveal={reveal}
                    withPins={!withoutPins}
                  />
                )}
                {tab === "object" &&
                  (sel ? (
                    <SelectionTools
                      map={map}
                      sel={sel}
                      setSel={setSel}
                      change={change}
                      links={linkChoices}
                      targets={props.targets ?? []}
                    />
                  ) : (
                    <p className="text-muted-foreground text-xs">{t("mapEditor.nothingPicked")}</p>
                  ))}
                {tab === "settings" && (
                  <SettingsPanel
                    map={map}
                    change={change}
                    grid={grid}
                    setGrid={setGrid}
                    reference={reference}
                    setReference={setReference}
                  />
                )}
              </div>
            </aside>
          )}
        </section>
      </div>
    </div>
  );
}
