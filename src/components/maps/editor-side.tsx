// The map editor's side panels: the map (its place, size, floors and picture to trace), the things to
// pin and stamp, what is picked, and the module the map is written as; and the toolbar's tools.
import { useMemo, useState, type ReactNode } from "react";
import {
  CircleDotIcon,
  CircleIcon,
  CopyIcon,
  DownloadIcon,
  EggIcon,
  HandIcon,
  HexagonIcon,
  MinusIcon,
  MousePointer2Icon,
  PentagonIcon,
  RainbowIcon,
  SquareIcon,
  TypeIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { setField, shapeFields } from "@/lib/maps/edit";
import { fileName, mapSource, type ExportOptions } from "@/lib/maps/export";
import { SHAPE_KINDS, type LabelAnchor, type MapDrawing, type ShapeKind } from "@/lib/maps/shapes";
import { STAMP_NAMES, STAMPS, type StampName } from "@/lib/maps/stamps";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { MapShapes } from "./MapLayers";
import { EMPTY_MAP, type MapEditorProps, type PinChoice } from "./MapEditor";
import {
  entry,
  setEntry,
  withLevel,
  type Armed,
  type Reference,
  type Sel,
  type Tool,
} from "./editor-model";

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

// ─── the map ──────────────────────────────────────────────────────────────────────────────────────

export function MapPanel(p: {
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
          <div key={l.id} className="flex items-end gap-1">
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

export function ThingsPanel(p: {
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

export function PickedPanel(p: {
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
            {s.link && !p.stampChoices.some((c) => keyOf(c.kind, c.id) === linkValue) && (
              <option value={linkValue}>{t("mapEditor.notHere", { id: String(s.link.id) })}</option>
            )}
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
