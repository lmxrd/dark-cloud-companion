import { useMemo, useState } from "react";
import { SearchIcon, SlidersHorizontalIcon } from "lucide-react";
import { cn } from "cn";
import { useActiveGuides } from "@/components/dashboard/useActiveGuides";
import { FilterBar } from "@/components/dashboard/ChapterView";
import { useViewToggles, ViewToggles } from "@/components/dashboard/ViewToggles";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Gate } from "@/components/Gate";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { useTranslations } from "@/i18n";
import { guidePath, withBase } from "@/lib/app/base";
import { num } from "@/lib/app/format";
import { setQuery, useQueryParam, useQueryText } from "@/lib/app/url";
import { chapterById, chapterLabel, chapters } from "@/lib/gamedata/checklist/data";
import type { Guide } from "@/lib/guide/types";
import {
  CATEGORY_ORDER,
  chapterCategoryProgress,
  chapterProgressOfGuides,
  firstIncompleteChapter,
  openMissable,
  type ChapterCategory,
} from "@/lib/guide/view/dashboard";
import { guideProgress, isStepDone } from "@/lib/guide/view/progress";
import type { StepFilters } from "@/lib/guide/view/shown";
import { chapterTimeline } from "@/lib/guide/view/timeline";
import { derivedFor } from "@/lib/guide/view/use-derived";
import { isStoryPlan, plansLoad } from "@/lib/plans/combine/load";
import { setCurrentChapter } from "@/lib/state/store";
import { Timeline } from "./Timeline";

type Count = { done: number; total: number };
const pct = (c: Count | undefined) => (c?.total ? Math.round((c.done / c.total) * 100) : 0);

/**
 * The chapters as a strip of tiles, each filled as far as it is done: with a category chip, as
 * far as that category is. The current chapter is ringed; the one shown is raised.
 */
function ChapterStrip({
  guides,
  checks,
  shownId,
  currentId,
  category,
  onChapter,
}: {
  guides: Guide[];
  checks: Record<string, true>;
  shownId: string;
  currentId: string;
  category: ChapterCategory | null;
  onChapter: (id: string) => void;
}) {
  const t = useTranslations();
  return (
    <ul aria-label={t("next.chapters")} className="grid grid-cols-9 gap-1.5">
      {chapters.map((c) => {
        const p = category
          ? chapterCategoryProgress(guides, c.id, checks).find((x) => x.category === category)
          : chapterProgressOfGuides(guides, c.id, checks);
        const shown = c.id === shownId;
        return (
          <li key={c.id}>
            <button
              type="button"
              aria-pressed={shown}
              aria-label={`${chapterLabel(c)}: ${p ? t("step.progress", p) : "–"}`}
              title={chapterLabel(c)}
              onClick={() => onChapter(c.id)}
              className={cn(
                "bg-card relative grid h-11 w-full place-items-center overflow-hidden rounded-md border-2 outline-offset-2 transition-[translate,box-shadow]",
                shown ? "shadow-sticker-sm -translate-y-0.5" : "border-border/50",
                c.id === currentId && "outline-secondary outline-3",
                !p?.total && "opacity-50",
              )}
            >
              <span
                aria-hidden
                className="bg-primary absolute inset-x-0 bottom-0 transition-[height]"
                style={{ height: `${pct(p)}%` }}
              />
              <span className="font-heading relative text-sm font-extrabold tabular-nums">
                {c.phase === "main" ? c.number : t("chapter.postgameShort")}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The guides that are on, each with how far it is and its next step; one can be shown on its own. */
function GuidesPanel({
  guides,
  checks,
  only,
  onOnly,
}: {
  guides: Guide[];
  checks: Record<string, true>;
  only: string;
  onOnly: (id: string) => void;
}) {
  const t = useTranslations();
  return (
    <section className="bg-card flex flex-col gap-1 rounded-lg border-2 p-2">
      <h2 className="text-muted-foreground px-1 text-[11px] font-bold tracking-wider uppercase">
        {t("next.guides")}
      </h2>
      {guides.map((g) => {
        const p = guideProgress(g, checks);
        const next = g.steps.find((s) => !isStepDone(g, s, checks));
        const on = only === g.id;
        return (
          <button
            key={g.id}
            type="button"
            aria-pressed={on}
            onClick={() => onOnly(on ? "" : g.id)}
            className={cn(
              "flex flex-col gap-1 rounded-md border-2 px-2 py-1.5 text-left",
              on ? "border-border bg-accent/30" : "hover:bg-muted/50 border-transparent",
            )}
          >
            <span className="flex items-baseline justify-between gap-2 text-sm">
              <span className="min-w-0 truncate font-medium">{g.title}</span>
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {t("step.progress", { done: p.done, total: p.total })}
              </span>
            </span>
            <ProgressBar label={g.title} percent={pct(p)} className="h-1.5" />
            <span className="text-muted-foreground truncate text-xs">
              {next ? t("next.nextStep", { title: next.title }) : t("next.allDone")}
            </span>
          </button>
        );
      })}
      {only && (
        <div className="flex items-center justify-between gap-2 px-1 text-xs">
          <span className="text-muted-foreground">{t("next.onlyGuide")}</span>
          <Button variant="link" size="sm" className="h-auto px-0" onClick={() => onOnly("")}>
            {t("next.allGuides")}
          </Button>
        </div>
      )}
    </section>
  );
}

/** What the weapon plans that are on cost by the end of the chapter shown, against what the story has paid. */
function LoadPanel({ guides, chapterNumber }: { guides: Guide[]; chapterNumber: number }) {
  const t = useTranslations();
  const plans = useMemo(() => guides.filter(isStoryPlan), [guides]);
  const row = useMemo(
    () => plansLoad(plans, derivedFor).find((r) => r.chapter === chapterNumber),
    [plans, chapterNumber],
  );
  if (!row) return null;
  const share = (label: string, need: number, story: number) => {
    const p = story ? Math.round((need / story) * 100) : 0;
    return (
      <div className="flex items-baseline justify-between gap-2">
        <span>{label}</span>
        <span className="flex items-baseline gap-2">
          <span className="text-muted-foreground text-xs tabular-nums">
            {t("next.loadShare", { need: num(need), story: num(story) })}
          </span>
          <span className={cn("font-semibold tabular-nums", p > 100 && "text-destructive")}>
            {p}%
          </span>
        </span>
      </div>
    );
  };
  return (
    <section className="bg-card flex flex-col gap-1 rounded-lg border-2 p-3 text-sm">
      <h2 className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
        {t("next.load")}
      </h2>
      <p className="text-muted-foreground text-xs">{t("next.loadBy", { n: chapterNumber })}</p>
      {share(t("load.abs"), row.abs, row.storyAbs)}
      {share(t("load.gilda"), row.gilda, row.storyGilda)}
      <a className="text-xs font-semibold underline" href={withBase("/overview")}>
        {t("next.everyChapter")} →
      </a>
    </section>
  );
}

function NextInner() {
  const t = useTranslations();
  const { profile, checks, guides } = useActiveGuides();
  const isMobile = useIsMobile();
  const [needle, setNeedle] = useQueryText("q");
  const [searchOpen, setSearchOpen] = useState(false);
  const { activeCount } = useViewToggles();
  const asked = useQueryParam("chapter");
  const cat = useQueryParam("cat");
  const only = useQueryParam("guide");
  const currentId = profile.dashboard.currentChapter ?? firstIncompleteChapter(guides, checks);
  const chapterId = chapterById.has(asked) ? asked : currentId;
  const chapter = chapterById.get(chapterId)!;
  const next = chapters[chapters.findIndex((c) => c.id === chapterId) + 1];
  const category = (CATEGORY_ORDER as string[]).includes(cat) ? (cat as ChapterCategory) : null;
  const shownOnly = guides.some((g) => g.id === only) ? only : "";

  const filters: StepFilters = useMemo(
    () => ({
      hideDone: profile.view.hideDone,
      hidePostgame: profile.view.hidePostgame,
      hideMedalOnly: profile.view.hideMedalOnly,
      showFacts: profile.view.showFacts,
      needle: needle.trim().toLowerCase(),
      ...(category ? { category } : {}),
    }),
    [profile.view, needle, category],
  );
  const lines = useMemo(
    () => chapterTimeline(guides, chapterId, checks, filters, shownOnly || undefined),
    [guides, chapterId, checks, filters, shownOnly],
  );
  const progress = chapterProgressOfGuides(guides, chapterId, checks);
  const categories = chapterCategoryProgress(guides, chapterId, checks);
  const missable = shownOnly ? [] : openMissable(guides, checks, chapter.number);
  const chip = (active: boolean) =>
    cn(
      "shrink-0 rounded-full border-2 px-3 py-1 text-xs font-semibold whitespace-nowrap tabular-nums",
      active
        ? "border-border bg-accent text-accent-foreground shadow-sticker-sm"
        : "border-border/40 text-muted-foreground hover:border-border",
    );

  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">{t("next.title")}</h1>
      <p className="text-muted-foreground text-xs">
        {t("next.preview")}{" "}
        <a className="underline" href={withBase("/")}>
          {t("next.back")}
        </a>
      </p>

      <ChapterStrip
        guides={guides}
        checks={checks}
        shownId={chapterId}
        currentId={currentId}
        category={category}
        onChapter={(id) => setQuery({ chapter: id === currentId ? null : id })}
      />

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <h2 className="font-heading min-w-0 flex-1 truncate text-xl font-extrabold tracking-tight md:text-2xl">
            {chapterLabel(chapter)}
          </h2>
          <span className="text-muted-foreground text-sm tabular-nums">
            {t("step.progress", progress)}
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label={t("dash.search")}
            aria-pressed={searchOpen || needle !== ""}
            onClick={() => setSearchOpen((o) => !o)}
          >
            <SearchIcon />
          </Button>
          <Sheet>
            <SheetTrigger
              render={<Button variant="outline" size="icon" className="relative" />}
              aria-label={t("dash.viewMenu")}
            >
              <SlidersHorizontalIcon />
              {activeCount > 0 && (
                <span
                  aria-hidden
                  className="bg-accent text-accent-foreground absolute -top-2 -right-2 grid size-5 place-items-center rounded-full border-2 text-[10px] font-bold tabular-nums"
                >
                  {activeCount}
                </span>
              )}
            </SheetTrigger>
            <SheetContent side={isMobile ? "bottom" : "right"} className="gap-2">
              <SheetHeader>
                <SheetTitle>{t("dash.viewMenu")}</SheetTitle>
              </SheetHeader>
              <ViewToggles className="px-4 pb-4" />
            </SheetContent>
          </Sheet>
        </div>
        {(searchOpen || needle !== "") && <FilterBar needle={needle} onNeedle={setNeedle} />}
        {categories.length > 1 && (
          <div
            role="group"
            aria-label={t("dash.categoryFilter")}
            className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pt-0.5 pb-1.5 [scrollbar-width:none]"
          >
            <button
              type="button"
              aria-pressed={category === null}
              onClick={() => setQuery({ cat: null }, { replace: true })}
              className={chip(category === null)}
            >
              {t("dash.allCategories")}
            </button>
            {categories.map((c) => (
              <button
                key={c.category}
                type="button"
                aria-pressed={category === c.category}
                onClick={() =>
                  setQuery({ cat: category === c.category ? null : c.category }, { replace: true })
                }
                className={chip(category === c.category)}
              >
                {t(`dash.cat.${c.category}` as const)} {c.done}/{c.total}
              </button>
            ))}
          </div>
        )}
        {chapterId !== currentId && (
          <Button
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() => {
              setCurrentChapter(chapterId);
              setQuery({ chapter: null });
            }}
          >
            {t("dash.setCurrent")}
          </Button>
        )}
      </div>

      {guides.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("dash.noActive")}</p>
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_17rem]">
          <div className="flex flex-col gap-3 md:order-2 md:sticky md:top-4">
            <GuidesPanel
              guides={guides}
              checks={checks}
              only={shownOnly}
              onOnly={(id) => setQuery({ guide: id || null }, { replace: true })}
            />
            <LoadPanel guides={guides} chapterNumber={chapter.number} />
          </div>
          <div className="min-w-0 md:order-1">
            {lines.length === 0 && missable.length === 0 ? (
              <p className="text-muted-foreground text-sm">{t("dash.nothingHere")}</p>
            ) : (
              <Timeline
                key={`${chapterId}:${shownOnly}`}
                lines={lines}
                missable={missable}
                filters={filters}
                after={
                  next && (
                    <Button
                      variant="link"
                      className="h-auto px-0"
                      onClick={() => setQuery({ chapter: next.id === currentId ? null : next.id })}
                    >
                      {t("dash.goNext", { title: chapterLabel(next) })}
                    </Button>
                  )
                }
              />
            )}
          </div>
        </div>
      )}
      {/* Link the guides' own pages for now: the panel's buttons filter the timeline. */}
      <ul className="sr-only">
        {guides.map((g) => (
          <li key={g.id}>
            <a href={withBase(guidePath(g.id))}>{g.title}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The dashboard as one page (a preview beside the current one): chapters, the chapter's timeline and the guides. */
export function NextDashboard() {
  const t = useTranslations();
  return (
    <ErrorBoundary label={t("error.dashboard")}>
      <Gate on={["url", "state"]}>
        <NextInner />
      </Gate>
    </ErrorBoundary>
  );
}
