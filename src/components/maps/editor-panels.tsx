// The map editor's toolbar and side panels: the map and its picture to trace, what is picked, the
// pins still to place, the shapes in drawing order, and the module the map is written as.
import { useMemo, useState, type ReactNode } from "react";
import {
  CircleDotIcon,
  CircleIcon,
  CopyIcon,
  DownloadIcon,
  EggIcon,
  HexagonIcon,
  MapPinIcon,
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
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { insertPoint, moveItem, removePoint, setField, shapeFields } from "@/lib/maps/edit";
import { fileName, mapSource, type ExportOptions } from "@/lib/maps/export";
import {
  SHAPE_KINDS,
  type LabelAnchor,
  type MapDrawing,
  type MapLevel,
  type MapPin,
  type Point,
  type ShapeKind,
} from "@/lib/maps/shapes";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type {
  EditorPlace,
  EditorPreset,
  PinChoice,
  PinKindInfo,
  Selection,
  Tool,
} from "./MapEditor";

/** The picture to trace: in the browser's memory only. */
export type Reference = {
  url: string;
  name: string;
  /** Its own size, in pixels. */
  w: number;
  h: number;
  x: number;
  y: number;
  scale: number;
  opacity: number;
  visible: boolean;
};

type Change = (f: (m: MapDrawing) => MapDrawing, key?: string) => void;

function Panel({
  title,
  children,
  open = true,
}: {
  title: string;
  children: ReactNode;
  open?: boolean;
}) {
  return (
    <details open={open} className="bg-card group rounded-lg border-2">
      <summary className="font-heading cursor-pointer px-3 py-2 text-sm font-extrabold tracking-tight select-none">
        {title}
      </summary>
      <div className="flex flex-col gap-2 border-t-2 px-3 py-2.5 text-sm">{children}</div>
    </details>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-0.5">
      <span className="text-muted-foreground text-xs">{label}</span>
      {children}
    </label>
  );
}

function NumField({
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
      <Input
        type="number"
        step={step}
        min={min}
        value={Number.isFinite(value) ? value : ""}
        onChange={(e) => {
          const n = e.currentTarget.valueAsNumber;
          if (Number.isFinite(n)) onChange(n);
        }}
        className="tabular-nums"
      />
    </Field>
  );
}

function Range({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="flex items-center gap-2">
      <span className="text-muted-foreground w-28 shrink-0 text-xs">{label}</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={value}
        onChange={(e) => onChange(e.currentTarget.valueAsNumber)}
        className="accent-primary min-w-0 flex-1"
      />
      <span className="w-9 text-right text-xs tabular-nums">{Math.round(value * 100)}%</span>
    </label>
  );
}

const grid2 = "grid grid-cols-2 gap-2";
const grid3 = "grid grid-cols-3 gap-2";

// ─── the toolbar ──────────────────────────────────────────────────────────────────────────────────

const TOOLS: { tool: Tool; icon: LucideIcon; key: string }[] = [
  { tool: "select", icon: MousePointer2Icon, key: "V" },
  { tool: "rect", icon: SquareIcon, key: "R" },
  { tool: "circle", icon: CircleIcon, key: "C" },
  { tool: "ellipse", icon: EggIcon, key: "E" },
  { tool: "polygon", icon: HexagonIcon, key: "O" },
  { tool: "ring", icon: CircleDotIcon, key: "I" },
  { tool: "arch", icon: RainbowIcon, key: "A" },
  { tool: "band", icon: MinusIcon, key: "B" },
  { tool: "poly", icon: PentagonIcon, key: "G" },
  { tool: "pin", icon: MapPinIcon, key: "P" },
  { tool: "label", icon: TypeIcon, key: "T" },
];

export function Toolbar(p: {
  levels: MapLevel[];
  level: string;
  setLevel: (id: string) => void;
  fadeOthers: boolean;
  setFadeOthers: (v: boolean) => void;
  tool: Tool;
  setTool: (t: Tool) => void;
  kind: ShapeKind;
  setKind: (k: ShapeKind) => void;
  grid: number;
  setGrid: (n: number) => void;
  snapOn: boolean;
  setSnapOn: (v: boolean) => void;
  showGrid: boolean;
  setShowGrid: (v: boolean) => void;
  zoom: number;
  setZoom: (n: number) => void;
  fit: () => void;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
}) {
  const t = useTranslations();
  return (
    <div className="bg-card flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border-2 p-1.5">
      <div role="toolbar" aria-label={t("mapEditor.tools")} className="flex flex-wrap gap-0.5">
        {TOOLS.map(({ tool, icon: Icon, key }) => {
          const label = `${t(`mapEditor.tool.${tool}`)} (${key})`;
          return (
            <Button
              key={tool}
              size="icon-sm"
              variant={p.tool === tool ? "default" : "ghost"}
              aria-pressed={p.tool === tool}
              aria-label={label}
              title={label}
              onClick={() => p.setTool(tool)}
            >
              <Icon />
            </Button>
          );
        })}
      </div>
      <label className="flex items-center gap-1.5 text-xs">
        <span className="text-muted-foreground">{t("mapEditor.newKind")}</span>
        <NativeSelect
          className="w-28"
          value={p.kind}
          onChange={(e) => p.setKind(e.currentTarget.value as ShapeKind)}
        >
          {SHAPE_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`mapEditor.kind.${k}`)}
            </option>
          ))}
        </NativeSelect>
      </label>
      {p.levels.length > 0 && (
        <>
          <label className="flex items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">{t("mapEditor.level")}</span>
            <NativeSelect
              className="w-32"
              value={p.level}
              onChange={(e) => p.setLevel(e.currentTarget.value)}
            >
              <option value="">{t("mapEditor.everyLevel")}</option>
              {p.levels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label className="flex items-center gap-1.5 text-xs">
            <Checkbox checked={p.fadeOthers} onCheckedChange={(v) => p.setFadeOthers(!!v)} />
            {t("mapEditor.fadeOthers")}
          </label>
        </>
      )}
      <label className="flex items-center gap-1.5 text-xs">
        <span className="text-muted-foreground">{t("mapEditor.grid")}</span>
        <Input
          type="number"
          min={1}
          className="w-16 tabular-nums"
          value={p.grid}
          onChange={(e) => {
            const n = e.currentTarget.valueAsNumber;
            if (n >= 1) p.setGrid(n);
          }}
        />
      </label>
      <label className="flex items-center gap-1.5 text-xs">
        <Checkbox checked={p.snapOn} onCheckedChange={(v) => p.setSnapOn(!!v)} />
        {t("mapEditor.snap")}
      </label>
      <label className="flex items-center gap-1.5 text-xs">
        <Checkbox checked={p.showGrid} onCheckedChange={(v) => p.setShowGrid(!!v)} />
        {t("mapEditor.showGrid")}
      </label>
      <label className="flex items-center gap-1.5 text-xs">
        <span className="text-muted-foreground">{t("mapEditor.zoom")}</span>
        <input
          type="range"
          min={0.1}
          max={4}
          step={0.05}
          value={p.zoom}
          onChange={(e) => p.setZoom(e.currentTarget.valueAsNumber)}
          className="accent-primary w-24"
        />
        <span className="w-9 tabular-nums">{Math.round(p.zoom * 100)}%</span>
      </label>
      <div className="flex gap-0.5">
        <Button
          size="icon-sm"
          variant="ghost"
          onClick={p.fit}
          title={t("mapEditor.fit")}
          aria-label={t("mapEditor.fit")}
        >
          <MaximizeIcon />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={!p.canUndo}
          onClick={p.undo}
          title={t("mapEditor.undo")}
          aria-label={t("mapEditor.undo")}
        >
          <Undo2Icon />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={!p.canRedo}
          onClick={p.redo}
          title={t("mapEditor.redo")}
          aria-label={t("mapEditor.redo")}
        >
          <Redo2Icon />
        </Button>
      </div>
    </div>
  );
}

// ─── the map ──────────────────────────────────────────────────────────────────────────────────────

export function MapPanel(p: {
  places: EditorPlace[];
  place: string;
  setPlace: (id: string) => void;
  presets: EditorPreset[];
  load: (preset: EditorPreset | undefined) => void;
  map: MapDrawing;
  setSize: (w: number, h: number) => void;
  reference?: Reference;
  setReference: (r: Reference | undefined) => void;
  shapeOpacity: number;
  setShapeOpacity: (n: number) => void;
}) {
  const t = useTranslations();
  const r = p.reference;
  const setR = (x: Partial<Reference>) => r && p.setReference({ ...r, ...x });
  const open = (file: File | undefined) => {
    if (!file) return;
    if (r) URL.revokeObjectURL(r.url);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.round((p.map.width / img.naturalWidth) * 1000) / 1000;
      p.setReference({
        url,
        name: file.name,
        w: img.naturalWidth,
        h: img.naturalHeight,
        x: 0,
        y: 0,
        scale,
        opacity: 0.5,
        visible: true,
      });
    };
    img.src = url;
  };
  return (
    <Panel title={t("mapEditor.map")}>
      <Field label={t("mapEditor.place")}>
        <NativeSelect value={p.place} onChange={(e) => p.setPlace(e.currentTarget.value)}>
          {p.places.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="flex items-end gap-2">
        <Field label={t("mapEditor.load")}>
          <NativeSelect
            value=""
            onChange={(e) => p.load(p.presets.find((x) => x.id === e.currentTarget.value))}
          >
            <option value="" disabled>
              {t("mapEditor.loadPick")}
            </option>
            {p.presets.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Button variant="outline" onClick={() => p.load(undefined)}>
          {t("mapEditor.new")}
        </Button>
      </div>
      <div className={grid2}>
        <NumField
          label={t("mapEditor.width")}
          value={p.map.width}
          min={10}
          onChange={(w) => w >= 10 && p.setSize(w, p.map.height)}
        />
        <NumField
          label={t("mapEditor.height")}
          value={p.map.height}
          min={10}
          onChange={(h) => h >= 10 && p.setSize(p.map.width, h)}
        />
      </div>
      <Range
        label={t("mapEditor.shapeOpacity")}
        value={p.shapeOpacity}
        onChange={p.setShapeOpacity}
      />
      <Field label={t("mapEditor.reference")}>
        <Input
          type="file"
          accept="image/*"
          onChange={(e) => open(e.currentTarget.files?.[0])}
          className="text-xs"
        />
      </Field>
      <p className="text-muted-foreground text-xs">{t("mapEditor.referenceAbout")}</p>
      {r && (
        <>
          <label className="flex items-center gap-1.5 text-xs">
            <Checkbox checked={r.visible} onCheckedChange={(v) => setR({ visible: !!v })} />
            {t("mapEditor.referenceShow", { name: r.name })}
          </label>
          <Range
            label={t("mapEditor.referenceOpacity")}
            value={r.opacity}
            onChange={(opacity) => setR({ opacity })}
          />
          <div className={grid3}>
            <NumField label="x" value={r.x} onChange={(x) => setR({ x })} />
            <NumField label="y" value={r.y} onChange={(y) => setR({ y })} />
            <NumField
              label={t("mapEditor.referenceScale")}
              value={r.scale}
              step={0.01}
              onChange={(scale) => scale > 0 && setR({ scale })}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setR({ x: 0, y: 0, scale: p.map.width / r.w })}
            >
              {t("mapEditor.referenceFit")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => p.setSize(Math.round(r.w * r.scale), Math.round(r.h * r.scale))}
            >
              {t("mapEditor.referenceSize")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                URL.revokeObjectURL(r.url);
                p.setReference(undefined);
              }}
            >
              {t("mapEditor.referenceRemove")}
            </Button>
          </div>
        </>
      )}
    </Panel>
  );
}

// ─── what is picked ───────────────────────────────────────────────────────────────────────────────

const pointsText = (pts: Point[]) => pts.map(([x, y]) => `${x} ${y}`).join("\n");
const parsePoints = (s: string): Point[] =>
  s
    .split("\n")
    .map((l) =>
      l
        .trim()
        .split(/[\s,]+/)
        .map(Number),
    )
    .filter((xy) => xy.length === 2 && xy.every(Number.isFinite)) as Point[];

/** A thing's name in a list of choices: its number first, where things of its kind are numbered. */
export const choiceLabel = (c: PinChoice) => (c.n !== undefined ? `${c.n}. ${c.name}` : c.name);

export function InspectorPanel(p: {
  map: MapDrawing;
  sel: Selection;
  point?: number;
  setPoint: (i: number | undefined) => void;
  change: Change;
  remove: () => void;
  duplicate: () => void;
  pinKinds: PinKindInfo[];
  choices: PinChoice[];
}) {
  const t = useTranslations();
  const { map, sel, change } = p;
  const actions = (dup: boolean) => (
    <div className="flex gap-2">
      {dup && (
        <Button size="sm" variant="outline" onClick={p.duplicate}>
          {t("mapEditor.duplicate")}
        </Button>
      )}
      <Button size="sm" variant="destructive" onClick={p.remove}>
        {t("mapEditor.delete")}
      </Button>
    </div>
  );

  const levels = map.levels ?? [];
  /** The level field of a thing, on a map with levels. */
  const levelField = (value: string | undefined, set: (level: string | undefined) => void) =>
    levels.length > 0 && (
      <Field label={t("mapEditor.level")}>
        <NativeSelect value={value ?? ""} onChange={(e) => set(e.currentTarget.value || undefined)}>
          <option value="">{t("mapEditor.everyLevel")}</option>
          {levels.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
          {value && !levels.some((l) => l.id === value) && <option value={value}>{value}</option>}
        </NativeSelect>
      </Field>
    );
  let body: ReactNode = (
    <p className="text-muted-foreground text-xs">{t("mapEditor.nothingPicked")}</p>
  );
  if (sel?.t === "shape" && map.shapes[sel.i]) {
    const s = map.shapes[sel.i];
    const set = (f: typeof s) =>
      change(
        (m) => ({ ...m, shapes: m.shapes.map((x, j) => (j === sel.i ? f : x)) }),
        `shape:${sel.i}`,
      );
    body = (
      <>
        <div className={grid2}>
          <Field label={t("mapEditor.shape")}>
            <span className="h-8 content-center font-semibold">
              {t(`mapEditor.tool.${s.type}`)}
            </span>
          </Field>
          <Field label={t("mapEditor.kind")}>
            <NativeSelect
              value={s.kind}
              onChange={(e) => set({ ...s, kind: e.currentTarget.value as ShapeKind })}
            >
              {SHAPE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`mapEditor.kind.${k}`)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        {levelField(s.level, (level) => set({ ...s, level }))}
        {s.type === "poly" ? (
          <>
            <Field label={t("mapEditor.points")}>
              <textarea
                key={`${sel.i}:${pointsText(s.points)}`}
                defaultValue={pointsText(s.points)}
                onBlur={(e) => {
                  const pts = parsePoints(e.currentTarget.value);
                  if (pts.length >= 3) set({ ...s, points: pts });
                }}
                rows={Math.min(8, s.points.length)}
                className="border-border bg-card focus-visible:border-ring w-full rounded-lg border-2 px-2 py-1 font-mono text-xs outline-none"
              />
            </Field>
            {p.point !== undefined && p.point < s.points.length && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-muted-foreground">
                  {t("mapEditor.point", { n: p.point + 1 })}
                </span>
                <Button size="xs" variant="outline" onClick={() => set(insertPoint(s, p.point!))}>
                  {t("mapEditor.pointAdd")}
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={s.points.length <= 3}
                  onClick={() => {
                    set(removePoint(s, p.point!));
                    p.setPoint(undefined);
                  }}
                >
                  {t("mapEditor.pointRemove")}
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className={grid3}>
            {shapeFields(s).map((f) => (
              <NumField
                key={f}
                label={f}
                value={(s as unknown as Record<string, number>)[f]}
                onChange={(n) => set(setField(s, f, n))}
              />
            ))}
          </div>
        )}
        {actions(true)}
      </>
    );
  } else if (sel?.t === "label" && map.labels[sel.i]) {
    const l = map.labels[sel.i];
    const set = (x: Partial<typeof l>) =>
      change(
        (m) => ({ ...m, labels: m.labels.map((y, j) => (j === sel.i ? { ...l, ...x } : y)) }),
        `label:${sel.i}`,
      );
    body = (
      <>
        <Field label={t("mapEditor.text")}>
          <Input
            id="map-label-text"
            value={l.text}
            onChange={(e) => set({ text: e.currentTarget.value })}
          />
        </Field>
        <div className={grid3}>
          <NumField label="x" value={l.x} onChange={(x) => set({ x })} />
          <NumField label="y" value={l.y} onChange={(y) => set({ y })} />
          <Field label={t("mapEditor.anchor")}>
            <NativeSelect
              value={l.anchor ?? "middle"}
              onChange={(e) => {
                const anchor = e.currentTarget.value as LabelAnchor;
                set({ anchor: anchor === "middle" ? undefined : anchor });
              }}
            >
              {(["start", "middle", "end"] as const).map((a) => (
                <option key={a} value={a}>
                  {t(`mapEditor.anchor.${a}`)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        {levelField(l.level, (level) => set({ level }))}
        {actions(true)}
      </>
    );
  } else if (sel?.t === "pin" && map.pins[sel.i]) {
    const pin = map.pins[sel.i];
    const set = (x: Partial<MapPin>) =>
      change(
        (m) => ({ ...m, pins: m.pins.map((y, j) => (j === sel.i ? { ...pin, ...x } : y)) }),
        `pin:${sel.i}`,
      );
    const ofKind = p.choices.filter((c) => c.kind === pin.kind);
    const taken = (c: PinChoice) =>
      map.pins.some((q, j) => j !== sel.i && q.kind === c.kind && q.id === c.id);
    body = (
      <>
        <Field label={t("mapEditor.pinKind")}>
          <NativeSelect
            value={pin.kind}
            onChange={(e) => set({ kind: e.currentTarget.value, id: "" })}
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
            onChange={(e) => {
              const c = ofKind.find((x) => String(x.id) === e.currentTarget.value);
              set({ id: c ? c.id : "" });
            }}
          >
            <option value="">{t("mapEditor.unchosen")}</option>
            {ofKind.map((c) => (
              <option key={String(c.id)} value={String(c.id)}>
                {taken(c) ? "✓ " : ""}
                {choiceLabel(c)}
              </option>
            ))}
            {pin.id !== "" && !ofKind.some((c) => c.id === pin.id) && (
              <option value={String(pin.id)}>
                {t("mapEditor.notHere", { id: String(pin.id) })}
              </option>
            )}
          </NativeSelect>
        </Field>
        <div className={grid2}>
          <NumField label="x" value={pin.at[0]} onChange={(x) => set({ at: [x, pin.at[1]] })} />
          <NumField label="y" value={pin.at[1]} onChange={(y) => set({ at: [pin.at[0], y] })} />
        </div>
        {levelField(pin.level, (level) => set({ level }))}
        {actions(false)}
      </>
    );
  }
  return <Panel title={t("mapEditor.picked")}>{body}</Panel>;
}

// ─── levels ───────────────────────────────────────────────────────────────────────────────────────

/** A map with a level's id changed everywhere it is named. */
const renameLevel = (m: MapDrawing, from: string, to: string): MapDrawing => {
  const on = <T extends { level?: string }>(x: T): T =>
    x.level === from ? { ...x, level: to } : x;
  return {
    ...m,
    levels: m.levels?.map((l) => (l.id === from ? { ...l, id: to } : l)),
    shapes: m.shapes.map(on),
    labels: m.labels.map(on),
    pins: m.pins.map(on),
  };
};

export function LevelsPanel(p: {
  map: MapDrawing;
  current: string;
  setCurrent: (id: string) => void;
  change: Change;
}) {
  const t = useTranslations();
  const levels = p.map.levels ?? [];
  const used = (id: string) =>
    [...p.map.shapes, ...p.map.labels, ...p.map.pins].filter((x) => x.level === id).length;
  const setLevels = (next: MapLevel[]) =>
    p.change((m) => {
      const { levels: _, ...rest } = m;
      return next.length ? { ...rest, levels: next } : rest;
    });
  const add = () => {
    let n = levels.length + 1;
    while (levels.some((l) => l.id === `l${n}`)) n++;
    setLevels([...levels, { id: `l${n}`, name: t("mapEditor.levelName", { n }) }]);
    p.setCurrent(`l${n}`);
  };
  return (
    <Panel title={t("mapEditor.levels", { n: levels.length })} open={levels.length > 0}>
      <p className="text-muted-foreground text-xs">{t("mapEditor.levelsAbout")}</p>
      {levels.map((l, i) => (
        <div
          key={i}
          className={cn(
            "flex items-end gap-1.5 rounded-md",
            l.id === p.current && "bg-accent/40 -mx-1 px-1 py-0.5",
          )}
        >
          <Field label={t("mapEditor.levelId")}>
            <Input
              className="w-16"
              value={l.id}
              onChange={(e) => {
                const id = e.currentTarget.value.trim();
                if (!id || levels.some((x) => x.id === id)) return;
                p.change((m) => renameLevel(m, l.id, id), `level-id:${i}`);
                if (p.current === l.id) p.setCurrent(id);
              }}
            />
          </Field>
          <Field label={t("mapEditor.levelTitle")}>
            <Input
              value={l.name}
              onFocus={() => p.setCurrent(l.id)}
              onChange={(e) => {
                const name = e.currentTarget.value;
                p.change(
                  (m) => ({
                    ...m,
                    levels: m.levels?.map((x, j) => (j === i ? { ...x, name } : x)),
                  }),
                  `level-name:${i}`,
                );
              }}
            />
          </Field>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t("mapEditor.levelUp")}
            title={t("mapEditor.levelUp")}
            disabled={i === levels.length - 1}
            onClick={() => setLevels(moveItem(levels, i, i + 1))}
          >
            ↑
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t("mapEditor.levelDown")}
            title={t("mapEditor.levelDown")}
            disabled={i === 0}
            onClick={() => setLevels(moveItem(levels, i, i - 1))}
          >
            ↓
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t("mapEditor.levelRemove")}
            title={
              used(l.id) ? t("mapEditor.levelInUse", { n: used(l.id) }) : t("mapEditor.levelRemove")
            }
            disabled={used(l.id) > 0}
            onClick={() => setLevels(levels.filter((_, j) => j !== i))}
          >
            ×
          </Button>
        </div>
      ))}
      <Button size="sm" variant="outline" className="self-start" onClick={add}>
        {t("mapEditor.levelAdd")}
      </Button>
    </Panel>
  );
}

// ─── pins ─────────────────────────────────────────────────────────────────────────────────────────

export function PinsPanel(p: {
  pins: MapPin[];
  pinKinds: PinKindInfo[];
  choices: PinChoice[];
  next: { kind: string; id: string | number };
  setNext: (n: { kind: string; id: string | number }) => void;
  select: (i: number) => void;
}) {
  const t = useTranslations();
  const [kind, setKind] = useState(p.pinKinds[0]?.kind ?? "");
  const ofKind = p.choices.filter((c) => c.kind === kind);
  const pinIndex = (c: PinChoice) => p.pins.findIndex((q) => q.kind === c.kind && q.id === c.id);
  const done = ofKind.filter((c) => pinIndex(c) >= 0).length;
  const strays = p.pins.filter(
    (q) => !p.choices.some((c) => c.kind === q.kind && c.id === q.id),
  ).length;
  return (
    <Panel title={t("mapEditor.pins")}>
      <div className="flex items-end gap-2">
        <Field label={t("mapEditor.pinKind")}>
          <NativeSelect value={kind} onChange={(e) => setKind(e.currentTarget.value)}>
            {p.pinKinds.map((k) => (
              <option key={k.kind} value={k.kind}>
                {k.label} ({p.choices.filter((c) => c.kind === k.kind).length})
              </option>
            ))}
          </NativeSelect>
        </Field>
        <span className="text-muted-foreground shrink-0 pb-1.5 text-xs tabular-nums">
          {t("mapEditor.pinned", { done, total: ofKind.length })}
        </span>
      </div>
      <p className="text-muted-foreground text-xs">{t("mapEditor.pinsAbout")}</p>
      {strays > 0 && (
        <p className="text-destructive text-xs">{t("mapEditor.strays", { n: strays })}</p>
      )}
      <ul className="-mx-1 flex max-h-64 flex-col overflow-y-auto">
        {ofKind.map((c) => {
          const i = pinIndex(c);
          const armed = p.next.kind === c.kind && p.next.id === c.id;
          return (
            <li key={String(c.id)}>
              <button
                type="button"
                onClick={() => (i >= 0 ? p.select(i) : p.setNext({ kind: c.kind, id: c.id }))}
                className={cn(
                  "hover:bg-accent flex w-full items-baseline gap-2 rounded-md px-1 py-0.5 text-left text-xs",
                  armed && "bg-primary text-primary-foreground hover:bg-primary",
                )}
              >
                <span className="w-3 shrink-0">{i >= 0 ? "✓" : ""}</span>
                <span className={cn("min-w-0 flex-1", i >= 0 && !armed && "text-muted-foreground")}>
                  {choiceLabel(c)}
                  {c.missable && " !"}
                </span>
              </button>
            </li>
          );
        })}
        {!ofKind.length && (
          <li className="text-muted-foreground px-1 text-xs">{t("mapEditor.noThings")}</li>
        )}
      </ul>
    </Panel>
  );
}

// ─── layers ───────────────────────────────────────────────────────────────────────────────────────

export function LayersPanel(p: {
  map: MapDrawing;
  sel: Selection;
  select: (s: Selection) => void;
  reorder: (i: number, j: number) => void;
}) {
  const t = useTranslations();
  const n = p.map.shapes.length;
  const i = p.sel?.t === "shape" ? p.sel.i : -1;
  return (
    <Panel title={t("mapEditor.layers", { n })} open={false}>
      <p className="text-muted-foreground text-xs">{t("mapEditor.layersAbout")}</p>
      <div className="flex flex-wrap gap-1">
        <Button
          size="xs"
          variant="outline"
          disabled={i < 0 || i === n - 1}
          onClick={() => p.reorder(i, n - 1)}
        >
          {t("mapEditor.toFront")}
        </Button>
        <Button
          size="xs"
          variant="outline"
          disabled={i < 0 || i === n - 1}
          onClick={() => p.reorder(i, i + 1)}
        >
          {t("mapEditor.forward")}
        </Button>
        <Button size="xs" variant="outline" disabled={i <= 0} onClick={() => p.reorder(i, i - 1)}>
          {t("mapEditor.backward")}
        </Button>
        <Button size="xs" variant="outline" disabled={i <= 0} onClick={() => p.reorder(i, 0)}>
          {t("mapEditor.toBack")}
        </Button>
      </div>
      <ol className="-mx-1 flex max-h-72 flex-col overflow-y-auto">
        {p.map.shapes.map((s, j) => (
          <li key={j}>
            <button
              type="button"
              onClick={() => p.select({ t: "shape", i: j })}
              className={cn(
                "hover:bg-accent flex w-full gap-2 rounded-md px-1 py-0.5 text-left text-xs",
                j === i && "bg-primary text-primary-foreground hover:bg-primary",
              )}
            >
              <span className="w-6 shrink-0 text-right tabular-nums">{j + 1}</span>
              <span className="flex-1">
                {t(`mapEditor.tool.${s.type}`)} · {t(`mapEditor.kind.${s.kind}`)}
                {s.level && ` · ${p.map.levels?.find((l) => l.id === s.level)?.name ?? s.level}`}
              </span>
            </button>
          </li>
        ))}
        {p.map.labels.map((l, j) => (
          <li key={`l${j}`}>
            <button
              type="button"
              onClick={() => p.select({ t: "label", i: j })}
              className={cn(
                "hover:bg-accent flex w-full gap-2 rounded-md px-1 py-0.5 text-left text-xs",
                p.sel?.t === "label" &&
                  p.sel.i === j &&
                  "bg-primary text-primary-foreground hover:bg-primary",
              )}
            >
              <span className="w-6 shrink-0 text-right">T</span>
              <span className="flex-1 truncate">{l.text}</span>
            </button>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

// ─── the module ───────────────────────────────────────────────────────────────────────────────────

export function ExportPanel(p: {
  map: MapDrawing;
  name: string;
  setName: (s: string) => void;
  withoutPins: boolean;
  setWithoutPins: (v: boolean) => void;
  options: ExportOptions;
}) {
  const t = useTranslations();
  const [copied, setCopied] = useState(false);
  const source = useMemo(() => mapSource(p.map, p.options), [p.map, p.options]);
  const file = fileName(p.options.name);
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
    <Panel title={t("mapEditor.export")}>
      <div className="flex items-end gap-2">
        <Field label={t("mapEditor.name")}>
          <Input
            value={p.name}
            placeholder={p.options.name}
            onChange={(e) => p.setName(e.currentTarget.value)}
          />
        </Field>
        <label className="flex shrink-0 items-center gap-1.5 pb-2 text-xs">
          <Checkbox checked={p.withoutPins} onCheckedChange={(v) => p.setWithoutPins(!!v)} />
          {t("mapEditor.withoutPins")}
        </label>
      </div>
      <p className="text-muted-foreground text-xs">{t("mapEditor.exportAbout", { file })}</p>
      <textarea
        id="map-source"
        readOnly
        value={source}
        rows={12}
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
    </Panel>
  );
}
