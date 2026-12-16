// The map's levels on the canvas: a card at its bottom left with the top level highest, where a level
// is shown, added and moved up or down; folded, a slim column of the levels' numbers. Without the
// editing callbacks it only shows a level (a map's page), folded at first and then as last chosen there.
import { useEffect, useState } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  LayersIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { Input } from "@/components/ui/input";
import { ALL_LEVELS } from "@/lib/maps/levels";
import type { MapLevel } from "@/lib/maps/shapes";

/** Whether the levels are folded, kept between visits: in the editor, and on a map's page. */
const FOLDED_KEY = "gw:map-editor:levels-folded";
const VIEW_FOLDED_KEY = "gw:map:levels-folded";

const CARD =
  "bg-card absolute bottom-3 left-3 z-10 rounded-xl border-2 shadow-[4px_4px_0_rgb(0_0_0/0.3)]";
const ROW = "flex min-h-9 items-center gap-2 rounded-lg px-2 text-left text-sm";
const ON = "bg-primary text-primary-foreground font-semibold";

export function LevelPicker({
  levels,
  view,
  front,
  ground,
  mark,
  onShow,
  onFront,
  onAdd,
  onMove,
  onRename,
  onRemove,
  inUse,
}: {
  /** The map's levels, lowest first. */
  levels: MapLevel[];
  view: string;
  front: string;
  /** The ground level's id, which can't be removed. */
  ground: string | undefined;
  /** A level's number from the ground as shown: "G", "+1", "−1". */
  mark: (id: string) => string;
  onShow: (id: string) => void;
  /** The level brought to the front while all are shown. */
  onFront: (id: string) => void;
  /** A level added above the top one or below the lowest (the first one is the ground). */
  onAdd?: (where: "above" | "below") => void;
  /** Level `i` moved up (1) or down (-1). */
  onMove?: (i: number, d: 1 | -1) => void;
  onRename?: (i: number, name: string) => void;
  /** Level `i` removed; only one with nothing on it. */
  onRemove?: (i: number) => void;
  /** How many things are on a level. */
  inUse?: (id: string) => number;
}) {
  const t = useTranslations();
  /** Whether the levels can be changed here (the editor), or only shown (a map's page). */
  const editable = !!(onAdd && onMove && onRename && onRemove && inUse);
  const key = editable ? FOLDED_KEY : VIEW_FOLDED_KEY;
  // The editor renders in the browser only; a map's page on the server too, so it reads the choice
  // once it is in the browser, and its first render is the server's.
  // On a map's page it starts folded, unless unfolded there before.
  const [folded, setFolded] = useState(() => (editable ? localStorage.getItem(key) === "1" : true));
  useEffect(() => {
    if (!editable && localStorage.getItem(key) === "0") setFolded(false);
  }, [editable, key]);
  const fold = (f: boolean) => {
    setFolded(f);
    localStorage.setItem(key, f ? "1" : "0");
  };
  // The top level first, as a building's floors are.
  const top = [...levels.entries()].reverse();
  const all = view === ALL_LEVELS;
  const [editing, setEditing] = useState<string | null>(null);
  /** The level's name typed in place kept, unless left empty. */
  const rename = (i: number, input: HTMLInputElement) => {
    if (editing === null) return;
    setEditing(null);
    const name = input.value.trim();
    if (name && name !== levels[i]?.name) onRename?.(i, name);
  };
  const addButton = (where: "above" | "below") => (
    <button
      type="button"
      onClick={() => onAdd?.(where)}
      className={cn(ROW, "text-muted-foreground hover:bg-muted hover:text-foreground")}
    >
      <PlusIcon className="size-4" />
      {t(
        !levels.length
          ? "mapEditor.levelAdd"
          : where === "above"
            ? "mapEditor.levelAddAbove"
            : "mapEditor.levelAddBelow",
      )}
    </button>
  );
  /** The level picked: the one shown, or the one in front while all are shown. */
  const picked = (id: string) => (all ? front === id : view === id);
  /** A level picked: shown alone, or brought to the front while all are shown. */
  const pick = (id: string) => (all ? onFront(id) : onShow(id));
  /** All levels shown, or only the one in front. */
  const toggleAll = () => onShow(all ? front : ALL_LEVELS);
  /** The all-levels toggle while it is on: a tint, so that it doesn't read as a picked level. */
  const ALL_ON = "bg-primary/20 text-primary";

  if (folded)
    return (
      <nav
        aria-label={t("mapEditor.levelsTitle")}
        className={cn(CARD, "flex w-auto flex-col items-center gap-px rounded-lg p-0.5")}
      >
        {top.map(([, l]) => (
          <button
            key={l.id}
            type="button"
            aria-pressed={picked(l.id)}
            aria-label={l.name}
            title={all && picked(l.id) ? `${l.name} · ${t("mapEditor.levelFront")}` : l.name}
            onClick={() => pick(l.id)}
            className={cn(
              "size-7 rounded-md text-[11px] font-bold",
              picked(l.id) ? ON : "hover:bg-muted",
            )}
          >
            {mark(l.id)}
          </button>
        ))}
        {levels.length > 1 && (
          <button
            type="button"
            aria-pressed={all}
            aria-label={t("mapEditor.allLevels")}
            title={t("mapEditor.allLevels")}
            onClick={toggleAll}
            className={cn(
              "flex size-7 items-center justify-center rounded-md",
              all ? ALL_ON : "text-muted-foreground hover:bg-muted",
            )}
          >
            <LayersIcon className="size-3.5" />
          </button>
        )}
        {levels.length > 0 && <div className="bg-border/40 h-px w-5" />}
        <button
          type="button"
          aria-label={t("mapEditor.levelsUnfold")}
          title={t("mapEditor.levelsUnfold")}
          onClick={() => fold(false)}
          className="text-muted-foreground hover:bg-muted flex size-7 items-center justify-center rounded-md"
        >
          <ChevronRightIcon className="size-3.5" />
        </button>
      </nav>
    );

  return (
    <nav
      aria-label={t("mapEditor.levelsTitle")}
      className={cn(CARD, "flex w-44 flex-col gap-0.5 p-1.5")}
    >
      <div className="flex items-center justify-between pl-2">
        <span className="text-muted-foreground text-xs font-semibold">
          {t("mapEditor.levelsTitle")}
        </span>
        {
          <button
            type="button"
            aria-label={t("mapEditor.levelsFold")}
            title={t("mapEditor.levelsFold")}
            onClick={() => fold(true)}
            className="text-muted-foreground hover:bg-muted flex size-8 items-center justify-center rounded-lg"
          >
            <ChevronLeftIcon className="size-4" />
          </button>
        }
      </div>
      {editable && levels.length > 0 && addButton("above")}
      {top.map(([i, l]) =>
        editing === l.id ? (
          <form
            key={l.id}
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              rename(i, e.currentTarget.elements.namedItem("name") as HTMLInputElement);
            }}
          >
            <Input
              name="name"
              aria-label={t("mapEditor.levelTitle")}
              defaultValue={l.name}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onBlur={(e) => rename(i, e.currentTarget)}
              onKeyDown={(e) => {
                if (e.key !== "Escape") return;
                // Put back, so that the blur as it closes changes nothing.
                e.currentTarget.value = l.name;
                setEditing(null);
              }}
              className="h-9 min-w-0 flex-1"
            />
            <button
              type="button"
              disabled={l.id === ground || (inUse?.(l.id) ?? 0) > 0}
              aria-label={`${t("mapEditor.levelRemove")}: ${l.name}`}
              title={
                l.id === ground
                  ? t("mapEditor.levelIsGround")
                  : inUse?.(l.id)
                    ? t("mapEditor.levelInUse", { n: inUse(l.id) })
                    : t("mapEditor.levelRemove")
              }
              // Pressed without taking the field's focus, so that leaving it doesn't end the editing first.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setEditing(null);
                onRemove?.(i);
              }}
              className="hover:bg-muted flex size-8 shrink-0 items-center justify-center rounded-md disabled:opacity-30"
            >
              <Trash2Icon className="size-4" />
            </button>
          </form>
        ) : (
          <div
            key={l.id}
            className={cn(
              "group flex items-center rounded-lg",
              picked(l.id) ? ON : "hover:bg-muted",
            )}
          >
            <button
              type="button"
              aria-pressed={picked(l.id)}
              title={all && picked(l.id) ? `${l.name} · ${t("mapEditor.levelFront")}` : l.name}
              onClick={() => pick(l.id)}
              onDoubleClick={editable ? () => setEditing(l.id) : undefined}
              className={cn(ROW, "min-w-0 flex-1")}
            >
              <span className="w-5 shrink-0 text-xs font-bold tabular-nums opacity-70">
                {mark(l.id)}
              </span>
              <span className="truncate">{l.name}</span>
            </button>
            {/* The level's buttons take room only while the pointer or focus is on it. */}
            {(editable
              ? ([
                  ["edit", PencilIcon, t("mapEditor.levelRename"), false, () => setEditing(l.id)],
                  [
                    "up",
                    ArrowUpIcon,
                    t("mapEditor.levelUp"),
                    i === levels.length - 1,
                    () => onMove?.(i, 1),
                  ],
                  ["down", ArrowDownIcon, t("mapEditor.levelDown"), i === 0, () => onMove?.(i, -1)],
                ] as const)
              : []
            ).map(([key, Icon, label, off, act]) => (
              <button
                key={key}
                type="button"
                disabled={off}
                aria-label={`${label}: ${l.name}`}
                title={label}
                onClick={act}
                className="hidden size-6 shrink-0 items-center justify-center rounded-md group-focus-within:flex group-hover:flex hover:bg-black/15 disabled:opacity-30"
              >
                <Icon className="size-3.5" />
              </button>
            ))}
          </div>
        ),
      )}
      {editable && addButton(levels.length ? "below" : "above")}
      {levels.length > 1 && (
        <>
          <div className="bg-border/40 mx-1 my-0.5 h-0.5" />
          <button
            type="button"
            aria-pressed={all}
            onClick={toggleAll}
            className={cn(ROW, all ? ALL_ON : "hover:bg-muted")}
          >
            <LayersIcon className="size-4" />
            {t("mapEditor.allLevels")}
          </button>
        </>
      )}
    </nav>
  );
}
