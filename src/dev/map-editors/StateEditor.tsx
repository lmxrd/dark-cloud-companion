// The map editor for comparing canvas libraries: the same toolbar and panels as the tldraw editor, but
// the map is plain state here (with an undo history of our own), and the canvas is given: Fabric or
// Konva. Pins are drawn over the canvas by the page's own marks. Served by the dev server only.
import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Redo2Icon, Undo2Icon, MaximizeIcon } from "lucide-react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { setField, shapeBounds, shapeFields } from "@/lib/maps/edit";
import { ALL_LEVELS } from "@/lib/maps/levels";
import {
  SHAPE_KINDS,
  type LabelAnchor,
  type MapDrawing,
  type MapPin,
  type Point,
  type ShapeKind,
} from "@/lib/maps/shapes";
import { STAMP_NAMES, type MapStamp, type StampLink, type StampName } from "@/lib/maps/stamps";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Field,
  GroupedOptions,
  ModuleTab,
  NumField,
  NumInput,
  Section,
  StampIcon,
  TOOL_BUTTONS,
  choiceLabel,
  keyOf,
  type Draft,
} from "@/components/maps/editor-side";
import { EMPTY_MAP, type MapEditorProps, type PinChoice } from "@/components/maps/MapEditor";
import { commit, history, redo, undo } from "./history";
import {
  PinLayer,
  useMapColors,
  type CanvasProps,
  type ListName,
  type Reference,
  type Sel,
  type Tool,
  type Viewport,
} from "./canvas";

type Armed = {
  pin?: { kind: string; id: string | number };
  stamp?: { stamp: StampName; link?: StampLink };
};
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
const entry = (map: MapDrawing, sel: Sel) =>
  sel ? ((map[sel.list] ?? []) as { level?: string }[])[sel.i] : undefined;
/** The map with one entry of a list replaced, or removed when `next` is null. */
function setEntry<T>(map: MapDrawing, list: ListName, i: number, next: T | null): MapDrawing {
  const xs = (map[list] ?? []) as T[];
  return {
    ...map,
    [list]: next === null ? xs.filter((_, j) => j !== i) : xs.map((x, j) => (j === i ? next : x)),
  };
}
const withLevel = <T extends { level?: string }>(x: T, level: string | undefined): T => {
  const { level: _, ...rest } = x;
  return (level ? { ...rest, level } : rest) as T;
};
/** Where an entry is, to bring it into view. */
function entryAt(map: MapDrawing, sel: Exclude<Sel, null>): Point {
  if (sel.list === "shapes") {
    const b = shapeBounds(map.shapes[sel.i]!);
    return [b.x + b.w / 2, b.y + b.h / 2];
  }
  if (sel.list === "labels") return [map.labels[sel.i]!.x, map.labels[sel.i]!.y];
  if (sel.list === "stamps") return map.stamps![sel.i]!.at;
  return map.pins[sel.i]!.at;
}

export function StateEditor({
  Canvas,
  library,
  ...props
}: MapEditorProps & { Canvas: ComponentType<CanvasProps>; library: string }) {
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
  const [tab, setTab] = useState<"map" | "things" | "picked" | "module">("things");
  const [sel, setSel] = useState<Sel>(null);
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
  const select = (next: Sel) => {
    setSel(next);
    if (next) setTab("picked");
  };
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

  const tabs = (["map", "things", "picked", "module"] as const).map((x) => (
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
      {/* The toolbar, as the tldraw editor's. */}
      <div className="bg-card flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border-2 px-2 py-1.5">
        <div role="toolbar" aria-label={t("mapEditor.tools")} className="flex flex-wrap gap-0.5">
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
        <label className="flex items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">{t("mapEditor.newKind")}</span>
          <NativeSelect value={kind} onChange={(e) => setKind(e.currentTarget.value as ShapeKind)}>
            {SHAPE_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`mapEditor.kind.${k}`)}
              </option>
            ))}
          </NativeSelect>
        </label>
        {levels.length > 1 && (
          <div
            role="radiogroup"
            aria-label={t("mapEditor.level")}
            className="flex rounded-lg border-2 p-0.5"
          >
            {[...levels, { id: ALL_LEVELS, name: t("mapEditor.allLevels") }].map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={view === l.id}
                onClick={() => showLevel(l.id)}
                className={cn(
                  "rounded-md px-2 py-0.5 text-xs font-semibold",
                  view === l.id ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                )}
              >
                {l.name}
              </button>
            ))}
          </div>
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
        </div>
      </div>
      <div className="flex h-[calc(100dvh-15rem)] min-h-[520px] gap-3">
        <section
          aria-label={t("mapEditor.canvas")}
          data-library={library}
          className="bg-background relative min-w-0 flex-1 overflow-hidden rounded-lg border-2"
        >
          {colors && loaded && (
            <Canvas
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
              focus={focus}
              onSelect={select}
              onChange={change}
              onPlace={place}
              onTool={pickTool}
              onViewport={setViewport}
              onReference={setReference}
            />
          )}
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
        </section>
        <aside className="bg-card flex w-80 shrink-0 flex-col overflow-hidden rounded-lg border-2">
          <div role="tablist" className="flex border-b-2">
            {tabs}
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
            {tab === "map" && (
              <MapPanel
                map={map}
                change={change}
                load={load}
                places={places}
                presets={presets}
                draft={draft}
                setDraft={setDraft}
                view={view}
                front={front}
                setView={setView}
                setFront={setFront}
                reference={reference}
                setReference={setReference}
              />
            )}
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
              />
            )}
            {tab === "picked" && (
              <PickedPanel
                map={map}
                sel={sel}
                setSel={setSel}
                change={change}
                choices={placeChoices}
                stampChoices={placeStamps}
                pinKinds={props.pinKinds}
                stampKinds={props.stampKinds}
              />
            )}
            {tab === "module" && (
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
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

// ─── the map ──────────────────────────────────────────────────────────────────────────────────────

function MapPanel(p: {
  map: MapDrawing;
  change: (m: MapDrawing) => void;
  load: (m: MapDrawing) => void;
  places: MapEditorProps["places"];
  presets: MapEditorProps["presets"];
  draft: Draft;
  setDraft: (d: Partial<Draft>) => void;
  view: string;
  front: string;
  setView: (v: string) => void;
  setFront: (v: string) => void;
  reference: Reference | null;
  setReference: (r: Reference | null) => void;
}) {
  const t = useTranslations();
  const { map, change } = p;
  const levels = map.levels ?? [];
  const all = [...map.shapes, ...(map.stamps ?? []), ...map.labels, ...map.pins];
  const used = (id: string) => all.filter((x) => x.level === id).length;
  const everywhere = all.filter((x) => !x.level).length;
  const target = levels.find((l) => l.id === p.front) ?? levels[0];
  const replace = (next: MapDrawing, d: Partial<Draft>) => {
    if (all.length && !confirm(t("mapEditor.replace"))) return;
    p.setDraft(d);
    p.load(next);
  };
  /** Every list with its entries' levels changed by `f`. */
  const relevel = (m: MapDrawing, f: (level?: string) => string | undefined): MapDrawing => ({
    ...m,
    shapes: m.shapes.map((x) => withLevel(x, f(x.level))),
    stamps: (m.stamps ?? []).map((x) => withLevel(x, f(x.level))),
    labels: m.labels.map((x) => withLevel(x, f(x.level))),
    pins: m.pins.map((x) => withLevel(x, f(x.level))),
  });
  const setLevels = (next: typeof levels, m = map) => change({ ...m, levels: next });
  const add = (file: File) => {
    const src = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () =>
      p.setReference({
        src,
        w: img.naturalWidth,
        h: img.naturalHeight,
        x: 0,
        y: 0,
        scale: map.width / img.naturalWidth,
        opacity: 0.5,
        locked: true,
      });
    img.src = src;
  };
  return (
    <>
      <Section title={t("mapEditor.map")}>
        <Field label={t("mapEditor.place")}>
          <NativeSelect
            value={p.draft.place}
            onChange={(e) => p.setDraft({ place: e.currentTarget.value })}
          >
            <GroupedOptions
              items={p.places}
              group={(x) => x.group}
              value={(x) => x.id}
              label={(x) => x.name}
            />
          </NativeSelect>
        </Field>
        <div className="flex items-end gap-2">
          <Field label={t("mapEditor.load")}>
            <NativeSelect
              value=""
              onChange={(e) => {
                const x = p.presets.find((y) => y.id === e.currentTarget.value);
                if (x) replace(x.map, { place: x.place, name: x.id, withoutPins: !!x.withoutPins });
              }}
            >
              <option value="">{t("mapEditor.loadPick")}</option>
              <GroupedOptions
                items={p.presets}
                group={(x) => p.places.find((y) => y.id === x.place)?.group}
                value={(x) => x.id}
                label={(x) => x.name}
              />
            </NativeSelect>
          </Field>
          <Button size="sm" variant="outline" onClick={() => replace(EMPTY_MAP, { name: "" })}>
            {t("mapEditor.new")}
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <NumField
            label={t("mapEditor.width")}
            value={map.width}
            onChange={(n) => n > 0 && change({ ...map, width: n })}
          />
          <NumField
            label={t("mapEditor.height")}
            value={map.height}
            onChange={(n) => n > 0 && change({ ...map, height: n })}
          />
        </div>
      </Section>
      <Section
        title={t("mapEditor.levels", { n: levels.length })}
        about={t("mapEditor.levelsAbout")}
      >
        {levels.map((l, i) => (
          <div key={i} className="flex items-end gap-1">
            <div className="w-16">
              <Field label={t("mapEditor.levelId")}>
                <Input
                  defaultValue={l.id}
                  onBlur={(e) => {
                    const id = e.currentTarget.value.trim();
                    if (!id || id === l.id || levels.some((x) => x.id === id)) return;
                    const moved = relevel(map, (lv) => (lv === l.id ? id : lv));
                    setLevels(
                      levels.map((x, j) => (j === i ? { ...x, id } : x)),
                      moved,
                    );
                    if (p.view === l.id) p.setView(id);
                    if (p.front === l.id) p.setFront(id);
                  }}
                  className="h-8"
                />
              </Field>
            </div>
            <Field label={t("mapEditor.levelTitle")}>
              <Input
                value={l.name}
                onChange={(e) =>
                  setLevels(
                    levels.map((x, j) => (j === i ? { ...x, name: e.currentTarget.value } : x)),
                  )
                }
                className="h-8"
              />
            </Field>
            {(
              [
                [-1, "↑", t("mapEditor.levelUp"), i === 0],
                [1, "↓", t("mapEditor.levelDown"), i === levels.length - 1],
              ] as const
            ).map(([d, mark, label, off]) => (
              <Button
                key={d}
                size="icon-sm"
                variant="ghost"
                disabled={off}
                aria-label={label}
                onClick={() => {
                  const next = [...levels];
                  [next[i], next[i + d]] = [next[i + d]!, next[i]!];
                  setLevels(next);
                }}
              >
                {mark}
              </Button>
            ))}
            <Button
              size="icon-sm"
              variant="ghost"
              disabled={used(l.id) > 0}
              aria-label={t("mapEditor.levelRemove")}
              title={
                used(l.id)
                  ? t("mapEditor.levelInUse", { n: used(l.id) })
                  : t("mapEditor.levelRemove")
              }
              onClick={() => setLevels(levels.filter((_, j) => j !== i))}
            >
              ×
            </Button>
          </div>
        ))}
        {target && everywhere > 0 && (
          <div className="bg-muted/60 flex flex-col gap-1.5 rounded-md p-2 text-xs">
            <p>{t("mapEditor.onEveryLevel", { n: everywhere })}</p>
            <Button
              size="sm"
              variant="outline"
              className="self-start"
              onClick={() => change(relevel(map, (lv) => lv ?? target.id))}
            >
              {t("mapEditor.moveToLevel", { level: target.name })}
            </Button>
          </div>
        )}
        <Button
          size="sm"
          variant="outline"
          className="self-start"
          onClick={() => {
            let n = levels.length + 1;
            while (levels.some((l) => l.id === `l${n}`)) n++;
            const id = `l${n}`;
            const next = [...levels, { id, name: t("mapEditor.levelName", { n }) }];
            // A map's first level takes what is drawn already.
            setLevels(next, levels.length === 0 ? relevel(map, (lv) => lv ?? id) : map);
            if (!p.front || levels.length === 0) p.setFront(id);
            if (levels.length === 0) p.setView(id);
          }}
        >
          {t("mapEditor.levelAdd")}
        </Button>
      </Section>
      <Section title={t("mapEditor.reference")} about={t("mapEditor.referenceAbout")}>
        <Input
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (f) add(f);
          }}
        />
        {p.reference && (
          <>
            <label className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground w-14">{t("mapEditor.referenceOpacity")}</span>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={p.reference.opacity}
                onChange={(e) =>
                  p.setReference({ ...p.reference!, opacity: e.currentTarget.valueAsNumber })
                }
                className="accent-primary flex-1"
              />
            </label>
            <label className="flex items-center gap-2 text-xs">
              <Checkbox
                checked={p.reference.locked}
                onCheckedChange={(v) => p.setReference({ ...p.reference!, locked: !!v })}
              />
              {t("mapEditor.referenceLock")}
            </label>
            <Button
              size="sm"
              variant="outline"
              className="self-start"
              onClick={() => p.setReference(null)}
            >
              {t("mapEditor.referenceRemove")}
            </Button>
          </>
        )}
      </Section>
    </>
  );
}

// ─── the things to pin and stamp ──────────────────────────────────────────────────────────────────

function ThingsPanel(p: {
  map: MapDrawing;
  pinKinds: MapEditorProps["pinKinds"];
  stampKinds: MapEditorProps["stampKinds"];
  choices: PinChoice[];
  stampChoices: MapEditorProps["stampChoices"][string];
  armed: Armed;
  arm: (a: Armed, tool: Tool) => void;
  reveal: (s: Exclude<Sel, null>) => void;
}) {
  const t = useTranslations();
  const [pinKind, setPinKind] = useState(p.pinKinds[0]?.kind ?? "");
  const pins = new Map(p.map.pins.map((x, i) => [keyOf(x.kind, x.id), i]));
  const stamped = new Map(
    (p.map.stamps ?? []).flatMap((x, i) =>
      x.link ? [[keyOf(x.link.kind, x.link.id), i] as const] : [],
    ),
  );
  const ofKind = p.choices.filter((c) => c.kind === pinKind);
  const armedKey = p.armed.pin
    ? keyOf(p.armed.pin.kind, p.armed.pin.id)
    : p.armed.stamp?.link
      ? keyOf(p.armed.stamp.link.kind, p.armed.stamp.link.id)
      : "";
  const row = (key: string, placed: boolean, onClick: () => void, children: ReactNode) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-xs",
        armedKey === key ? "bg-primary text-primary-foreground" : "hover:bg-muted",
        placed && armedKey !== key && "text-muted-foreground",
      )}
    >
      {children}
      {placed && <span className="ml-auto">✓</span>}
    </button>
  );
  return (
    <>
      {(p.armed.pin || p.armed.stamp) && (
        <p className="bg-primary/15 rounded-md px-2 py-1.5 text-xs">{t("mapEditor.armed")}</p>
      )}
      <Section title={t("mapEditor.pins")} about={t("mapEditor.pinsAbout")}>
        <div className="flex items-center gap-2">
          <NativeSelect value={pinKind} onChange={(e) => setPinKind(e.currentTarget.value)}>
            {p.pinKinds.map((k) => (
              <option key={k.kind} value={k.kind}>
                {k.label} ({p.choices.filter((c) => c.kind === k.kind).length})
              </option>
            ))}
          </NativeSelect>
          <span className="text-muted-foreground text-xs">
            {t("mapEditor.pinned", {
              done: ofKind.filter((c) => pins.has(keyOf(c.kind, c.id))).length,
              total: ofKind.length,
            })}
          </span>
        </div>
        {ofKind.length === 0 && (
          <p className="text-muted-foreground text-xs">{t("mapEditor.noThings")}</p>
        )}
        <div className="flex flex-col">
          {ofKind.map((c) => {
            const k = keyOf(c.kind, c.id);
            const at = pins.get(k);
            return row(
              k,
              at !== undefined,
              () =>
                at !== undefined
                  ? p.reveal({ list: "pins", i: at })
                  : p.arm({ pin: { kind: c.kind, id: c.id } }, "pin"),
              <span>{choiceLabel(c)}</span>,
            );
          })}
        </div>
      </Section>
      {p.stampKinds.map((sk) => {
        const list = p.stampChoices.filter((c) => c.kind === sk.kind);
        return (
          <Section key={sk.kind} title={sk.label} about={t("mapEditor.stampsLinkedAbout")}>
            <span className="text-muted-foreground text-xs">
              {t("mapEditor.stamped", {
                done: list.filter((c) => stamped.has(keyOf(c.kind, c.id))).length,
                total: list.length,
              })}
            </span>
            {list.length === 0 && (
              <p className="text-muted-foreground text-xs">{t("mapEditor.noThings")}</p>
            )}
            <div className="flex flex-col">
              {list.map((c) => {
                const k = keyOf(c.kind, c.id);
                const at = stamped.get(k);
                return row(
                  k,
                  at !== undefined,
                  () =>
                    at !== undefined
                      ? p.reveal({ list: "stamps", i: at })
                      : p.arm(
                          { stamp: { stamp: c.stamp, link: { kind: c.kind, id: c.id } } },
                          "stamp",
                        ),
                  <>
                    <StampIcon name={c.stamp} className="size-5" />
                    <span>{c.name}</span>
                  </>,
                );
              })}
            </div>
          </Section>
        );
      })}
      <Section title={t("mapEditor.stamps")} about={t("mapEditor.stampsAbout")}>
        <div className="grid grid-cols-5 gap-1">
          {STAMP_NAMES.map((n) => {
            const label = t(`mapEditor.stamp.${n}`);
            return (
              <button
                key={n}
                type="button"
                title={label}
                aria-label={label}
                onClick={() => p.arm({ stamp: { stamp: n } }, "stamp")}
                className={cn(
                  "flex items-center justify-center rounded-md border-2 p-1",
                  p.armed.stamp && !p.armed.stamp.link && p.armed.stamp.stamp === n
                    ? "border-primary bg-primary/15"
                    : "hover:bg-muted border-transparent",
                )}
              >
                <StampIcon name={n} />
              </button>
            );
          })}
        </div>
      </Section>
    </>
  );
}

// ─── what is picked ───────────────────────────────────────────────────────────────────────────────

function PickedPanel(p: {
  map: MapDrawing;
  sel: Sel;
  setSel: (s: Sel) => void;
  change: (m: MapDrawing, key?: string) => void;
  choices: PinChoice[];
  stampChoices: MapEditorProps["stampChoices"][string];
  pinKinds: MapEditorProps["pinKinds"];
  stampKinds: MapEditorProps["stampKinds"];
}) {
  const t = useTranslations();
  const { map, sel, change } = p;
  const e = entry(map, sel);
  if (!sel || !e)
    return <p className="text-muted-foreground text-xs">{t("mapEditor.nothingPicked")}</p>;
  const set = <T,>(next: T, key?: string) => change(setEntry(map, sel.list, sel.i, next), key);
  const levels = map.levels ?? [];
  const levelField = levels.length > 0 && (
    <Field label={t("mapEditor.level")}>
      <NativeSelect
        value={e.level ?? ""}
        onChange={(ev) => set(withLevel(e, ev.currentTarget.value || undefined))}
      >
        <option value="">{t("mapEditor.everyLevel")}</option>
        {levels.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
  const xs = (map[sel.list] ?? []) as unknown[];
  const reorder = (to: number) => {
    const next = xs.filter((_, j) => j !== sel.i);
    next.splice(to, 0, xs[sel.i]);
    change({ ...map, [sel.list]: next });
    p.setSel({ list: sel.list, i: to });
  };
  const actions = (
    <div className="flex flex-wrap gap-1">
      <Button size="sm" variant="outline" onClick={() => reorder(xs.length - 1)}>
        {t("mapEditor.toFront")}
      </Button>
      <Button size="sm" variant="outline" onClick={() => reorder(0)}>
        {t("mapEditor.toBack")}
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          const copy = structuredClone(e) as never;
          change({ ...map, [sel.list]: [...xs, copy] });
          p.setSel({ list: sel.list, i: xs.length });
        }}
      >
        {t("mapEditor.duplicate")}
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          change(setEntry(map, sel.list, sel.i, null));
          p.setSel(null);
        }}
      >
        {t("mapEditor.delete")}
      </Button>
    </div>
  );
  if (sel.list === "shapes") {
    const spec = map.shapes[sel.i]!;
    return (
      <Section title={`${t("mapEditor.shape")}: ${t(`mapEditor.tool.${spec.type}`)}`}>
        <Field label={t("mapEditor.kind")}>
          <NativeSelect
            value={spec.kind}
            onChange={(ev) => set({ ...spec, kind: ev.currentTarget.value as ShapeKind })}
          >
            {SHAPE_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`mapEditor.kind.${k}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {levelField}
        <div className="grid grid-cols-3 gap-2">
          {shapeFields(spec).map((f) => (
            <NumField
              key={f}
              label={f}
              value={(spec as unknown as Record<string, number>)[f]!}
              onChange={(n) => set(setField(spec, f, n), `field-${f}`)}
            />
          ))}
        </div>
        {spec.type === "poly" && (
          <p className="text-muted-foreground text-xs">{t("mapEditor.polyAbout")}</p>
        )}
        {actions}
      </Section>
    );
  }
  if (sel.list === "stamps") {
    const s = map.stamps![sel.i]!;
    const linkValue = s.link ? keyOf(s.link.kind, s.link.id) : "";
    return (
      <Section title={`${t("mapEditor.stamp")}: ${t(`mapEditor.stamp.${s.stamp}`)}`}>
        <Field label={t("mapEditor.stamp")}>
          <NativeSelect
            value={s.stamp}
            onChange={(ev) => set({ ...s, stamp: ev.currentTarget.value as StampName })}
          >
            {STAMP_NAMES.map((n) => (
              <option key={n} value={n}>
                {t(`mapEditor.stamp.${n}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t("mapEditor.link")}>
          <NativeSelect
            value={linkValue}
            onChange={(ev) => {
              const c = p.stampChoices.find((x) => keyOf(x.kind, x.id) === ev.currentTarget.value);
              const { link: _, ...rest } = s;
              set(c ? { ...rest, link: { kind: c.kind, id: c.id } } : rest);
            }}
          >
            <option value="">{t("mapEditor.noLink")}</option>
            {p.stampKinds.map((k) => (
              <optgroup key={k.kind} label={k.label}>
                {p.stampChoices
                  .filter((c) => c.kind === k.kind)
                  .map((c) => (
                    <option key={keyOf(c.kind, c.id)} value={keyOf(c.kind, c.id)}>
                      {c.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </NativeSelect>
        </Field>
        {levelField}
        <div className="grid grid-cols-2 gap-2">
          <NumField
            label="x"
            value={s.at[0]}
            onChange={(n) => set({ ...s, at: [n, s.at[1]] }, "x")}
          />
          <NumField
            label="y"
            value={s.at[1]}
            onChange={(n) => set({ ...s, at: [s.at[0], n] }, "y")}
          />
          <NumField
            label={t("mapEditor.rotate")}
            value={s.rotate ?? 0}
            step={15}
            onChange={(n) => set({ ...s, rotate: n || undefined }, "rotate")}
          />
          <NumField
            label={t("mapEditor.scale")}
            value={s.scale ?? 1}
            step={0.1}
            onChange={(n) => n > 0 && set({ ...s, scale: n === 1 ? undefined : n }, "scale")}
          />
        </div>
        {actions}
      </Section>
    );
  }
  if (sel.list === "pins") {
    const pin = map.pins[sel.i]!;
    return (
      <Section title={t("mapEditor.tool.pin")}>
        <Field label={t("mapEditor.pinKind")}>
          <NativeSelect
            value={pin.kind}
            onChange={(ev) => set({ ...pin, kind: ev.currentTarget.value, id: "" })}
          >
            {p.pinKinds.map((k) => (
              <option key={k.kind} value={k.kind}>
                {k.label}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t("mapEditor.pinThing")}>
          <NativeSelect
            value={String(pin.id)}
            onChange={(ev) => {
              const c = p.choices.find(
                (x) => x.kind === pin.kind && String(x.id) === ev.currentTarget.value,
              );
              if (c) set({ ...pin, id: c.id });
            }}
          >
            {pin.id === "" && <option value="">{t("mapEditor.unchosen")}</option>}
            {p.choices
              .filter((c) => c.kind === pin.kind)
              .map((c) => (
                <option key={String(c.id)} value={String(c.id)}>
                  {choiceLabel(c)}
                </option>
              ))}
          </NativeSelect>
        </Field>
        {levelField}
        <p className="text-muted-foreground text-xs tabular-nums">
          {Math.round(pin.at[0])}, {Math.round(pin.at[1])}
        </p>
        {actions}
      </Section>
    );
  }
  const l = map.labels[sel.i]!;
  return (
    <Section title={t("mapEditor.tool.label")}>
      <Field label={t("mapEditor.text")}>
        <Input
          value={l.text}
          onChange={(ev) => set({ ...l, text: ev.currentTarget.value }, "text")}
        />
      </Field>
      <Field label={t("mapEditor.anchor")}>
        <NativeSelect
          value={l.anchor ?? "middle"}
          onChange={(ev) => set({ ...l, anchor: ev.currentTarget.value as LabelAnchor })}
        >
          {(["start", "middle", "end"] as const).map((a) => (
            <option key={a} value={a}>
              {t(`mapEditor.anchor.${a}`)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {levelField}
      {actions}
    </Section>
  );
}
