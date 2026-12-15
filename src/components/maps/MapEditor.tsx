// The map editor: draws a map's shapes, stamps, labels and pins, floor by floor, over a picture to
// trace (kept on the canvas only, never saved or written out), and writes the map as a module of
// helper calls. The map is plain state with an undo history; the canvas is Konva's. Nothing here names
// a game: what pins and stamps can stand for, the maps to start from and how pins are drawn are given
// by the page.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CodeIcon,
  MapPinIcon,
  MaximizeIcon,
  PlusIcon,
  Redo2Icon,
  SettingsIcon,
  Undo2Icon,
} from "lucide-react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import type { ExportOptions } from "@/lib/maps/export";
import { commit, history, redo, undo } from "@/lib/maps/history";
import { addLevel, ALL_LEVELS, moveLevel } from "@/lib/maps/levels";
import {
  SHAPE_KINDS,
  type MapDrawing,
  type MapPin,
  type Point,
  type ShapeKind,
} from "@/lib/maps/shapes";
import type { MapStamp, StampName } from "@/lib/maps/stamps";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { MapCanvas, PinLayer } from "./editor-canvas";
import { LevelPicker } from "./editor-levels";
import {
  entry,
  entryAt,
  setEntry,
  useMapColors,
  type Armed,
  type Reference,
  type Sel,
  type Tool,
  type Viewport,
} from "./editor-model";
import {
  Modal,
  ModuleTab,
  NewMapForm,
  NumInput,
  SelectionTools,
  SettingsPanel,
  ThingsPanel,
  TOOL_BUTTONS,
  type Draft,
} from "./editor-side";

/** A kind of pin or stamp link, as the editor names it. */
export type KindInfo = { kind: string; label: string };
/** A thing a pin can be the spot of. */
export type PinChoice = {
  kind: string;
  id: string | number;
  name: string;
  /** Its number, where things of its kind are numbered on the map. */
  n?: number;
  missable?: boolean;
};
/** A thing a stamp can stand for, and the stamp it is drawn with unless another is chosen. */
export type StampChoice = { kind: string; id: string | number; name: string; stamp: StampName };
/** A place maps are drawn of. */
export type EditorPlace = {
  id: string;
  name: string;
  /** The section it is listed under, if places are listed in sections. */
  group?: string;
};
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
  /** The things of each place a pin can be the spot of, by place id. */
  choices: Record<string, PinChoice[]>;
  /** The things of each place a stamp can stand for, by place id. */
  stampChoices: Record<string, StampChoice[]>;
  pinKinds: KindInfo[];
  stampKinds: KindInfo[];
  presets: EditorPreset[];
  /** A pin's mark, drawn round (0, 0) at the size of a map 820 wide. */
  renderPin: (pin: MapPin, choice: PinChoice | undefined) => ReactNode;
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

export const EMPTY_MAP: MapDrawing = { width: 820, height: 540, shapes: [], labels: [], pins: [] };

type Stored = Draft & { map: MapDrawing };
const KEYS: Record<string, Tool> = {
  v: "select",
  h: "hand",
  r: "draw-rect",
  c: "draw-circle",
  e: "draw-ellipse",
  o: "draw-polygon",
  i: "draw-ring",
  a: "draw-arch",
  b: "draw-band",
  g: "draw-poly",
  t: "label",
};

const readStored = (key: string): Stored | undefined => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Stored) : undefined;
  } catch {
    return undefined;
  }
};
/** The panel's tabs, with their icons on the folded rail. */
const TABS = [
  ["things", MapPinIcon],
  ["settings", SettingsIcon],
] as const;
const PANEL_FOLDED_KEY = "gw:map-editor:panel-folded";
/** A card over the canvas, as the levels are. */
const CARD = "bg-card absolute z-10 rounded-xl border-2 shadow-[4px_4px_0_rgb(0_0_0/0.3)]";

export function MapEditor(props: MapEditorProps) {
  const { places, choices, stampChoices, presets, renderPin, storageKey } = props;
  const t = useTranslations();
  const colors = useMapColors();
  const [h, setH] = useState(() => history<MapDrawing>(EMPTY_MAP));
  const map = h.present;
  const change = (next: MapDrawing, key?: string) => setH((x) => commit(x, next, key, Date.now()));
  const [draft, setDraftState] = useState<Draft>({
    place: places[0]?.id ?? "",
    name: "",
    withoutPins: false,
  });
  const setDraft = (d: Partial<Draft>) => setDraftState((x) => ({ ...x, ...d }));
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("things");
  const [dialog, setDialog] = useState<"new" | "export" | null>(null);
  const [sel, setSel] = useState<Sel>(null);
  const [editing, setEditing] = useState<number | null>(null);
  // Typing stops when the label goes (an undo, another map loaded).
  if (editing !== null && !h.present.labels[editing]) setEditing(null);
  const [tool, setTool] = useState<Tool>("select");
  const [kind, setKind] = useState<ShapeKind>("floor");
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

  /** The editor set to a map, its floors shown from the first, fitted to the window. */
  const load = (next: MapDrawing) => {
    setH(history(next));
    setSel(null);
    const first = next.levels?.[0]?.id;
    setView(first ?? ALL_LEVELS);
    setFront(first ?? "");
    setFit((n) => n + 1);
  };
  useEffect(() => {
    const s = readStored(storageKey);
    if (s) setDraft({ place: s.place, name: s.name, withoutPins: s.withoutPins });
    load(s?.map ?? EMPTY_MAP);
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The draft is kept as it changes.
  useEffect(() => {
    if (!loaded) return;
    const id = setTimeout(
      () => localStorage.setItem(storageKey, JSON.stringify({ ...draft, map })),
      300,
    );
    return () => clearTimeout(id);
  }, [map, draft, loaded, storageKey]);

  const placeChoices = useMemo(() => choices[draft.place] ?? [], [choices, draft.place]);
  const placeStamps = useMemo(() => stampChoices[draft.place] ?? [], [stampChoices, draft.place]);
  const choiceOf = (pin: Pick<MapPin, "kind" | "id">) =>
    placeChoices.find((c) => c.kind === pin.kind && c.id === pin.id);

  const pickTool = (next: Tool) => {
    setTool(next);
    if (next !== "pin" && next !== "stamp") setArmed({});
  };
  const select = (next: Sel) => setSel(next);
  /** A click with a placing tool: the armed pin or stamp, or a new label, where the map was clicked. */
  const place = (at: Point) => {
    const lv = level ? { level } : {};
    if (tool === "pin" && armed.pin) {
      change({ ...map, pins: [...map.pins, { ...armed.pin, at, ...lv }] }, "place");
      select({ list: "pins", i: map.pins.length });
    } else if (tool === "stamp" && armed.stamp) {
      const s: MapStamp = { ...armed.stamp, at, ...lv };
      change({ ...map, stamps: [...(map.stamps ?? []), s] }, "place");
      select({ list: "stamps", i: map.stamps?.length ?? 0 });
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
  // The toolbar wraps when the canvas is narrow; a fitted map goes under it.
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [toolbarH, setToolbarH] = useState(56);
  useEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;
    const o = new ResizeObserver(() => setToolbarH(el.offsetHeight + 12));
    o.observe(el);
    return () => o.disconnect();
  }, []);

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
      {/* What is being drawn, and a new map. */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm">
          <span className="font-semibold">
            {places.find((x) => x.id === draft.place)?.name ?? draft.place}
          </span>
          <span className="text-muted-foreground">
            {" · "}
            {t(draft.withoutPins ? "mapEditor.mapKind.georama" : "mapEditor.mapKind.town")}
          </span>
        </p>
        <Button size="sm" variant="outline" onClick={() => setDialog("new")}>
          <PlusIcon />
          {t("mapEditor.new")}
        </Button>
      </div>
      <Modal open={dialog === "new"} onClose={() => setDialog(null)} title={t("mapEditor.new")}>
        <NewMapForm
          places={places}
          presets={presets}
          draft={draft}
          onCreate={(next, d) => {
            const drawn =
              map.shapes.length + map.labels.length + map.pins.length + (map.stamps?.length ?? 0);
            if (drawn && !confirm(t("mapEditor.replace"))) return;
            setDraft(d);
            load(next);
            setDialog(null);
          }}
        />
      </Modal>
      <Modal
        open={dialog === "export"}
        onClose={() => setDialog(null)}
        title={t("mapEditor.export")}
      >
        <ModuleTab
          map={map}
          draft={draft}
          setDraft={setDraft}
          options={props.exportOptions({
            place: places.find((p) => p.id === draft.place),
            name: draft.name,
            withoutPins: draft.withoutPins,
            choiceOf,
          })}
        />
      </Modal>
      <div className="flex h-[calc(100dvh-11rem)] min-h-[560px]">
        <section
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
              grid={grid.on ? grid.size : 0}
              level={level}
              selected={sel}
              colors={colors}
              reference={reference}
              fit={fit}
              inset={{ top: toolbarH + 12, right: panelRight, bottom: 12, left: 12 }}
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
            onAdd={() => {
              const added = addLevel(map, (n) => t("mapEditor.levelName", { n }));
              change(added.map);
              showLevel(added.id);
            }}
            onMove={(i, d) => change(moveLevel(map, i, d))}
            inUse={(id) =>
              [...map.shapes, ...(map.stamps ?? []), ...map.labels, ...map.pins].filter(
                (x) => x.level === id,
              ).length
            }
            onRemove={(i) => {
              const gone = levels[i]!.id;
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
            style={{ right: panelRight }}
            className={cn(
              CARD,
              "top-3 left-3 flex w-fit flex-wrap items-center gap-x-3 gap-y-2 px-2 py-1.5",
            )}
          >
            <div
              role="toolbar"
              aria-label={t("mapEditor.tools")}
              className="flex flex-wrap gap-0.5"
            >
              {TOOL_BUTTONS.map(({ id, tool: name, icon: Icon }) => {
                const label = t(`mapEditor.tool.${name}` as "mapEditor.tool.rect");
                return (
                  <Button
                    key={id}
                    size="icon-sm"
                    variant={tool === id ? "default" : "ghost"}
                    aria-pressed={tool === id}
                    aria-label={label}
                    title={label}
                    onClick={() => pickTool(id as Tool)}
                  >
                    <Icon />
                  </Button>
                );
              })}
            </div>
            {sel ? (
              <SelectionTools map={map} sel={sel} setSel={setSel} change={change} />
            ) : (
              <label className="flex items-center gap-1.5 text-xs">
                <span className="text-muted-foreground">{t("mapEditor.newKind")}</span>
                <NativeSelect
                  value={kind}
                  onChange={(e) => setKind(e.currentTarget.value as ShapeKind)}
                >
                  {SHAPE_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {t(`mapEditor.kind.${k}`)}
                    </option>
                  ))}
                </NativeSelect>
              </label>
            )}
            <label
              className="flex items-center gap-1.5 text-xs"
              title={t("mapEditor.gridAbout", { n: grid.size })}
            >
              <Checkbox
                checked={grid.on}
                onCheckedChange={(v) => setGrid((g) => ({ ...g, on: !!v }))}
              />
              {t("mapEditor.gridSize")}
              <NumInput
                min={1}
                value={grid.size}
                onChange={(n) => setGrid((g) => ({ ...g, size: n }))}
                className="h-7 w-14"
              />
            </label>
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
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={t("mapEditor.export")}
                title={t("mapEditor.export")}
                onClick={() => setDialog("export")}
              >
                <CodeIcon />
              </Button>
            </div>
          </div>
          {panelFolded ? (
            <aside
              aria-label={t("mapEditor.panel")}
              className={cn(CARD, "top-3 right-3 flex w-12 flex-col items-center gap-0.5 p-0.5")}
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
              className={cn(CARD, "top-3 right-3 bottom-3 flex w-80 flex-col overflow-hidden")}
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
                    stampKinds={props.stampKinds}
                    choices={placeChoices}
                    stampChoices={placeStamps}
                    armed={armed}
                    arm={(a, next) => {
                      setArmed(a);
                      setTool(next);
                    }}
                    reveal={reveal}
                    withPins={!draft.withoutPins}
                  />
                )}
                {tab === "settings" && (
                  <SettingsPanel
                    map={map}
                    change={change}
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
