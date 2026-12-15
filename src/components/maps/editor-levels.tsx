// The map's levels on the canvas: a card at its bottom left with the top level highest, where a level
// is shown, added and moved up or down; folded, a slim column of the levels' numbers.
import { useState } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  LayersIcon,
  PlusIcon,
} from "lucide-react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { ALL_LEVELS } from "@/lib/maps/levels";
import type { MapLevel } from "@/lib/maps/shapes";

/** Whether the levels are folded, kept between visits. */
const FOLDED_KEY = "gw:map-editor:levels-folded";

const CARD =
  "bg-card absolute bottom-3 left-3 z-10 rounded-xl border-2 shadow-[4px_4px_0_rgb(0_0_0/0.3)]";
const ROW = "flex min-h-9 items-center gap-2 rounded-lg px-2 text-left text-sm";
const ON = "bg-primary text-primary-foreground font-semibold";

export function LevelPicker({
  levels,
  view,
  front,
  onShow,
  onAdd,
  onMove,
}: {
  /** The map's levels, lowest first. */
  levels: MapLevel[];
  view: string;
  front: string;
  onShow: (id: string) => void;
  onAdd: () => void;
  /** Level `i` moved up (1) or down (-1). */
  onMove: (i: number, d: 1 | -1) => void;
}) {
  const t = useTranslations();
  const [folded, setFolded] = useState(() => localStorage.getItem(FOLDED_KEY) === "1");
  const fold = (f: boolean) => {
    setFolded(f);
    localStorage.setItem(FOLDED_KEY, f ? "1" : "0");
  };
  // The top level first, as a building's floors are.
  const top = [...levels.entries()].reverse();
  const all = view === ALL_LEVELS;
  /** Shown alone, or in front when all are shown. */
  const state = (id: string) => (view === id ? "on" : all && front === id ? "front" : "off");

  if (folded)
    return (
      <nav
        aria-label={t("mapEditor.levelsTitle")}
        className={cn(CARD, "flex w-12 flex-col items-center gap-0.5 p-0.5")}
      >
        {top.map(([i, l]) => (
          <button
            key={l.id}
            type="button"
            aria-pressed={view === l.id}
            aria-label={l.name}
            title={state(l.id) === "front" ? `${l.name} · ${t("mapEditor.levelFront")}` : l.name}
            onClick={() => onShow(l.id)}
            className={cn(
              "size-10 rounded-lg text-sm font-bold",
              state(l.id) === "on" ? ON : "hover:bg-muted",
              state(l.id) === "front" && "ring-primary ring-2 ring-inset",
            )}
          >
            {i + 1}
          </button>
        ))}
        {levels.length > 1 && (
          <button
            type="button"
            aria-pressed={all}
            aria-label={t("mapEditor.allLevels")}
            title={t("mapEditor.allLevels")}
            onClick={() => onShow(ALL_LEVELS)}
            className={cn(
              "flex size-10 items-center justify-center rounded-lg",
              all ? ON : "hover:bg-muted",
            )}
          >
            <LayersIcon className="size-4" />
          </button>
        )}
        {levels.length > 0 && <div className="bg-border/40 my-0.5 h-0.5 w-7" />}
        <button
          type="button"
          aria-label={t("mapEditor.levelsUnfold")}
          title={t("mapEditor.levelsUnfold")}
          onClick={() => fold(false)}
          className="text-muted-foreground hover:bg-muted flex size-10 items-center justify-center rounded-lg"
        >
          <ChevronRightIcon className="size-4" />
        </button>
      </nav>
    );

  return (
    <nav
      aria-label={t("mapEditor.levelsTitle")}
      className={cn(CARD, "flex w-52 flex-col gap-0.5 p-1.5")}
    >
      <div className="flex items-center justify-between pl-2">
        <span className="text-muted-foreground text-xs font-semibold">
          {t("mapEditor.levelsTitle")}
        </span>
        <button
          type="button"
          aria-label={t("mapEditor.levelsFold")}
          title={t("mapEditor.levelsFold")}
          onClick={() => fold(true)}
          className="text-muted-foreground hover:bg-muted flex size-8 items-center justify-center rounded-lg"
        >
          <ChevronLeftIcon className="size-4" />
        </button>
      </div>
      {top.map(([i, l]) => (
        <div
          key={l.id}
          className={cn(
            "group flex items-center rounded-lg",
            state(l.id) === "on" ? ON : "hover:bg-muted",
            state(l.id) === "front" && "ring-primary ring-2 ring-inset",
          )}
        >
          <button
            type="button"
            aria-pressed={view === l.id}
            title={state(l.id) === "front" ? t("mapEditor.levelFront") : undefined}
            onClick={() => onShow(l.id)}
            className={cn(ROW, "min-w-0 flex-1")}
          >
            <span className="w-4 shrink-0 text-xs font-bold opacity-70">{i + 1}</span>
            <span className="truncate">{l.name}</span>
          </button>
          {(
            [
              [1, ArrowUpIcon, t("mapEditor.levelUp"), i === levels.length - 1],
              [-1, ArrowDownIcon, t("mapEditor.levelDown"), i === 0],
            ] as const
          ).map(([d, Icon, label, off]) => (
            <button
              key={d}
              type="button"
              disabled={off}
              aria-label={`${label}: ${l.name}`}
              title={label}
              onClick={() => onMove(i, d)}
              className="flex size-7 shrink-0 items-center justify-center rounded-md opacity-0 group-hover:opacity-100 hover:bg-black/15 focus-visible:opacity-100 disabled:invisible"
            >
              <Icon className="size-3.5" />
            </button>
          ))}
        </div>
      ))}
      <button
        type="button"
        onClick={onAdd}
        className={cn(ROW, "text-muted-foreground hover:bg-muted hover:text-foreground")}
      >
        <PlusIcon className="size-4" />
        {t("mapEditor.levelAdd")}
      </button>
      {levels.length > 1 && (
        <>
          <div className="bg-border/40 mx-1 my-0.5 h-0.5" />
          <button
            type="button"
            aria-pressed={all}
            onClick={() => onShow(ALL_LEVELS)}
            className={cn(ROW, all ? ON : "hover:bg-muted")}
          >
            <LayersIcon className="size-4" />
            {t("mapEditor.allLevels")}
          </button>
        </>
      )}
    </nav>
  );
}
