// The map editor, on tldraw: draws a map's shapes, stamps, labels and pins, floor by floor, over a
// picture to trace (kept on the canvas only, never saved or written out), and writes the map as a
// module of helper calls. Nothing here names a game: what pins and stamps can stand for, the maps to
// start from and how pins are drawn are given by the page.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Tldraw,
  react,
  useValue,
  type Editor,
  type TLComponents,
  type TLUiOverrides,
} from "tldraw";
import "tldraw/tldraw.css";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import type { ExportOptions } from "@/lib/maps/export";
import type { MapDrawing, MapPin } from "@/lib/maps/shapes";
import type { StampName } from "@/lib/maps/stamps";
import {
  CanvasLookContext,
  SHAPE_UTILS,
  TOOLS,
  front$,
  height$,
  levels$,
  loadMap,
  lockFaded,
  readMap,
  shapeVisibility,
  view$,
  width$,
} from "./editor-canvas";
import { MapTab, ModuleTab, PickedTab, ThingsTab, ToolBar, type Draft } from "./editor-side";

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

/** The map's own box on the canvas: what is outside it is not on the map. */
function MapFrame() {
  const width = useValue("width", () => width$.get(), []);
  const height = useValue("height", () => height$.get(), []);
  return (
    <div
      className="border-muted-foreground/60 pointer-events-none absolute top-0 left-0 rounded-sm border-2 border-dashed"
      style={{ width, height }}
    />
  );
}

/** tldraw's own menus and panels are left out: the editor's are beside the canvas. */
const COMPONENTS: TLComponents = {
  ContextMenu: null,
  ActionsMenu: null,
  HelpMenu: null,
  MainMenu: null,
  StylePanel: null,
  PageMenu: null,
  Toolbar: null,
  KeyboardShortcutsDialog: null,
  QuickActions: null,
  HelperButtons: null,
  DebugPanel: null,
  DebugMenu: null,
  MenuPanel: null,
  TopPanel: null,
  SharePanel: null,
  ImageToolbar: null,
  RichTextToolbar: null,
  OnTheCanvas: MapFrame,
};

/** Of tldraw's tools only select and hand are kept: the editor's own draw the map. */
const OVERRIDES: TLUiOverrides = {
  tools: (_editor, tools) => ({ select: tools.select, hand: tools.hand }),
};

const readDraft = (key: string): (Draft & { map: MapDrawing }) | undefined => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Draft & { map: MapDrawing }) : undefined;
  } catch {
    // A draft that can't be read is left alone, and the editor starts empty.
    return undefined;
  }
};

export function MapEditor(props: MapEditorProps) {
  const { places, choices, stampChoices, presets, renderPin, storageKey } = props;
  const t = useTranslations();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [draft, setDraftState] = useState<Draft>({
    place: places[0]?.id ?? "",
    name: "",
    withoutPins: false,
  });
  const [tab, setTab] = useState<"map" | "things" | "picked" | "module">("things");
  // Bumped when the map changes, for the panels that read it (the module).
  const [, setRevision] = useState(0);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const setDraft = (d: Partial<Draft>) => setDraftState((x) => ({ ...x, ...d }));

  const placeChoices = useMemo(() => choices[draft.place] ?? [], [choices, draft.place]);
  const placeStamps = useMemo(() => stampChoices[draft.place] ?? [], [stampChoices, draft.place]);
  const look = useMemo(
    () => ({
      renderPin: (pin: MapPin) =>
        renderPin(
          pin,
          placeChoices.find((c) => c.kind === pin.kind && c.id === pin.id),
        ),
      nameOf: (kind: string, id: string | number) =>
        [...placeChoices, ...placeStamps].find((c) => c.kind === kind && c.id === id)?.name,
    }),
    [placeChoices, placeStamps, renderPin],
  );

  const read = (e: Editor) =>
    readMap(e, { width: width$.get(), height: height$.get(), levels: levels$.get() });

  /** The canvas set to a map, fitted to the window. */
  const show = (e: Editor, map: MapDrawing) => {
    loadMap(e, map);
    lockFaded(e);
    e.zoomToBounds({ x: -20, y: -20, w: map.width + 40, h: map.height + 40 }, { inset: 0 });
    setRevision((r) => r + 1);
  };

  const mount = (e: Editor) => {
    setEditor(e);
    e.updateInstanceState({ isGridMode: true });
    e.updateDocumentSettings({ gridSize: 12 });
    e.setColorMode(document.documentElement.classList.contains("dark") ? "dark" : "light");
    const saved = readDraft(storageKey);
    if (saved) setDraft({ place: saved.place, name: saved.name, withoutPins: saved.withoutPins });
    show(e, saved?.map ?? EMPTY_MAP);
  };

  // The draft is kept on every change the user makes, and the map's size and levels with it.
  useEffect(() => {
    if (!editor) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const keep = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        localStorage.setItem(
          storageKey,
          JSON.stringify({ ...draftRef.current, map: read(editor) }),
        );
        setRevision((r) => r + 1);
      }, 300);
    };
    const stop = editor.store.listen(keep, { scope: "document", source: "user" });
    let first = true;
    const stopSize = react("keep the map's size and levels", () => {
      width$.get();
      height$.get();
      levels$.get();
      if (!first) keep();
      first = false;
    });
    return () => {
      stop();
      stopSize();
      clearTimeout(timer);
    };
  }, [editor, storageKey]);

  // Things on faded floors are locked, so that only the floor in front can be picked.
  const view = useValue("view", () => view$.get(), []);
  const front = useValue("front", () => front$.get(), []);
  const levels = useValue("levels", () => levels$.get(), []);
  useEffect(() => {
    if (editor) lockFaded(editor);
  }, [editor, view, front, levels]);

  return (
    <CanvasLookContext.Provider value={look}>
      <div className="flex flex-col gap-2">
        <ToolBar editor={editor} />
        <div className="flex h-[calc(100dvh-15rem)] min-h-[520px] gap-3">
          <section
            aria-label={t("mapEditor.canvas")}
            className="relative min-w-0 flex-1 overflow-hidden rounded-lg border-2"
          >
            <Tldraw
              shapeUtils={SHAPE_UTILS}
              tools={TOOLS}
              components={COMPONENTS}
              overrides={OVERRIDES}
              getShapeVisibility={shapeVisibility}
              onMount={mount}
            />
          </section>
          <aside className="bg-card flex w-80 shrink-0 flex-col overflow-hidden rounded-lg border-2">
            <div role="tablist" className="flex border-b-2">
              {(["map", "things", "picked", "module"] as const).map((x) => (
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
              ))}
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
              {editor && tab === "map" && (
                <MapTab
                  editor={editor}
                  places={places}
                  presets={presets}
                  draft={draft}
                  setDraft={setDraft}
                  load={(map) => show(editor, map)}
                />
              )}
              {editor && tab === "things" && (
                <ThingsTab
                  editor={editor}
                  pinKinds={props.pinKinds}
                  stampKinds={props.stampKinds}
                  choices={placeChoices}
                  stampChoices={placeStamps}
                />
              )}
              {editor && tab === "picked" && (
                <PickedTab
                  editor={editor}
                  choices={placeChoices}
                  stampChoices={placeStamps}
                  pinKinds={props.pinKinds}
                  stampKinds={props.stampKinds}
                />
              )}
              {editor && tab === "module" && (
                <ModuleTab
                  map={read(editor)}
                  draft={draft}
                  setDraft={setDraft}
                  options={props.exportOptions({
                    place: places.find((p) => p.id === draft.place),
                    name: draft.name,
                    withoutPins: draft.withoutPins,
                    choiceOf: (pin) =>
                      placeChoices.find((c) => c.kind === pin.kind && c.id === pin.id),
                  })}
                />
              )}
            </div>
          </aside>
        </div>
      </div>
    </CanvasLookContext.Provider>
  );
}
