// The map editor's parts beside the canvas: the panel's Things (to pin and stamp) and Settings (the
// map's size, the picture to trace), the new-map and export dialogs, and the toolbar's tools, with
// those for what is picked.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  BoxIcon,
  BringToFrontIcon,
  ChevronDownIcon,
  CircleDotIcon,
  CopyPlusIcon,
  CircleIcon,
  CopyIcon,
  DownloadIcon,
  EggIcon,
  HandIcon,
  HexagonIcon,
  HouseIcon,
  LandPlotIcon,
  MinusIcon,
  MousePointer2Icon,
  PentagonIcon,
  RainbowIcon,
  SendToBackIcon,
  SquareIcon,
  Trash2Icon,
  TypeIcon,
  WavesIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { fileName, mapSource, type ExportOptions } from "@/lib/maps/export";
import { setField } from "@/lib/maps/edit";
import { withLevel } from "@/lib/maps/levels";
import { SHAPE_KINDS, type LabelAnchor, type MapDrawing, type ShapeKind } from "@/lib/maps/shapes";
import { STAMP_NAMES, STAMPS, type StampName } from "@/lib/maps/stamps";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MapShapes } from "./MapLayers";
import {
  EMPTY_MAP,
  type EditorPlace,
  type EditorPreset,
  type MapEditorProps,
  type PinChoice,
} from "./MapEditor";
import { entry, setEntry, type Armed, type Reference, type Sel, type Tool } from "./editor-model";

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

// ─── the toolbar's tools ─────────────────────────────────────────────────────────────────────────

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

const SHAPE_BUTTONS = TOOL_BUTTONS.filter((b) => b.id.startsWith("draw-"));
/** The shape tool used last, kept between visits: the shapes button draws it. */
const LAST_SHAPE_KEY = "gw:map-editor:last-shape";

/** The toolbar's tools: select, move the view, the shapes under one button, and labels. */
export function ToolButtons({ tool, onTool }: { tool: string; onTool: (id: Tool) => void }) {
  const t = useTranslations();
  const [last, setLast] = useState(() => {
    const kept = localStorage.getItem(LAST_SHAPE_KEY);
    return SHAPE_BUTTONS.find((b) => b.id === kept) ?? SHAPE_BUTTONS[0]!;
  });
  // A shape picked by its key is the one the button draws next time too.
  const current = SHAPE_BUTTONS.find((b) => b.id === tool);
  if (current && current !== last) {
    setLast(current);
    localStorage.setItem(LAST_SHAPE_KEY, current.id);
  }
  const label = (b: (typeof TOOL_BUTTONS)[number]) =>
    t(`mapEditor.tool.${b.tool}` as "mapEditor.tool.rect");
  const plain = (b: (typeof TOOL_BUTTONS)[number]) => (
    <Button
      key={b.id}
      size="icon-sm"
      variant={tool === b.id ? "default" : "ghost"}
      aria-pressed={tool === b.id}
      aria-label={label(b)}
      title={label(b)}
      onClick={() => onTool(b.id as Tool)}
    >
      <b.icon />
    </Button>
  );
  const on = !!current;
  return (
    <div role="toolbar" aria-label={t("mapEditor.tools")} className="flex items-center gap-0.5">
      {TOOL_BUTTONS.filter((b) => b.id === "select" || b.id === "hand").map(plain)}
      <div
        className={cn("flex items-center rounded-[min(var(--radius-md),12px)]", on && "bg-primary")}
      >
        {plain(last)}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                aria-label={t("mapEditor.shapes")}
                title={t("mapEditor.shapes")}
                className={cn(
                  "flex h-7 w-4 items-center justify-center rounded-md",
                  on ? "text-primary-foreground" : "text-muted-foreground hover:bg-muted",
                )}
              >
                <ChevronDownIcon className="size-3" />
              </button>
            }
          />
          <DropdownMenuContent align="start" className="min-w-44">
            {SHAPE_BUTTONS.map((b) => (
              <DropdownMenuItem key={b.id} onClick={() => onTool(b.id as Tool)}>
                <b.icon />
                {label(b)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {TOOL_BUTTONS.filter((b) => b.id === "label").map(plain)}
    </div>
  );
}

/** Each kind's icon, for the kind buttons. */
export const KIND_ICONS: Record<ShapeKind, LucideIcon> = {
  ground: LandPlotIcon,
  water: WavesIcon,
  building: HouseIcon,
  thing: BoxIcon,
};

/** A shape's kind as buttons side by side, its icon each. */
export function KindButtons({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (k: ShapeKind) => void;
  label: string;
}) {
  const t = useTranslations();
  return (
    <div role="radiogroup" aria-label={label} title={label} className="flex gap-0.5">
      {SHAPE_KINDS.map((k) => {
        const Icon = KIND_ICONS[k];
        const name = t(`mapEditor.kind.${k}`);
        return (
          <Button
            key={k}
            role="radio"
            aria-checked={value === k}
            size="icon-sm"
            variant={value === k ? "default" : "ghost"}
            aria-label={name}
            title={name}
            onClick={() => onChange(k)}
          >
            <Icon />
          </Button>
        );
      })}
    </div>
  );
}

// ─── dialogs ──────────────────────────────────────────────────────────────────────────────────────

/** A card in the browser's own modal dialog, over the page; Escape or a click outside closes it. */
export function Modal({
  open,
  onClose,
  title,
  children,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  const t = useTranslations();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cn(
        "bg-card text-foreground m-auto rounded-xl border-2 p-0 shadow-[4px_4px_0_rgb(0_0_0/0.3)] backdrop:bg-black/50",
        className,
      )}
    >
      {open && (
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-heading text-base font-extrabold tracking-tight">{title}</h2>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t("mapEditor.close")}
              title={t("mapEditor.close")}
              onClick={onClose}
            >
              <XIcon />
            </Button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** What a new map is: of which place, a map of its things or its Georama layout, and from what. */
export function NewMapForm(p: {
  places: EditorPlace[];
  presets: EditorPreset[];
  onCreate: (m: { map: MapDrawing; place: string; withoutPins: boolean; name: string }) => void;
}) {
  const t = useTranslations();
  const [place, setPlace] = useState(p.places[0]?.id ?? "");
  const [withoutPins, setWithoutPins] = useState(false);
  const [from, setFrom] = useState("");
  const starts = p.presets.filter((x) => x.place === place && !!x.withoutPins === withoutPins);
  const start = starts.find((x) => x.id === from);
  const placeName = p.places.find((x) => x.id === place)?.name ?? place;
  return (
    <form
      className="flex w-80 max-w-full flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        p.onCreate({
          map: structuredClone(start?.map ?? EMPTY_MAP),
          place,
          withoutPins,
          name: withoutPins ? `${placeName} · ${t("mapEditor.mapKind.georama")}` : placeName,
        });
      }}
    >
      <Field label={t("mapEditor.place")}>
        <NativeSelect
          value={place}
          onChange={(e) => {
            setPlace(e.currentTarget.value);
            setFrom("");
          }}
        >
          <GroupedOptions
            items={p.places}
            group={(x) => x.group}
            value={(x) => x.id}
            label={(x) => x.name}
          />
        </NativeSelect>
      </Field>
      <fieldset className="flex flex-col gap-1">
        <legend className="text-muted-foreground mb-1 text-xs">{t("mapEditor.mapKind")}</legend>
        {([false, true] as const).map((w) => (
          <label key={String(w)} className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="map-kind"
              checked={withoutPins === w}
              onChange={() => {
                setWithoutPins(w);
                setFrom("");
              }}
              className="accent-primary mt-1"
            />
            <span>
              {t(w ? "mapEditor.mapKind.georama" : "mapEditor.mapKind.town")}
              <span className="text-muted-foreground block text-xs">
                {t(w ? "mapEditor.mapKind.georamaAbout" : "mapEditor.mapKind.townAbout")}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <Field label={t("mapEditor.load")}>
        <NativeSelect value={from} onChange={(e) => setFrom(e.currentTarget.value)}>
          <option value="">{t("mapEditor.blank")}</option>
          {starts.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Button type="submit" className="self-end">
        {t("mapEditor.create")}
      </Button>
    </form>
  );
}

// ─── settings ─────────────────────────────────────────────────────────────────────────────────────

export function SettingsPanel(p: {
  map: MapDrawing;
  change: (m: MapDrawing) => void;
  grid: { on: boolean; size: number };
  setGrid: (f: (g: { on: boolean; size: number }) => { on: boolean; size: number }) => void;
  reference: Reference | null;
  setReference: (r: Reference | null) => void;
}) {
  const t = useTranslations();
  const { map, change } = p;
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
      <Section title={t("mapEditor.size")}>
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
      <Section title={t("mapEditor.grid")} about={t("mapEditor.gridAbout", { n: p.grid.size })}>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={p.grid.on}
            onCheckedChange={(v) => p.setGrid((g) => ({ ...g, on: !!v }))}
          />
          {t("mapEditor.gridShow")}
        </label>
        <NumField
          label={t("mapEditor.gridSize")}
          value={p.grid.size}
          onChange={(n) => n >= 1 && p.setGrid((g) => ({ ...g, size: n }))}
        />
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

export function ThingsPanel(p: {
  map: MapDrawing;
  pinKinds: MapEditorProps["pinKinds"];
  stampKinds: MapEditorProps["stampKinds"];
  choices: PinChoice[];
  stampChoices: MapEditorProps["stampChoices"];
  armed: Armed;
  arm: (a: Armed, tool: Tool) => void;
  reveal: (s: Exclude<Sel, null>) => void;
  /** Whether the map has pins: a Georama layout has none. */
  withPins: boolean;
}) {
  const t = useTranslations();
  const [pinKind, setPinKind] = useState(p.pinKinds[0]?.kind ?? "");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  /** Whether a name is among those searched for. */
  const found = (name: string) => !q || name.toLowerCase().includes(q);
  const pins = new Map(p.map.pins.map((x, i) => [keyOf(x.kind, x.id), i]));
  const stamped = new Map(
    (p.map.stamps ?? []).flatMap((x, i) =>
      x.link ? [[keyOf(x.link.kind, x.link.id), i] as const] : [],
    ),
  );
  const ofKind = p.choices.filter((c) => c.kind === pinKind);
  const shown = ofKind.filter((c) => found(choiceLabel(c)));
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
      <Input
        type="search"
        value={query}
        placeholder={t("mapEditor.search")}
        aria-label={t("mapEditor.search")}
        onChange={(e) => setQuery(e.currentTarget.value)}
      />
      {p.withPins && (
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
            {shown.map((c) => {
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
      )}
      {p.stampKinds.map((sk) => {
        const list = p.stampChoices.filter((c) => c.kind === sk.kind);
        const listed = list.filter((c) => found(c.name));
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
              {listed.map((c) => {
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
          {STAMP_NAMES.filter((n) => found(t(`mapEditor.stamp.${n}`))).map((n) => {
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

// ─── what is picked, in the toolbar ───────────────────────────────────────────────────────────────

/** The toolbar's part for what is picked: what it is (a shape's kind, a stamp's drawing, a label's
 *  anchor), its level, to the front or back, a copy, and deleting it. Everything else is on the canvas. */
/** What a thing's shape can stand for, in groups by kind. */
export type LinkGroup = {
  label: string;
  options: { kind: string; id: string | number; name: string }[];
};

export function SelectionTools(p: {
  map: MapDrawing;
  sel: Exclude<Sel, null>;
  setSel: (s: Sel) => void;
  change: (m: MapDrawing, key?: string) => void;
  links: LinkGroup[];
}) {
  const t = useTranslations();
  const { map, sel, change } = p;
  const e = entry(map, sel);
  if (!e) return null;
  const set = <T,>(next: T) => change(setEntry(map, sel.list, sel.i, next));
  const levels = map.levels ?? [];
  const xs = (map[sel.list] ?? []) as unknown[];
  const reorder = (to: number) => {
    const next = xs.filter((_, j) => j !== sel.i);
    next.splice(to, 0, xs[sel.i]);
    change({ ...map, [sel.list]: next });
    p.setSel({ list: sel.list, i: to });
  };
  const select = (
    label: string,
    value: string,
    options: [string, string][],
    on: (v: string) => void,
  ) => (
    <NativeSelect
      aria-label={label}
      value={value}
      onChange={(ev) => on(ev.currentTarget.value)}
      className="w-full"
    >
      {options.map(([v, name]) => (
        <option key={v} value={v}>
          {name}
        </option>
      ))}
    </NativeSelect>
  );
  /** The settings of what is picked, each with its name above it. */
  const fields: [string, ReactNode][] = [];
  let title = "";
  if (sel.list === "shapes") {
    const spec = map.shapes[sel.i]!;
    title = t(`mapEditor.tool.${spec.type}` as "mapEditor.tool.rect");
    fields.push([
      t("mapEditor.kind"),
      <KindButtons
        key="kind"
        label={t("mapEditor.kind")}
        value={spec.kind}
        onChange={(k) => set({ ...spec, kind: k })}
      />,
    ]);
    fields.push([
      t("mapEditor.shapeName"),
      // One undo for what is typed at a time.
      <Input
        key="name"
        aria-label={t("mapEditor.shapeName")}
        placeholder={t("mapEditor.shapeNameHint")}
        value={spec.name ?? ""}
        onChange={(ev) => {
          const name = ev.currentTarget.value;
          const { name: _, ...rest } = spec;
          change(setEntry(map, sel.list, sel.i, name ? { ...rest, name } : rest), `name:${sel.i}`);
        }}
      />,
    ]);
    // A thing's shape may stand for one of the place's things.
    if (spec.kind === "thing") {
      const key = (l?: { kind: string; id: string | number }) => (l ? `${l.kind}:${l.id}` : "");
      fields.push([
        t("mapEditor.shapeLink"),
        <NativeSelect
          key="link"
          aria-label={t("mapEditor.shapeLink")}
          value={key(spec.link)}
          onChange={(ev) => {
            const v = ev.currentTarget.value;
            const o = p.links.flatMap((g) => g.options).find((x) => key(x) === v);
            const { link: _, ...rest } = spec;
            set(o ? { ...rest, link: { kind: o.kind, id: o.id } } : rest);
          }}
          className="w-full"
        >
          <option value="">{t("mapEditor.shapeNoLink")}</option>
          {p.links
            .filter((g) => g.options.length)
            .map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.options.map((o) => (
                  <option key={key(o)} value={key(o)}>
                    {o.name}
                  </option>
                ))}
              </optgroup>
            ))}
        </NativeSelect>,
      ]);
    }
    // A polygon's sides have no handle on the canvas.
    if (spec.type === "polygon")
      fields.push([
        t("mapEditor.sides"),
        <NumInput
          key="sides"
          min={3}
          value={spec.n}
          onChange={(n) => set(setField(spec, "n", n))}
          className="w-24"
        />,
      ]);
  } else if (sel.list === "stamps") {
    const st = map.stamps![sel.i]!;
    title = t("mapEditor.stamp");
    fields.push([
      t("mapEditor.stamp"),
      select(
        t("mapEditor.stamp"),
        st.stamp,
        STAMP_NAMES.map((n) => [n, t(`mapEditor.stamp.${n}`)]),
        (v) => set({ ...st, stamp: v as StampName }),
      ),
    ]);
  } else if (sel.list === "labels") {
    const l = map.labels[sel.i]!;
    title = t("mapEditor.tool.label");
    fields.push([
      t("mapEditor.anchor"),
      select(
        t("mapEditor.anchor"),
        l.anchor ?? "middle",
        (["start", "middle", "end"] as const).map((a) => [a, t(`mapEditor.anchor.${a}`)]),
        (v) => set({ ...l, anchor: v as LabelAnchor }),
      ),
    ]);
  } else title = t("mapEditor.tool.pin");
  if (levels.length > 0)
    fields.push([
      t("mapEditor.level"),
      select(
        t("mapEditor.level"),
        e.level ?? "",
        [
          ["", t("mapEditor.everyLevel")],
          ...[...levels].reverse().map((l) => [l.id, l.name] as [string, string]),
        ],
        (v) => set(withLevel(e, v || undefined)),
      ),
    ]);
  const actions: [string, LucideIcon, () => void][] = [
    [t("mapEditor.toFront"), BringToFrontIcon, () => reorder(xs.length - 1)],
    [t("mapEditor.toBack"), SendToBackIcon, () => reorder(0)],
    [
      t("mapEditor.duplicate"),
      CopyPlusIcon,
      () => {
        change({ ...map, [sel.list]: [...xs, structuredClone(e)] });
        p.setSel({ list: sel.list, i: xs.length });
      },
    ],
    [
      t("mapEditor.delete"),
      Trash2Icon,
      () => {
        change(setEntry(map, sel.list, sel.i, null));
        p.setSel(null);
      },
    ],
  ];
  return (
    <section aria-label={t("mapEditor.picked")} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-heading text-sm font-extrabold tracking-tight">{title}</h3>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t("mapEditor.unpick")}
          title={t("mapEditor.unpick")}
          onClick={() => p.setSel(null)}
        >
          <XIcon />
        </Button>
      </div>
      {fields.map(([label, control]) => (
        <div key={label} className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs font-semibold">{label}</span>
          {control}
        </div>
      ))}
      <div className="grid grid-cols-2 gap-1.5">
        {actions.map(([label, Icon, act]) => (
          <Button key={label} size="sm" variant="outline" onClick={act} className="justify-start">
            <Icon />
            {label}
          </Button>
        ))}
      </div>
    </section>
  );
}

// ─── the module, in the export dialog ───────────────────────────────────────────────────────────────────────────────

export function ModuleTab({
  map,
  name,
  setName,
  options,
}: {
  map: MapDrawing;
  name: string;
  setName: (name: string) => void;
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
    <div className="flex w-[min(40rem,90vw)] flex-col gap-2">
      <Field label={t("mapEditor.name")}>
        <Input
          value={name}
          placeholder={options.name}
          onChange={(e) => setName(e.currentTarget.value)}
        />
      </Field>
      <p className="text-muted-foreground text-xs">{t("mapEditor.exportAbout", { file })}</p>
      <textarea
        id="map-source"
        readOnly
        value={source}
        rows={20}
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
    </div>
  );
}
