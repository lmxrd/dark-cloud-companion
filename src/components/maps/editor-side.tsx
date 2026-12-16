// The map editor's parts beside the canvas: the panel's Things (to pin and to draw) and Settings (the
// map's size, the picture to trace), the new-map and export dialogs, and the toolbar's tools, with
// those for what is picked.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  BoxIcon,
  BringToFrontIcon,
  ChevronDownIcon,
  CopyPlusIcon,
  CopyIcon,
  DoorOpenIcon,
  DownloadIcon,
  EggIcon,
  PenToolIcon,
  HandIcon,
  HouseIcon,
  LandPlotIcon,
  MousePointer2Icon,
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
import { setPathWidth } from "@/lib/maps/edit";
import { withLevel } from "@/lib/maps/levels";
import {
  DEFAULT_PATH_WIDTH,
  MAP_COLORS,
  SHAPE_KINDS,
  type LabelAnchor,
  type MapColor,
  type MapDrawing,
  type MapRef,
  type ShapeKind,
} from "@/lib/maps/shapes";
import { Button } from "@/components/ui/button";
import { SHAPE_COLOR, SHAPE_FILL } from "./MapLayers";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { EditorPlace, MapEditorProps, PinChoice } from "./MapEditor";
import {
  entry,
  nextDoorId,
  setEntry,
  targetKey,
  type Armed,
  type MapTarget,
  type Reference,
  type Sel,
  type Tool,
} from "./editor-model";

// ─── small parts ──────────────────────────────────────────────────────────────────────────────────

export function Section({
  title,
  children,
  about,
}: {
  /** Left out where a tab names it. */
  title?: string;
  children: ReactNode;
  about?: string;
}) {
  return (
    <section className="flex flex-col gap-2">
      {title && <h3 className="font-heading text-sm font-extrabold tracking-tight">{title}</h3>}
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
  { id: "draw-ellipse", tool: "ellipse", icon: EggIcon },
  { id: "draw-path", tool: "path", icon: PenToolIcon },
  { id: "label", tool: "label", icon: TypeIcon },
  { id: "door", tool: "door", icon: DoorOpenIcon },
];

const SHAPE_BUTTONS = TOOL_BUTTONS.filter((b) => b.id.startsWith("draw-"));
/** The shape tool used last, kept between visits: the shapes button draws it. */
const LAST_SHAPE_KEY = "gw:map-editor:last-shape";
/** The shape tool used last, which a thing armed to be drawn draws with. */
export const lastShapeTool = (): Tool =>
  (SHAPE_BUTTONS.find((b) => b.id === localStorage.getItem(LAST_SHAPE_KEY)) ?? SHAPE_BUTTONS[0]!)
    .id as Tool;

/** The toolbar's tools: select, move the view, the shapes under one button, labels and doors. */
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
  const label = (b: (typeof TOOL_BUTTONS)[number]) => {
    const name = t(`mapEditor.tool.${b.tool}` as "mapEditor.tool.rect");
    // How to keep a shape square or round, in its button's name.
    return b.tool === "rect" || b.tool === "ellipse"
      ? `${name}: ${t(`mapEditor.even.${b.tool}`)}`
      : name;
  };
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
      {TOOL_BUTTONS.filter((b) => b.id === "label" || b.id === "door").map(plain)}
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

/**
 * A shape's colour: its kind's (the first, crossed out) or one of the palette's, each a swatch drawn
 * in the tint the map gives it.
 */
export function ColorButtons({
  value,
  kind,
  onChange,
  label,
}: {
  value: MapColor | undefined;
  kind: ShapeKind;
  onChange: (c: MapColor | undefined) => void;
  label: string;
}) {
  const t = useTranslations();
  const swatch = (c: MapColor | undefined) => {
    const name = c ? t(`mapEditor.color.${c}`) : t("mapEditor.colorOfKind");
    return (
      <Button
        key={c ?? "-"}
        role="radio"
        aria-checked={value === c}
        size="icon-sm"
        variant={value === c ? "secondary" : "ghost"}
        aria-label={name}
        title={name}
        onClick={() => onChange(c)}
      >
        <svg viewBox="0 0 20 20" className="size-5" aria-hidden>
          <circle
            cx={10}
            cy={10}
            r={8}
            strokeWidth={1.5}
            className={c ? SHAPE_COLOR[c] : SHAPE_FILL[kind]}
          />
          {!c && <path d="M4.5 15.5l11-11" strokeWidth={1.5} className="stroke-muted-foreground" />}
        </svg>
      </Button>
    );
  };
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-0.5">
      {swatch(undefined)}
      {MAP_COLORS.map(swatch)}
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

/**
 * What a new map is of: a town and its things, a town's Georama layout (listed after the town, for a
 * town with Georama parts) or nothing, a blank map drawn freely. It starts empty; a map of one's own is
 * copied with Duplicate.
 */
export function NewMapForm(p: {
  places: EditorPlace[];
  onCreate: (m: { place?: string; withoutPins: boolean; name: string }) => void;
}) {
  const t = useTranslations();
  // `town:<id>`, `georama:<id>` or "" for a blank map.
  const [choice, setChoice] = useState(p.places[0] ? `town:${p.places[0].id}` : "");
  const options = p.places.flatMap((x) => [
    { value: `town:${x.id}`, name: x.name, group: x.group },
    ...(x.georama
      ? [
          {
            value: `georama:${x.id}`,
            name: `${x.name}: ${t("mapEditor.mapKind.georama")}`,
            group: x.group,
          },
        ]
      : []),
  ]);
  return (
    <form
      className="flex w-80 max-w-full flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const [kind, place] = choice.split(":");
        p.onCreate(
          place
            ? {
                place,
                withoutPins: kind === "georama",
                name: options.find((x) => x.value === choice)?.name ?? place,
              }
            : { withoutPins: false, name: t("mapEditor.new") },
        );
      }}
    >
      <Field label={t("mapEditor.place")}>
        <NativeSelect value={choice} onChange={(e) => setChoice(e.currentTarget.value)}>
          <option value="">{t("mapEditor.blank")}</option>
          <GroupedOptions
            items={options}
            group={(x) => x.group}
            value={(x) => x.value}
            label={(x) => x.name}
          />
        </NativeSelect>
      </Field>
      <p className="text-muted-foreground text-xs">
        {t(
          !choice
            ? "mapEditor.blankAbout"
            : choice.startsWith("georama:")
              ? "mapEditor.mapKind.georamaAbout"
              : "mapEditor.mapKind.townAbout",
        )}
      </p>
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

// ─── the things to pin and to draw ────────────────────────────────────────────────────────────────

export function ThingsPanel(p: {
  map: MapDrawing;
  pinKinds: MapEditorProps["pinKinds"];
  shapeKinds: MapEditorProps["shapeKinds"];
  choices: PinChoice[];
  shapeChoices: MapEditorProps["shapeChoices"];
  armed: Armed;
  arm: (a: Armed, tool: Tool) => void;
  reveal: (s: Exclude<Sel, null>) => void;
  /** Whether the map has pins: a Georama layout has none. */
  withPins: boolean;
}) {
  const t = useTranslations();
  const [pinKind, setPinKind] = useState(p.pinKinds[0]?.kind ?? "");
  // The panel's parts as tabs of their own: the pins, then each kind of thing drawn as a shape.
  const parts = [
    ...(p.withPins ? [{ id: "pins", label: t("mapEditor.pins") }] : []),
    ...p.shapeKinds.map((k) => ({ id: k.kind, label: k.label })),
  ];
  const [partChosen, setPart] = useState(parts[0]?.id ?? "");
  const part = parts.some((x) => x.id === partChosen) ? partChosen : (parts[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  // On a map of no town, every town's things, filtered by town.
  const towns = [...new Set([...p.choices, ...p.shapeChoices].flatMap((c) => c.towns ?? []))];
  const [town, setTown] = useState("");
  /** Whether a thing is among those searched for, and of the town chosen. */
  const ofTown = (c: { towns?: string[] }) => !town || !!c.towns?.includes(town);
  const found = (name: string) => !q || name.toLowerCase().includes(q);
  const choices = p.choices.filter(ofTown);
  // Every town's Georama parts by name, as one town's are.
  const shapeChoices = p.shapeChoices
    .filter(ofTown)
    .sort((a, b) => (towns.length ? a.name.localeCompare(b.name) : 0));
  const pins = new Map(p.map.pins.map((x, i) => [keyOf(x.kind, x.id), i]));
  // The things drawn as shapes, by the first shape linked to each.
  const drawn = new Map<string, number>();
  p.map.shapes.forEach((x, i) => {
    const k = x.link && keyOf(x.link.kind, x.link.id);
    if (k && !drawn.has(k)) drawn.set(k, i);
  });
  const ofKind = choices.filter((c) => c.kind === pinKind);
  const shown = ofKind.filter((c) => found(choiceLabel(c)));
  const armedKey = p.armed.pin
    ? keyOf(p.armed.pin.kind, p.armed.pin.id)
    : p.armed.shape
      ? keyOf(p.armed.shape.kind, p.armed.shape.id)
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
      {(p.armed.pin || p.armed.shape) && (
        <p className="bg-primary/15 rounded-md px-2 py-1.5 text-xs">
          {t(p.armed.pin ? "mapEditor.armed" : "mapEditor.armedShape")}
        </p>
      )}
      <Input
        type="search"
        value={query}
        placeholder={t("mapEditor.search")}
        aria-label={t("mapEditor.search")}
        onChange={(e) => setQuery(e.currentTarget.value)}
      />
      {towns.length > 0 && (
        <NativeSelect
          aria-label={t("mapEditor.town")}
          value={town}
          onChange={(e) => setTown(e.currentTarget.value)}
        >
          <option value="">{t("mapEditor.allTowns")}</option>
          {towns.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </NativeSelect>
      )}
      {parts.length > 1 && (
        <div role="tablist" className="bg-muted flex gap-1 rounded-lg p-1">
          {parts.map((x) => (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={part === x.id}
              onClick={() => setPart(x.id)}
              className={cn(
                "flex-1 rounded-md px-2 py-1 text-xs font-bold",
                part === x.id ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {x.label}
            </button>
          ))}
        </div>
      )}
      {p.withPins && part === "pins" && (
        <Section about={t("mapEditor.pinsAbout")}>
          <div className="flex items-center gap-2">
            <NativeSelect value={pinKind} onChange={(e) => setPinKind(e.currentTarget.value)}>
              {p.pinKinds.map((k) => (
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
      {p.shapeKinds.map((sk) => {
        if (part !== sk.kind) return null;
        const list = shapeChoices.filter((c) => c.kind === sk.kind);
        const listed = list.filter((c) => found(c.name));
        return (
          <Section key={sk.kind} about={t("mapEditor.shapesLinkedAbout")}>
            <span className="text-muted-foreground text-xs">
              {t("mapEditor.drawn", {
                done: list.filter((c) => drawn.has(keyOf(c.kind, c.id))).length,
                total: list.length,
              })}
            </span>
            {list.length === 0 && (
              <p className="text-muted-foreground text-xs">{t("mapEditor.noThings")}</p>
            )}
            <div className="flex flex-col">
              {listed.map((c) => {
                const k = keyOf(c.kind, c.id);
                const at = drawn.get(k);
                return row(
                  k,
                  at !== undefined,
                  () =>
                    at !== undefined
                      ? p.reveal({ list: "shapes", i: at })
                      : p.arm({ shape: { kind: c.kind, id: c.id } }, lastShapeTool()),
                  <span>{c.name}</span>,
                );
              })}
            </div>
          </Section>
        );
      })}
    </>
  );
}

// ─── what is picked, in the panel ─────────────────────────────────────────────────────────────────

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
  targets: MapTarget[];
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
      t("mapEditor.color"),
      <ColorButtons
        key="color"
        label={t("mapEditor.color")}
        value={spec.color}
        kind={spec.kind}
        onChange={(c) => {
          const { color: _, ...rest } = spec;
          set(c ? { ...rest, color: c } : rest);
        }}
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
    fields.push([
      t("mapEditor.leadsTo"),
      <LeadsTo
        key="to"
        value={spec.to}
        targets={p.targets}
        onChange={(to) => {
          const { to: _, ...rest } = spec;
          set(to ? { ...rest, to } : rest);
        }}
      />,
    ]);
    // A path is a line of a width, or closed: an area.
    if (spec.type === "path") {
      fields.push([
        t("mapEditor.pathAs"),
        select(
          t("mapEditor.pathAs"),
          spec.w === undefined ? "closed" : "line",
          [
            ["line", t("mapEditor.pathLine")],
            ["closed", t("mapEditor.pathClosed")],
          ],
          (v) => set(setPathWidth(spec, v === "line" ? DEFAULT_PATH_WIDTH : undefined)),
        ),
      ]);
      if (spec.w !== undefined)
        fields.push([
          t("mapEditor.pathWidth"),
          <NumInput
            key="width"
            min={1}
            value={spec.w}
            onChange={(n) => set(setPathWidth(spec, Math.max(1, n)))}
            className="w-24"
          />,
        ]);
    }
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
  } else if (sel.list === "doors") {
    const d = map.doors![sel.i]!;
    title = t("mapEditor.tool.door");
    fields.push([
      t("mapEditor.doorName"),
      <Input
        key="name"
        aria-label={t("mapEditor.doorName")}
        placeholder={d.id}
        value={d.name ?? ""}
        onChange={(ev) => {
          const name = ev.currentTarget.value;
          const { name: _, ...rest } = d;
          change(setEntry(map, "doors", sel.i, name ? { ...rest, name } : rest), `door:${sel.i}`);
        }}
      />,
    ]);
    fields.push([
      t("mapEditor.leadsTo"),
      <LeadsTo
        key="to"
        value={d.to}
        targets={p.targets}
        onChange={(to) => {
          const { to: _, ...rest } = d;
          set(to ? { ...rest, to } : rest);
        }}
      />,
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
        // A door's copy is a door of its own, with an id of its own.
        const copy =
          sel.list === "doors"
            ? { ...structuredClone(e), id: nextDoorId(map) }
            : structuredClone(e);
        change({ ...map, [sel.list]: [...xs, copy] });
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

/**
 * Where a door or a shape leads: a map, then the door on it to arrive at. A map that is gone keeps
 * its place in the list, marked so.
 */
function LeadsTo({
  value,
  targets,
  onChange,
}: {
  value?: MapRef;
  targets: MapTarget[];
  onChange: (to: MapRef | undefined) => void;
}) {
  const t = useTranslations();
  const current = value ? targets.find((x) => targetKey(x.ref) === targetKey(value)) : undefined;
  const groups = [...new Set(targets.map((x) => x.group))];
  return (
    <div className="flex flex-col gap-1.5">
      <NativeSelect
        aria-label={t("mapEditor.leadsTo")}
        value={value ? targetKey(value) : ""}
        onChange={(ev) => {
          const next = targets.find((x) => targetKey(x.ref) === ev.currentTarget.value);
          onChange(next ? { ...next.ref } : undefined);
        }}
        className="w-full"
      >
        <option value="">{t("mapEditor.leadsNowhere")}</option>
        {value && !current && (
          <option value={targetKey(value)}>{t("mapEditor.mapGone", { id: value.map })}</option>
        )}
        {groups.map((g) => (
          <optgroup key={g} label={g}>
            {targets
              .filter((x) => x.group === g)
              .map((x) => (
                <option key={targetKey(x.ref)} value={targetKey(x.ref)}>
                  {x.name}
                </option>
              ))}
          </optgroup>
        ))}
      </NativeSelect>
      {value && current && current.doors.length > 0 && (
        <NativeSelect
          aria-label={t("mapEditor.arriveAt")}
          value={value.door ?? ""}
          onChange={(ev) => {
            const door = ev.currentTarget.value;
            const { door: _, ...rest } = value;
            onChange(door ? { ...rest, door } : rest);
          }}
          className="w-full"
        >
          <option value="">{t("mapEditor.arriveAnywhere")}</option>
          {current.doors.map((d) => (
            <option key={d.id} value={d.id}>
              {t("mapEditor.arriveAtDoor", { name: d.name ?? d.id })}
            </option>
          ))}
        </NativeSelect>
      )}
    </div>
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
