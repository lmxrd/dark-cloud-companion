// The map editor's toolbar and side panels: the map (its place, size, floors and picture to trace),
// the things to pin and stamp, what is picked, and the module the map is written as.
import { useMemo, useState, type ReactNode } from "react";
import {
  CircleDotIcon,
  CircleIcon,
  CopyIcon,
  DownloadIcon,
  EggIcon,
  HandIcon,
  HexagonIcon,
  MaximizeIcon,
  MinusIcon,
  MousePointer2Icon,
  PentagonIcon,
  RainbowIcon,
  Redo2Icon,
  SquareIcon,
  TypeIcon,
  Undo2Icon,
  type LucideIcon,
} from "lucide-react";
import { AssetRecordType, createShapeId, useValue, type Editor, type TLImageShape } from "tldraw";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { setField, shapeFields } from "@/lib/maps/edit";
import { fileName, mapSource, type ExportOptions } from "@/lib/maps/export";
import { ALL_LEVELS } from "@/lib/maps/levels";
import { SHAPE_KINDS, type LabelAnchor, type MapDrawing, type ShapeKind } from "@/lib/maps/shapes";
import { STAMP_NAMES, STAMPS, type StampName } from "@/lib/maps/stamps";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { MapShapes } from "./MapLayers";
import {
  armedPin$,
  armedStamp$,
  front$,
  height$,
  isMapThing,
  kind$,
  levels$,
  lockFaded,
  pinAt,
  setLabelAnchor,
  setLabelText,
  setLevel,
  setSpec,
  setStamp,
  specOf,
  stampOf,
  thingLevel,
  view$,
  width$,
  type MapThing,
  type PinS,
  type StampS,
} from "./editor-canvas";
import type { EditorPlace, EditorPreset, KindInfo, PinChoice, StampChoice } from "./MapEditor";

/** What is kept with the map between visits: what it is of and the module's name. */
export type Draft = { place: string; name: string; withoutPins: boolean };

// ─── small parts ──────────────────────────────────────────────────────────────────────────────────

export function Section({
  title,
  children,
  about,
}: {
  title: string;
  children: ReactNode;
  about?: string;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-heading text-sm font-extrabold tracking-tight">{title}</h3>
      {about && <p className="text-muted-foreground text-xs">{about}</p>}
      {children}
    </section>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-0.5">
      <span className="text-muted-foreground text-xs">{label}</span>
      {children}
    </label>
  );
}

/** A number field that can be cleared and typed afresh: what is typed is kept while it has focus, and
 *  each number it makes is passed on; leaving it shows the value again. */
export function NumInput({
  value,
  onChange,
  step = 1,
  min,
  className,
}: {
  value: number;
  onChange: (n: number) => void;
  step?: number;
  min?: number;
  className?: string;
}) {
  const shown = Number.isFinite(value) ? String(Math.round(value * 100) / 100) : "";
  const [text, setText] = useState<string | null>(null);
  return (
    <Input
      type="number"
      step={step}
      min={min}
      value={text ?? shown}
      onFocus={() => setText(shown)}
      onBlur={() => setText(null)}
      onChange={(e) => {
        setText(e.currentTarget.value);
        const n = e.currentTarget.valueAsNumber;
        if (Number.isFinite(n) && (min === undefined || n >= min)) onChange(n);
      }}
      className={cn("h-8 tabular-nums", className)}
    />
  );
}

export function NumField({
  label,
  value,
  onChange,
  step = 1,
  min,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  step?: number;
  min?: number;
}) {
  return (
    <Field label={label}>
      <NumInput value={value} onChange={onChange} step={step} min={min} />
    </Field>
  );
}

/** A stamp's drawing, small, for a button. */
export function StampIcon({ name, className }: { name: StampName; className?: string }) {
  const d = STAMPS[name];
  const m = Math.max(d.w, d.h) / 2 + 2;
  return (
    <svg
      viewBox={`${-m} ${-m} ${2 * m} ${2 * m}`}
      className={cn("size-7 shrink-0", className)}
      aria-hidden
    >
      <MapShapes shapes={d.shapes} />
    </svg>
  );
}

/** Options, under a heading for each run of one group (those without a group first, bare). */
export function GroupedOptions<T>({
  items,
  group,
  value,
  label,
}: {
  items: T[];
  group: (x: T) => string | undefined;
  value: (x: T) => string;
  label: (x: T) => string;
}) {
  const runs: { group?: string; items: T[] }[] = [];
  for (const x of items) {
    const g = group(x);
    const last = runs.at(-1);
    if (last && last.group === g) last.items.push(x);
    else runs.push({ group: g, items: [x] });
  }
  return runs.map((r, i) => {
    const options = r.items.map((x) => (
      <option key={value(x)} value={value(x)}>
        {label(x)}
      </option>
    ));
    return r.group ? (
      <optgroup key={`${r.group}-${i}`} label={r.group}>
        {options}
      </optgroup>
    ) : (
      options
    );
  });
}

export const choiceLabel = (c: { n?: number; name: string }) =>
  c.n !== undefined ? `${c.n}. ${c.name}` : c.name;
export const keyOf = (kind: string, id: string | number) => `${kind}:${id}`;

/** A thing on the canvas brought into view: its floor shown, picked and centred. */
function reveal(editor: Editor, s: MapThing) {
  const level = thingLevel(s);
  if (level && view$.get() !== ALL_LEVELS && view$.get() !== level) {
    view$.set(level);
    front$.set(level);
  } else if (level && view$.get() === ALL_LEVELS) front$.set(level);
  editor.setCurrentTool("select");
  editor.select(s.id);
  const b = editor.getShapePageBounds(s.id);
  if (b) editor.centerOnPoint(b.center, { animation: { duration: 200 } });
}

// ─── the toolbar ──────────────────────────────────────────────────────────────────────────────────

export const TOOL_BUTTONS: { id: string; tool: string; icon: LucideIcon }[] = [
  { id: "select", tool: "select", icon: MousePointer2Icon },
  { id: "hand", tool: "hand", icon: HandIcon },
  { id: "draw-rect", tool: "rect", icon: SquareIcon },
  { id: "draw-circle", tool: "circle", icon: CircleIcon },
  { id: "draw-ellipse", tool: "ellipse", icon: EggIcon },
  { id: "draw-polygon", tool: "polygon", icon: HexagonIcon },
  { id: "draw-ring", tool: "ring", icon: CircleDotIcon },
  { id: "draw-arch", tool: "arch", icon: RainbowIcon },
  { id: "draw-band", tool: "band", icon: MinusIcon },
  { id: "draw-poly", tool: "poly", icon: PentagonIcon },
  { id: "label", tool: "label", icon: TypeIcon },
];

export function ToolBar({ editor }: { editor: Editor | null }) {
  const t = useTranslations();
  const tool = useValue("tool", () => editor?.getCurrentToolId() ?? "select", [editor]);
  const kind = useValue("kind", () => kind$.get(), []);
  const levels = useValue("levels", () => levels$.get(), []);
  const view = useValue("view", () => view$.get(), []);
  const grid = useValue("grid", () => editor?.getInstanceState().isGridMode ?? true, [editor]);
  const gridSize = useValue("grid size", () => editor?.getDocumentSettings().gridSize ?? 12, [
    editor,
  ]);
  const canUndo = useValue("undo", () => editor?.getCanUndo() ?? false, [editor]);
  const canRedo = useValue("redo", () => editor?.getCanRedo() ?? false, [editor]);
  const showLevel = (id: string) => {
    view$.set(id);
    if (id !== ALL_LEVELS) front$.set(id);
    editor?.selectNone();
  };
  return (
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
              onClick={() => editor?.setCurrentTool(id)}
            >
              <Icon />
            </Button>
          );
        })}
      </div>
      <label className="flex items-center gap-1.5 text-xs">
        <span className="text-muted-foreground">{t("mapEditor.newKind")}</span>
        <NativeSelect value={kind} onChange={(e) => kind$.set(e.currentTarget.value as ShapeKind)}>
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
        title={t("mapEditor.gridAbout", { n: gridSize })}
      >
        <Checkbox
          checked={grid}
          onCheckedChange={(v) => editor?.updateInstanceState({ isGridMode: !!v })}
        />
        {t("mapEditor.gridSize")}
        <NumInput
          min={1}
          value={gridSize}
          onChange={(n) => editor?.updateDocumentSettings({ gridSize: n })}
          className="h-7 w-14"
        />
      </label>
      <div className="ml-auto flex gap-0.5">
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={!canUndo}
          aria-label={t("mapEditor.undo")}
          title={t("mapEditor.undo")}
          onClick={() => editor?.undo()}
        >
          <Undo2Icon />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={!canRedo}
          aria-label={t("mapEditor.redo")}
          title={t("mapEditor.redo")}
          onClick={() => editor?.redo()}
        >
          <Redo2Icon />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t("mapEditor.fit")}
          title={t("mapEditor.fit")}
          onClick={() =>
            editor?.zoomToBounds(
              { x: -20, y: -20, w: width$.get() + 40, h: height$.get() + 40 },
              { inset: 0, animation: { duration: 200 } },
            )
          }
        >
          <MaximizeIcon />
        </Button>
      </div>
    </div>
  );
}

// ─── the map ──────────────────────────────────────────────────────────────────────────────────────

export function MapTab({
  editor,
  places,
  presets,
  draft,
  setDraft,
  load,
}: {
  editor: Editor;
  places: EditorPlace[];
  presets: EditorPreset[];
  draft: Draft;
  setDraft: (d: Partial<Draft>) => void;
  load: (map: MapDrawing) => void;
}) {
  const t = useTranslations();
  const width = useValue("width", () => width$.get(), []);
  const height = useValue("height", () => height$.get(), []);
  const replace = (map: MapDrawing, d: Partial<Draft>) => {
    if (editor.getCurrentPageShapes().some(isMapThing) && !confirm(t("mapEditor.replace"))) return;
    setDraft(d);
    load(map);
  };
  return (
    <>
      <Section title={t("mapEditor.map")}>
        <Field label={t("mapEditor.place")}>
          <NativeSelect
            value={draft.place}
            onChange={(e) => setDraft({ place: e.currentTarget.value })}
          >
            <GroupedOptions
              items={places}
              group={(p) => p.group}
              value={(p) => p.id}
              label={(p) => p.name}
            />
          </NativeSelect>
        </Field>
        <div className="flex items-end gap-2">
          <Field label={t("mapEditor.load")}>
            <NativeSelect
              value=""
              onChange={(e) => {
                const p = presets.find((x) => x.id === e.currentTarget.value);
                if (p) replace(p.map, { place: p.place, name: p.id, withoutPins: !!p.withoutPins });
              }}
            >
              <option value="">{t("mapEditor.loadPick")}</option>
              <GroupedOptions
                items={presets}
                group={(p) => places.find((x) => x.id === p.place)?.group}
                value={(p) => p.id}
                label={(p) => p.name}
              />
            </NativeSelect>
          </Field>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              replace({ width: 820, height: 540, shapes: [], labels: [], pins: [] }, { name: "" })
            }
          >
            {t("mapEditor.new")}
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <NumField
            label={t("mapEditor.width")}
            value={width}
            onChange={(n) => n > 0 && width$.set(n)}
          />
          <NumField
            label={t("mapEditor.height")}
            value={height}
            onChange={(n) => n > 0 && height$.set(n)}
          />
        </div>
      </Section>
      <LevelsSection editor={editor} />
      <ReferenceSection editor={editor} />
    </>
  );
}

function LevelsSection({ editor }: { editor: Editor }) {
  const t = useTranslations();
  const levels = useValue("levels", () => levels$.get(), []);
  const things = useValue("things", () => editor.getCurrentPageShapes().filter(isMapThing), [
    editor,
  ]);
  const used = (id: string) => things.filter((s) => thingLevel(s) === id).length;
  const set = (next: typeof levels) => levels$.set(next);
  const rename = (i: number, id: string) => {
    const old = levels[i]!.id;
    if (!id || levels.some((l, j) => j !== i && l.id === id)) return;
    set(levels.map((l, j) => (j === i ? { ...l, id } : l)));
    // Everything on the level goes with it.
    editor.run(() =>
      things.filter((s) => thingLevel(s) === old).forEach((s) => setLevel(editor, s, id)),
    );
    if (view$.get() === old) view$.set(id);
    if (front$.get() === old) front$.set(id);
  };
  const everywhere = things.filter((s) => !thingLevel(s));
  /** The things on every level put on one. */
  const moveTo = (id: string) => {
    editor.markHistoryStoppingPoint("to level");
    editor.run(() => everywhere.forEach((s) => setLevel(editor, s, id)), { ignoreShapeLock: true });
    lockFaded(editor);
  };
  const target = levels.find((l) => l.id === front$.get()) ?? levels[0];
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= levels.length) return;
    const next = [...levels];
    [next[i], next[j]] = [next[j]!, next[i]!];
    set(next);
  };
  return (
    <Section title={t("mapEditor.levels", { n: levels.length })} about={t("mapEditor.levelsAbout")}>
      {levels.map((l, i) => (
        <div key={i} className="flex items-end gap-1">
          <div className="w-16">
            <Field label={t("mapEditor.levelId")}>
              <Input
                defaultValue={l.id}
                onBlur={(e) => rename(i, e.currentTarget.value.trim())}
                className="h-8"
              />
            </Field>
          </div>
          <Field label={t("mapEditor.levelTitle")}>
            <Input
              value={l.name}
              onChange={(e) =>
                set(levels.map((x, j) => (j === i ? { ...x, name: e.currentTarget.value } : x)))
              }
              className="h-8"
            />
          </Field>
          <Button
            size="icon-sm"
            variant="ghost"
            disabled={i === 0}
            aria-label={t("mapEditor.levelUp")}
            onClick={() => move(i, -1)}
          >
            ↑
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            disabled={i === levels.length - 1}
            aria-label={t("mapEditor.levelDown")}
            onClick={() => move(i, 1)}
          >
            ↓
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            disabled={used(l.id) > 0}
            aria-label={t("mapEditor.levelRemove")}
            title={
              used(l.id) ? t("mapEditor.levelInUse", { n: used(l.id) }) : t("mapEditor.levelRemove")
            }
            onClick={() => set(levels.filter((_, j) => j !== i))}
          >
            ×
          </Button>
        </div>
      ))}
      {target && everywhere.length > 0 && (
        <div className="bg-muted/60 flex flex-col gap-1.5 rounded-md p-2 text-xs">
          <p>{t("mapEditor.onEveryLevel", { n: everywhere.length })}</p>
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            onClick={() => moveTo(target.id)}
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
          set([...levels, { id, name: t("mapEditor.levelName", { n }) }]);
          // A map's first level takes what is drawn already: on a map without levels it was all on one.
          if (levels.length === 0) moveTo(id);
          if (!front$.get() || levels.length === 0) front$.set(id);
          if (levels.length === 0) view$.set(id);
        }}
      >
        {t("mapEditor.levelAdd")}
      </Button>
    </Section>
  );
}

/** The picture to trace: an image on the canvas, under the map, locked; never saved or written out. */
function ReferenceSection({ editor }: { editor: Editor }) {
  const t = useTranslations();
  const image = useValue(
    "reference",
    () => editor.getCurrentPageShapes().find((s): s is TLImageShape => s.type === "image"),
    [editor],
  );
  const add = async (file: File) => {
    const src = URL.createObjectURL(file);
    const size = await new Promise<{ w: number; h: number }>((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
      img.src = src;
    });
    const assetId = AssetRecordType.createId();
    const k = width$.get() / size.w;
    editor.run(
      () => {
        if (image) editor.deleteShapes([image.id]);
        editor.createAssets([
          {
            id: assetId,
            typeName: "asset",
            type: "image",
            meta: {},
            props: {
              name: file.name,
              src,
              w: size.w,
              h: size.h,
              mimeType: file.type,
              isAnimated: false,
            },
          },
        ]);
        const id = createShapeId();
        editor.createShape<TLImageShape>({
          id,
          type: "image",
          x: 0,
          y: 0,
          opacity: 0.5,
          isLocked: true,
          props: { assetId, w: size.w * k, h: size.h * k },
        });
        editor.sendToBack([id]);
      },
      { history: "ignore", ignoreShapeLock: true },
    );
  };
  const update = (p: Partial<TLImageShape>) =>
    image &&
    editor.run(() => editor.updateShape({ id: image.id, type: "image", ...p }), {
      ignoreShapeLock: true,
    });
  return (
    <Section title={t("mapEditor.reference")} about={t("mapEditor.referenceAbout")}>
      <Input
        type="file"
        accept="image/*"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          if (f) void add(f);
        }}
      />
      {image && (
        <>
          <label className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground w-14">{t("mapEditor.referenceOpacity")}</span>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={image.opacity}
              onChange={(e) => update({ opacity: e.currentTarget.valueAsNumber })}
              className="accent-primary flex-1"
            />
          </label>
          <label className="flex items-center gap-2 text-xs">
            <Checkbox checked={image.isLocked} onCheckedChange={(v) => update({ isLocked: !!v })} />
            {t("mapEditor.referenceLock")}
          </label>
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            onClick={() =>
              editor.run(() => editor.deleteShapes([image.id]), {
                history: "ignore",
                ignoreShapeLock: true,
              })
            }
          >
            {t("mapEditor.referenceRemove")}
          </Button>
        </>
      )}
    </Section>
  );
}

// ─── the things to pin and stamp ──────────────────────────────────────────────────────────────────

export function ThingsTab({
  editor,
  pinKinds,
  stampKinds,
  choices,
  stampChoices,
}: {
  editor: Editor;
  pinKinds: KindInfo[];
  stampKinds: KindInfo[];
  choices: PinChoice[];
  stampChoices: StampChoice[];
}) {
  const t = useTranslations();
  const [pinKind, setPinKind] = useState(pinKinds[0]?.kind ?? "");
  const armedPin = useValue("armed pin", () => armedPin$.get(), []);
  const armedStamp = useValue("armed stamp", () => armedStamp$.get(), []);
  const things = useValue("things", () => editor.getCurrentPageShapes().filter(isMapThing), [
    editor,
  ]);
  const pins = useMemo(() => {
    const m = new Map<string, PinS>();
    for (const s of things)
      if (s.type === "map-pin")
        m.set(keyOf(s.props.kind, s.props.num ? Number(s.props.pid) : s.props.pid), s);
    return m;
  }, [things]);
  const stamped = useMemo(() => {
    const m = new Map<string, StampS>();
    for (const s of things)
      if (s.type === "map-stamp" && s.props.link)
        m.set(keyOf(s.props.link.kind, s.props.link.id), s);
    return m;
  }, [things]);
  const ofKind = choices.filter((c) => c.kind === pinKind);
  const pinThing = (c: PinChoice) => {
    const placed = pins.get(keyOf(c.kind, c.id));
    if (placed) return reveal(editor, placed);
    armedStamp$.set(null);
    armedPin$.set({ kind: c.kind, id: c.id });
    editor.setCurrentTool("pin");
  };
  const stampThing = (stamp: StampName, c?: StampChoice) => {
    const placed = c && stamped.get(keyOf(c.kind, c.id));
    if (placed) return reveal(editor, placed);
    armedPin$.set(null);
    armedStamp$.set({ stamp, ...(c ? { link: { kind: c.kind, id: c.id } } : {}) });
    editor.setCurrentTool("stamp");
  };
  const armedKey = armedPin
    ? keyOf(armedPin.kind, armedPin.id)
    : armedStamp?.link
      ? keyOf(armedStamp.link.kind, armedStamp.link.id)
      : "";
  const row = (
    key: string,
    on: boolean,
    placed: boolean,
    onClick: () => void,
    children: ReactNode,
  ) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-xs",
        on ? "bg-primary text-primary-foreground" : "hover:bg-muted",
        placed && !on && "text-muted-foreground",
      )}
    >
      {children}
      {placed && <span className="ml-auto">✓</span>}
    </button>
  );
  return (
    <>
      {(armedPin || armedStamp) && (
        <p className="bg-primary/15 rounded-md px-2 py-1.5 text-xs">{t("mapEditor.armed")}</p>
      )}
      <Section title={t("mapEditor.pins")} about={t("mapEditor.pinsAbout")}>
        <div className="flex items-center gap-2">
          <NativeSelect value={pinKind} onChange={(e) => setPinKind(e.currentTarget.value)}>
            {pinKinds.map((k) => (
              <option key={k.kind} value={k.kind}>
                {k.label} ({choices.filter((c) => c.kind === k.kind).length})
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
            return row(
              k,
              armedKey === k,
              pins.has(k),
              () => pinThing(c),
              <span>{choiceLabel(c)}</span>,
            );
          })}
        </div>
      </Section>
      {stampKinds.map((sk) => {
        const list = stampChoices.filter((c) => c.kind === sk.kind);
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
                return row(
                  k,
                  armedKey === k,
                  stamped.has(k),
                  () => stampThing(c.stamp, c),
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
                onClick={() => stampThing(n)}
                className={cn(
                  "flex items-center justify-center rounded-md border-2 p-1",
                  armedStamp && !armedStamp.link && armedStamp.stamp === n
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

export function PickedTab({
  editor,
  choices,
  stampChoices,
  pinKinds,
  stampKinds,
}: {
  editor: Editor;
  choices: PinChoice[];
  stampChoices: StampChoice[];
  pinKinds: KindInfo[];
  stampKinds: KindInfo[];
}) {
  const t = useTranslations();
  const picked = useValue(
    "picked",
    () => {
      const s = editor.getOnlySelectedShape();
      return s && isMapThing(s) ? s : null;
    },
    [editor],
  );
  const levels = useValue("levels", () => levels$.get(), []);
  if (!picked)
    return <p className="text-muted-foreground text-xs">{t("mapEditor.nothingPicked")}</p>;
  const level = thingLevel(picked) ?? "";
  const levelField = levels.length > 0 && (
    <Field label={t("mapEditor.level")}>
      <NativeSelect
        value={level}
        onChange={(e) => {
          editor.markHistoryStoppingPoint("level");
          setLevel(editor, picked, e.currentTarget.value || undefined);
        }}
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
  const actions = (
    <div className="flex flex-wrap gap-1">
      <Button size="sm" variant="outline" onClick={() => editor.bringToFront([picked.id])}>
        {t("mapEditor.toFront")}
      </Button>
      <Button size="sm" variant="outline" onClick={() => editor.sendToBack([picked.id])}>
        {t("mapEditor.toBack")}
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => editor.duplicateShapes([picked.id], { x: 12, y: 12 })}
      >
        {t("mapEditor.duplicate")}
      </Button>
      <Button size="sm" variant="outline" onClick={() => editor.deleteShapes([picked.id])}>
        {t("mapEditor.delete")}
      </Button>
    </div>
  );

  if (picked.type === "map-shape") {
    const spec = specOf(picked);
    return (
      <Section title={`${t("mapEditor.shape")}: ${t(`mapEditor.tool.${spec.type}`)}`}>
        <Field label={t("mapEditor.kind")}>
          <NativeSelect
            value={spec.kind}
            onChange={(e) =>
              setSpec(editor, picked, { ...spec, kind: e.currentTarget.value as ShapeKind })
            }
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
              onChange={(n) => setSpec(editor, picked, setField(spec, f, n))}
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
  if (picked.type === "map-stamp") {
    const s = stampOf(picked);
    const linkValue = s.link ? keyOf(s.link.kind, s.link.id) : "";
    return (
      <Section title={`${t("mapEditor.stamp")}: ${t(`mapEditor.stamp.${s.stamp}`)}`}>
        <Field label={t("mapEditor.stamp")}>
          <NativeSelect
            value={s.stamp}
            onChange={(e) =>
              setStamp(editor, picked, { ...s, stamp: e.currentTarget.value as StampName })
            }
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
            onChange={(e) => {
              const c = stampChoices.find((x) => keyOf(x.kind, x.id) === e.currentTarget.value);
              const { link: _, ...rest } = s;
              setStamp(editor, picked, c ? { ...rest, link: { kind: c.kind, id: c.id } } : rest);
            }}
          >
            <option value="">{t("mapEditor.noLink")}</option>
            {stampKinds.map((k) => (
              <optgroup key={k.kind} label={k.label}>
                {stampChoices
                  .filter((c) => c.kind === k.kind)
                  .map((c) => (
                    <option key={keyOf(c.kind, c.id)} value={keyOf(c.kind, c.id)}>
                      {c.name}
                    </option>
                  ))}
              </optgroup>
            ))}
            {s.link && !stampChoices.some((c) => keyOf(c.kind, c.id) === linkValue) && (
              <option value={linkValue}>{t("mapEditor.notHere", { id: String(s.link.id) })}</option>
            )}
          </NativeSelect>
        </Field>
        {levelField}
        <div className="grid grid-cols-2 gap-2">
          <NumField
            label="x"
            value={s.at[0]}
            onChange={(n) => setStamp(editor, picked, { ...s, at: [n, s.at[1]] })}
          />
          <NumField
            label="y"
            value={s.at[1]}
            onChange={(n) => setStamp(editor, picked, { ...s, at: [s.at[0], n] })}
          />
          <NumField
            label={t("mapEditor.rotate")}
            value={s.rotate ?? 0}
            step={15}
            onChange={(n) => setStamp(editor, picked, { ...s, rotate: n })}
          />
          <NumField
            label={t("mapEditor.scale")}
            value={s.scale ?? 1}
            step={0.1}
            onChange={(n) => n > 0 && setStamp(editor, picked, { ...s, scale: n })}
          />
        </div>
        {actions}
      </Section>
    );
  }
  if (picked.type === "map-pin") {
    const pin = {
      kind: picked.props.kind,
      id: picked.props.num ? Number(picked.props.pid) : picked.props.pid,
    };
    const [x, y] = pinAt(picked);
    return (
      <Section title={t("mapEditor.tool.pin")}>
        <Field label={t("mapEditor.pinKind")}>
          <NativeSelect
            value={pin.kind}
            onChange={(e) =>
              editor.updateShape({
                id: picked.id,
                type: "map-pin",
                props: { kind: e.currentTarget.value, pid: "", num: false },
              })
            }
          >
            {pinKinds.map((k) => (
              <option key={k.kind} value={k.kind}>
                {k.label}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t("mapEditor.pinThing")}>
          <NativeSelect
            value={String(pin.id)}
            onChange={(e) => {
              const c = choices.find(
                (x) => x.kind === pin.kind && String(x.id) === e.currentTarget.value,
              );
              if (c)
                editor.updateShape({
                  id: picked.id,
                  type: "map-pin",
                  props: { pid: String(c.id), num: typeof c.id === "number" },
                });
            }}
          >
            {pin.id === "" && <option value="">{t("mapEditor.unchosen")}</option>}
            {choices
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
          {Math.round(x)}, {Math.round(y)}
        </p>
        {actions}
      </Section>
    );
  }
  return (
    <Section title={t("mapEditor.tool.label")}>
      <Field label={t("mapEditor.text")}>
        <Input
          value={picked.props.text}
          onFocus={() => editor.markHistoryStoppingPoint("text")}
          onChange={(e) => setLabelText(editor, picked, e.currentTarget.value)}
        />
      </Field>
      <Field label={t("mapEditor.anchor")}>
        <NativeSelect
          value={picked.props.anchor}
          onChange={(e) => setLabelAnchor(editor, picked, e.currentTarget.value as LabelAnchor)}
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

// ─── the module ───────────────────────────────────────────────────────────────────────────────────

export function ModuleTab({
  map,
  draft,
  setDraft,
  options,
}: {
  map: MapDrawing;
  draft: Draft;
  setDraft: (d: Partial<Draft>) => void;
  options: ExportOptions;
}) {
  const t = useTranslations();
  const [copied, setCopied] = useState(false);
  const source = useMemo(() => mapSource(map, options), [map, options]);
  const file = fileName(options.name);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(source);
    } catch {
      const area = document.getElementById("map-source") as HTMLTextAreaElement | null;
      area?.select();
      document.execCommand("copy");
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([source], { type: "text/typescript" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = file;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Section title={t("mapEditor.export")}>
      <div className="flex items-end gap-2">
        <Field label={t("mapEditor.name")}>
          <Input
            value={draft.name}
            placeholder={options.name}
            onChange={(e) => setDraft({ name: e.currentTarget.value })}
          />
        </Field>
        <label className="flex shrink-0 items-center gap-1.5 pb-2 text-xs">
          <Checkbox
            checked={draft.withoutPins}
            onCheckedChange={(v) => setDraft({ withoutPins: !!v })}
          />
          {t("mapEditor.withoutPins")}
        </label>
      </div>
      <p className="text-muted-foreground text-xs">{t("mapEditor.exportAbout", { file })}</p>
      <textarea
        id="map-source"
        readOnly
        value={source}
        rows={16}
        spellCheck={false}
        className="border-border bg-muted/40 w-full rounded-lg border-2 px-2 py-1 font-mono text-[11px] leading-snug outline-none"
      />
      <div className="flex gap-2">
        <Button size="sm" onClick={copy}>
          <CopyIcon />
          {copied ? t("mapEditor.copied") : t("mapEditor.copy")}
        </Button>
        <Button size="sm" variant="outline" onClick={download}>
          <DownloadIcon />
          {t("mapEditor.download")}
        </Button>
      </div>
    </Section>
  );
}
