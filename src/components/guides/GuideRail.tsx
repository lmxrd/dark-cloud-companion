// A guide's notes as one rail through the game: each chapter a heading on it, its lines under it,
// as Tracking shows a chapter. With the story switched on, the walkthrough's moments are there too,
// so the guide reads as it will on Tracking once it is followed.
import { useEffect, useMemo, useState } from "react";
import {
  BookOpenIcon,
  ChevronDownIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
} from "lucide-react";
import { cn } from "cn";
import { ChapterNotes } from "@/components/chapter/ChapterNotes";
import { Timeline } from "@/components/tracking/Timeline";
import { planColors } from "@/components/tracking/plan-colors";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import { chapterById, chapterLabel, chapters } from "@/lib/gamedata/checklist/data";
import { groupByChapter } from "@/lib/guide/edit/ops";
import { mainWalkthrough } from "@/lib/guide/main";
import { MAIN_GUIDE_ID, type Guide } from "@/lib/guide/types";
import { stepsProgress } from "@/lib/guide/view/progress";
import type { StepFilters } from "@/lib/guide/view/shown";
import { anytimeTimeline, chapterTimeline, type TimelineLine } from "@/lib/guide/view/timeline";
import { useChecks } from "@/lib/state/use-app-store";

/** The anchor of a guide's step on the page. */
export const stepAnchor = (id: string) => `step-${id}`;
const NONE: never[] = [];
const NO_COLORS = new Map<string, string>();
const groupKey = (chapterId: string | undefined) => chapterId ?? "anytime";
const pctOf = (p: { done: number; total: number }) =>
  p.total ? Math.round((p.done / p.total) * 100) : 0;

export function GuideRail({
  guide,
  filters,
  needle,
  onNeedle,
  story,
  onStory,
  current,
  reveal,
}: {
  guide: Guide;
  /** The view filters; `needle` is the search below. */
  filters: StepFilters;
  needle: string;
  onNeedle: (q: string) => void;
  /** Whether the story's moments are shown with the guide's notes. */
  story: boolean;
  onStory: (on: boolean) => void;
  /** The chapter of the guide's next step, open to start with. */
  current?: string;
  /** A step to open the chapter of and scroll to; a new `n` does it again. */
  reveal?: { chapterId?: string; stepId: string; n: number };
}) {
  const t = useTranslations();
  const checks = useChecks();
  // Chapter groups the user opened or closed; the rest follow the default.
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  // "Expand all" / "Collapse all": every chapter and line, until the next one (a new round
  // starts the timelines afresh, so lines opened by hand follow it too).
  const [expanded, setExpanded] = useState<boolean | undefined>(undefined);
  const [expandRound, setExpandRound] = useState(0);
  useEffect(() => {
    if (!reveal) return;
    setOpened((o) => ({ ...o, [groupKey(reveal.chapterId)]: true }));
    // Wait for the chapter to open before scrolling.
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        document
          .getElementById(stepAnchor(reveal.stepId))
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      ),
    );
  }, [reveal]);

  const own = useMemo(() => [...groupByChapter(guide.steps)], [guide]);
  // With the story, every chapter (as Tracking has them); without, the guide's own.
  const keys = useMemo(() => {
    if (!story) return own.map(([c]) => c);
    const shown: (string | undefined)[] = chapters
      .filter((c) => c.phase === "main" || !filters.hidePostgame)
      .map((c) => c.id);
    return own.some(([c]) => !c) ? [...shown, undefined] : shown;
  }, [own, story, filters.hidePostgame]);
  const stepsOf = new Map(own.map(([c, placed]) => [groupKey(c), placed]));
  const guides = story ? [mainWalkthrough, guide] : [guide];
  const colors = story ? planColors(guides) : NO_COLORS;

  const isGroupOpen = (key: string) =>
    opened[key] ??
    expanded ??
    ((!story && keys.length <= 2) || !!needle || key === groupKey(current));
  const allOpen = expanded === true && keys.every((c) => isGroupOpen(groupKey(c)));
  const expandAll = (open: boolean) => {
    setOpened({});
    setExpanded(open);
    setExpandRound((n) => n + 1);
  };
  // Only the guide's own steps are anchors: the story's ids are its own.
  const anchor = (line: TimelineLine) =>
    line.guide.id === guide.id ? stepAnchor(line.step.id) : undefined;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          className="max-w-xs"
          placeholder={t("guides.searchGuide")}
          aria-label={t("guides.searchGuide")}
          value={needle}
          onChange={(e) => onNeedle(e.target.value)}
        />
        <Button variant="outline" size="sm" onClick={() => expandAll(!allOpen)}>
          {allOpen ? <ChevronsDownUpIcon /> : <ChevronsUpDownIcon />}
          {allOpen ? t("guides.collapseAll") : t("guides.expandAll")}
        </Button>
        {guide.id !== MAIN_GUIDE_ID && (
          <label className="ml-auto flex items-center gap-2 text-sm font-medium">
            <BookOpenIcon className="text-muted-foreground size-4" aria-hidden />
            {t("guides.withStory")}
            <Switch checked={story} onCheckedChange={onStory} />
          </label>
        )}
      </div>
      {/* One rail through the whole guide: each chapter a heading on it, its lines under it. */}
      <div className="relative flex flex-col gap-1 before:absolute before:top-4 before:bottom-4 before:left-[15px] before:border-l-2 before:border-dashed">
        {keys.map((chapterId) => {
          const chapter = chapterId ? chapterById.get(chapterId) : undefined;
          const key = groupKey(chapterId);
          const placed = stepsOf.get(key) ?? [];
          const gp = stepsProgress(
            guide,
            placed.map((x) => x.step),
            checks,
          );
          const finished = gp.total > 0 && gp.done === gp.total;
          const title = chapter
            ? chapter.phase === "main"
              ? chapter.title
              : chapterLabel(chapter)
            : t("dash.anytime");
          const lines = chapterId
            ? // Steps of earlier chapters are under those chapters here.
              chapterTimeline(guides, chapterId, checks, filters).filter(
                (l) => l.carriedFrom === undefined,
              )
            : anytimeTimeline([guide], checks, filters);
          if (needle && lines.length === 0) return null;
          return (
            <Collapsible
              key={key}
              open={isGroupOpen(key)}
              onOpenChange={(v) => setOpened((o) => ({ ...o, [key]: v }))}
            >
              <CollapsibleTrigger className="group/chapter flex w-full items-center gap-3 py-2 text-left">
                <span
                  aria-hidden
                  className={cn(
                    "font-heading relative z-10 grid size-8 shrink-0 place-items-center rounded-full border-2 text-sm font-extrabold tabular-nums",
                    finished ? "bg-primary text-primary-foreground" : "bg-card shadow-sticker-sm",
                  )}
                >
                  {chapter?.phase === "main" ? chapter.number : chapter ? "★" : "∞"}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-heading truncate text-lg font-extrabold tracking-tight">
                      {title}
                    </span>
                    <span className="text-muted-foreground flex shrink-0 items-center gap-1 text-xs tabular-nums">
                      {gp.total > 0
                        ? t("step.progress", { done: gp.done, total: gp.total })
                        : placed.length || null}
                      <ChevronDownIcon className="size-4 transition-transform group-data-[panel-open]/chapter:rotate-180" />
                    </span>
                  </span>
                  {gp.total > 0 && (
                    <span aria-hidden className="bg-muted h-1 w-full overflow-hidden rounded-full">
                      <span
                        className="bg-primary block h-full"
                        style={{ width: `${pctOf(gp)}%` }}
                      />
                    </span>
                  )}
                </span>
              </CollapsibleTrigger>
              <CollapsibleContent className="flex flex-col gap-2 pb-3">
                {(story || guide.id === MAIN_GUIDE_ID) && chapterId && !needle && (
                  <div className="pl-11">
                    <ChapterNotes chapterId={chapterId} />
                  </div>
                )}
                <Timeline
                  key={`${key}-${expandRound}-${story}`}
                  lines={lines}
                  missable={NONE}
                  filters={filters}
                  colors={colors}
                  single={!story}
                  openAll={expanded}
                  anchor={anchor}
                />
              </CollapsibleContent>
            </Collapsible>
          );
        })}
      </div>
    </>
  );
}
