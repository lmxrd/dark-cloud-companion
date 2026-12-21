import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  BookOpenIcon,
  SearchIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "cn";
import { ChapterNotes } from "@/components/chapter/ChapterNotes";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Gate } from "@/components/Gate";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { useWide } from "@/hooks/use-wide";
import { useTranslations } from "@/i18n";
import { guidePath, stripBase, withBase } from "@/lib/app/base";
import { pageTitle } from "@/lib/app/page-title";
import {
  navigate,
  setQuery,
  usePageTitle,
  usePathname,
  useQueryParam,
  useQueryText,
} from "@/lib/app/url";
import { chapterById, chapterLabel, chapters } from "@/lib/gamedata/checklist/data";
import type { Guide } from "@/lib/guide/types";
import {
  CATEGORY_ORDER,
  chapterCategoryProgress,
  chapterProgressOfGuides,
  lostByChapter,
  lostMissables,
  firstIncompleteChapter,
  openMissable,
  type ChapterCategory,
} from "@/lib/guide/view/dashboard";
import { guideProgress, isStepDone } from "@/lib/guide/view/progress";
import type { StepFilters } from "@/lib/guide/view/shown";
import { anytimeTimeline, chapterTimeline } from "@/lib/guide/view/timeline";
import { isStoryPlan } from "@/lib/plans/combine/load";
import { setCurrentChapter } from "@/lib/state/store";
import { FilterBar } from "./FilterBar";
import { chapterPath, parseChapterPath } from "./route";
import { ChapterEnd, Timeline } from "./Timeline";
import { PlanDot, planColors } from "./plan-colors";
import { PlansLoadLines } from "./PlansLoadLines";
import { useActiveGuides } from "./useActiveGuides";
import { useViewToggles, ViewToggles } from "./ViewToggles";

type Count = { done: number; total: number };
const pct = (c: Count | undefined) => (c?.total ? Math.round((c.done / c.total) * 100) : 0);

/**
 * The chapters as a rail of thin bars, each filled as far as it is done (with a category chip, as
 * far as that category is), numbered under it. The chapter shown is marked; the current one has
 * a dot.
 */
function ChapterRail({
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
  // Missables lost by the chapter the player is in, a share of their chapter's bar after what is done.
  const lost = lostByChapter(
    lostMissables(guides, checks, chapters.find((c) => c.id === currentId)?.number ?? 0),
    category,
  );
  return (
    <ul
      aria-label={t("next.chapters")}
      className="grid gap-1"
      style={{ gridTemplateColumns: `repeat(${chapters.length}, minmax(0, 1fr))` }}
    >
      {chapters.map((c) => {
        const p = category
          ? chapterCategoryProgress(guides, c.id, checks).find((x) => x.category === category)
          : chapterProgressOfGuides(guides, c.id, checks);
        const shown = c.id === shownId;
        const gone = Math.min(lost.get(c.id) ?? 0, p ? p.total - p.done : 0);
        return (
          <li key={c.id}>
            <button
              type="button"
              aria-pressed={shown}
              aria-label={`${chapterLabel(c)}: ${p ? t("step.progress", { done: p.done, total: p.total }) : "–"}${gone ? `, ${t("dash.lostN", { n: gone })}` : ""}`}
              title={chapterLabel(c)}
              onClick={() => onChapter(c.id)}
              className={cn(
                "group flex w-full flex-col items-stretch gap-1 rounded-md px-0.5 pt-1.5 pb-0.5",
                !p?.total && "opacity-40",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "bg-muted relative block overflow-hidden rounded-full border-2 transition-[height]",
                  shown
                    ? "border-border h-3"
                    : "group-hover:border-border/60 h-2 border-transparent",
                )}
              >
                <span
                  className="bg-primary absolute inset-y-0 left-0"
                  style={{ width: `${pct(p)}%` }}
                />
                {gone > 0 && (
                  <span
                    className="bg-accent absolute inset-y-0"
                    style={{
                      left: `${pct(p)}%`,
                      // At least a sliver, so that one lost thing shows.
                      width: `${Math.max(pct({ done: gone, total: p!.total }), 4)}%`,
                    }}
                  />
                )}
              </span>
              <span
                className={cn(
                  "flex items-center justify-center gap-1 text-[11px] tabular-nums",
                  shown ? "text-foreground font-bold" : "text-muted-foreground",
                )}
              >
                {c.phase === "main" ? c.number : t("chapter.postgameShort")}
                {c.id === currentId && (
                  <span className="bg-secondary size-1.5 rounded-full" aria-hidden />
                )}
              </span>
              {gone > 0 && (
                <span
                  aria-hidden
                  className="text-destructive text-[11px] leading-none tabular-nums"
                >
                  {t("dash.lostN", { n: gone })}
                </span>
              )}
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
  colors,
  checks,
  only,
  onOnly,
}: {
  guides: Guide[];
  colors: Map<string, string>;
  checks: Record<string, true>;
  only: string;
  onOnly: (id: string) => void;
}) {
  const t = useTranslations();
  return (
    <div role="group" aria-label={t("next.guides")} className="flex flex-col">
      {guides.map((g) => {
        const p = guideProgress(g, checks);
        const next = g.steps.find((s) => !isStepDone(g, s, checks));
        const on = only === g.id;
        return (
          <div key={g.id} className="flex items-start gap-0.5">
            <button
              type="button"
              aria-pressed={on}
              onClick={() => onOnly(on ? "" : g.id)}
              className={cn(
                "flex min-w-0 flex-1 flex-col gap-1 rounded-md px-2 py-1.5 text-left",
                on ? "bg-accent/25" : "hover:bg-muted/50",
              )}
            >
              <span className="flex items-baseline justify-between gap-2 text-sm">
                <span className="flex min-w-0 items-center gap-1.5">
                  <PlanDot color={colors.get(g.id)} title={g.title} />
                  <span className={cn("min-w-0 truncate", on && "font-semibold")}>{g.title}</span>
                </span>
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  {t("step.progress", { done: p.done, total: p.total })}
                </span>
              </span>
              <ProgressBar label={g.title} percent={pct(p)} className="h-1" />
              <span className="text-muted-foreground truncate text-[11px]">
                {next ? t("next.nextStep", { title: next.title }) : t("next.allDone")}
              </span>
            </button>
            {/* The button shows the guide on its own here; this opens its page. */}
            <a
              href={withBase(guidePath(g))}
              aria-label={t("next.openGuide", { title: g.title })}
              title={t("next.openGuide", { title: g.title })}
              className="text-muted-foreground hover:bg-muted/50 hover:text-foreground grid size-8 shrink-0 place-items-center rounded-md [&_svg]:size-4"
            >
              <BookOpenIcon aria-hidden />
            </a>
          </div>
        );
      })}
      {only && (
        <Button variant="link" size="sm" className="h-auto w-fit px-2" onClick={() => onOnly("")}>
          {t("next.allGuides")}
        </Button>
      )}
    </div>
  );
}

/** A heading in the side panel. */
const PanelHeading = ({ children }: { children: ReactNode }) => (
  <h2 className="text-muted-foreground px-2 text-[11px] font-bold tracking-wider uppercase">
    {children}
  </h2>
);

/** What the weapon plans that are on cost by the end of the chapter shown, against what the story has paid. */
function LoadPanel({ guides, chapterNumber }: { guides: Guide[]; chapterNumber: number }) {
  const t = useTranslations();
  const plans = useMemo(() => guides.filter(isStoryPlan), [guides]);
  if (plans.length === 0) return null;
  return (
    <section className="flex flex-col gap-1 text-sm">
      <PanelHeading>{t("next.load")}</PanelHeading>
      <div className="px-2">
        <PlansLoadLines guides={plans} chapterNumber={chapterNumber} />
      </div>
    </section>
  );
}

const isChapter = (id: string) => chapterById.has(id);

/** `path` is the page's base-less path (the server render can't see the URL otherwise). */
function TrackingInner({ path }: { path: string }) {
  const t = useTranslations();
  const { profile, checks, guides } = useActiveGuides();
  const isMobile = useIsMobile();
  const [needle, setNeedle] = useQueryText("q");
  const [searchOpen, setSearchOpen] = useState(false);
  const { activeCount } = useViewToggles("timeline");
  // The chapter is the path (`/chapters/3`; `/` follows the current one), the rest the query.
  const asked = parseChapterPath(stripBase(usePathname(withBase(path))), isChapter);
  const cat = useQueryParam("cat");
  const only = useQueryParam("guide");
  const currentId = profile.dashboard.currentChapter ?? firstIncompleteChapter(guides, checks);
  const chapterId = asked ?? currentId;
  const chapter = chapterById.get(chapterId)!;
  const at = chapters.findIndex((c) => c.id === chapterId);
  const prev = chapters[at - 1];
  const next = chapters[at + 1];
  // Another chapter keeps the search, the category and the guide shown.
  const openChapter = (id: string | null) =>
    navigate(withBase(chapterPath(id)) + window.location.search);
  // The side panel: beside the timeline when the page has room for both (48rem, as `@3xl`),
  // otherwise folded above it until opened.
  const body = useRef<HTMLDivElement>(null);
  const wide = useWide(body, 768);
  const [guidesToggled, setGuidesOpen] = useState(false);
  const guidesOpen = wide || guidesToggled;
  const category = (CATEGORY_ORDER as string[]).includes(cat) ? (cat as ChapterCategory) : null;
  const shownOnly = guides.some((g) => g.id === only) ? only : "";

  const filters: StepFilters = useMemo(
    () => ({
      hideDone: profile.view.hideDone,
      hidePostgame: false,
      hideMedalOnly: profile.view.hideMedalOnly,
      showFacts: false,
      needle: needle.trim().toLowerCase(),
      ...(category ? { category } : {}),
    }),
    [profile.view, needle, category],
  );
  const lines = useMemo(
    () => chapterTimeline(guides, chapterId, checks, filters, shownOnly || undefined),
    [guides, chapterId, checks, filters, shownOnly],
  );
  const anytime = useMemo(
    () => anytimeTimeline(guides, checks, filters, shownOnly || undefined),
    [guides, checks, filters, shownOnly],
  );
  const progress = chapterProgressOfGuides(guides, chapterId, checks);
  const colors = useMemo(() => planColors(guides), [guides]);
  const categories = chapterCategoryProgress(guides, chapterId, checks);
  // How far the chapter is as shown: one guide's part, or one category's, when only that is shown.
  const shownGuides = shownOnly ? guides.filter((g) => g.id === shownOnly) : guides;
  const endProgress = (category
    ? chapterCategoryProgress(shownGuides, chapterId, checks).find((c) => c.category === category)
    : chapterProgressOfGuides(shownGuides, chapterId, checks)) ?? { done: 0, total: 0 };
  const missable = shownOnly
    ? []
    : openMissable(guides, checks, chapter.number, {
        hideLate: profile.view.hideLateMissables,
      });
  // A chapter's page has its own title, as its static page does.
  const heading = asked
    ? t("seo.title.chapter", { n: chapter.number, name: chapter.title })
    : t("nav.tracking");
  usePageTitle(pageTitle(t, heading));
  const chip = (active: boolean) =>
    cn(
      "shrink-0 rounded-full border-2 px-3 py-1 text-xs font-semibold whitespace-nowrap tabular-nums",
      active
        ? "border-border bg-accent text-accent-foreground shadow-sticker-sm"
        : "border-border/40 text-muted-foreground hover:border-border",
    );

  return (
    <div className="flex flex-col gap-4">
      {/* The page's heading for screen readers and search engines. */}
      <h1 className="sr-only">{heading}</h1>

      <header className="flex flex-col gap-2">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("dash.prev")}
            disabled={!prev}
            onClick={() => prev && openChapter(prev.id)}
          >
            <ChevronLeftIcon />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="text-muted-foreground truncate text-[11px] font-bold tracking-wider uppercase">
              {chapter.phase === "main"
                ? t("dash.chapterNumber", { n: chapter.number })
                : t("postgame.badge")}
              {chapterId === currentId && (
                <span className="text-primary"> · {t("dash.current")}</span>
              )}
              <span className="font-normal tabular-nums">
                {" · "}
                {t("step.progress", { done: progress.done, total: progress.total })}
              </span>
            </p>
            <h2 className="font-heading line-clamp-2 text-xl leading-tight font-extrabold tracking-tight md:truncate md:text-2xl">
              {chapter.title}
            </h2>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("dash.next")}
            disabled={!next}
            onClick={() => next && openChapter(next.id)}
          >
            <ChevronRightIcon />
          </Button>
          <div className="ml-1 flex shrink-0 gap-1.5">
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
              <SheetContent
                side={isMobile ? "bottom" : "right"}
                className="gap-2 pb-[env(safe-area-inset-bottom)]"
              >
                <SheetHeader>
                  <SheetTitle>{t("dash.viewMenu")}</SheetTitle>
                </SheetHeader>
                <ViewToggles set="timeline" className="px-4 pb-4" />
                <div className="flex flex-col gap-2 px-4 pb-4">
                  {chapterId !== currentId && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentChapter(chapterId)}
                    >
                      {t("dash.setCurrent")}
                    </Button>
                  )}
                  {profile.dashboard.currentChapter !== null && (
                    <Button variant="outline" size="sm" onClick={() => setCurrentChapter(null)}>
                      {t("dash.followProgress")}
                    </Button>
                  )}
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
        <ChapterRail
          guides={guides}
          checks={checks}
          shownId={chapterId}
          currentId={currentId}
          category={category}
          onChapter={openChapter}
        />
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
      </header>

      {guides.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("dash.noActive")}</p>
      ) : (
        <div ref={body} className="@container">
          <div className="grid items-start gap-4 @3xl:grid-cols-[minmax(0,1fr)_17rem]">
            <aside className="flex flex-col gap-4 @3xl:sticky @3xl:top-4 @3xl:order-2 @3xl:border-l-2 @3xl:pl-3">
              <Collapsible
                open={guidesOpen}
                onOpenChange={setGuidesOpen}
                className="flex flex-col gap-1"
              >
                {/* On a small screen a button that opens the panel, saying which guide is shown;
                beside the timeline only its heading. */}
                <CollapsibleTrigger className="hover:bg-muted/50 flex items-center gap-2 rounded-lg border-2 px-3 py-2 text-left @3xl:pointer-events-none @3xl:border-0 @3xl:p-0">
                  <PanelHeading>
                    {t("next.guides")} · {guides.length}
                  </PanelHeading>
                  <span className="ml-auto min-w-0 truncate text-xs @3xl:hidden">
                    {guides.find((g) => g.id === shownOnly)?.title ?? t("next.everyGuide")}
                  </span>
                  <ChevronDownIcon
                    aria-hidden
                    className={cn(
                      "size-4 shrink-0 transition-transform @3xl:hidden",
                      guidesOpen && "rotate-180",
                    )}
                  />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <GuidesPanel
                    guides={guides}
                    colors={colors}
                    checks={checks}
                    only={shownOnly}
                    onOnly={(id) => setQuery({ guide: id || null }, { replace: true })}
                  />
                </CollapsibleContent>
              </Collapsible>
              {guidesOpen && <LoadPanel guides={guides} chapterNumber={chapter.number} />}
            </aside>
            <div className="flex min-w-0 flex-col gap-3 @3xl:order-1">
              <ChapterNotes chapterId={chapterId} />
              {lines.length === 0 && missable.length === 0 ? (
                <p className="text-muted-foreground text-sm">{t("dash.nothingHere")}</p>
              ) : (
                <Timeline
                  key={`${chapterId}:${shownOnly}`}
                  lines={lines}
                  anytime={anytime}
                  missable={missable}
                  filters={filters}
                  colors={colors}
                  after={
                    <ChapterEnd
                      title={
                        chapter.phase === "main"
                          ? t("next.endOf", { n: chapter.number })
                          : t("next.endOfPostgame")
                      }
                      doneTitle={
                        chapter.phase === "main"
                          ? t("next.chapterDone", { n: chapter.number })
                          : t("next.postgameDone")
                      }
                      progress={endProgress}
                      next={next && chapterLabel(next)}
                      onNext={() => {
                        if (!next) return;
                        // A chapter set as the current one moves on with the player.
                        if (profile.dashboard.currentChapter === chapterId)
                          setCurrentChapter(next.id);
                        openChapter(next.id);
                        window.scrollTo({ top: 0 });
                      }}
                    />
                  }
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The Tracking page: the chapters on a rail, the chapter shown as one timeline of the switched-on
 * guides' steps in the story's order, and the guides and the plans' cost beside it.
 */
export function Tracking({ path }: { path: string }) {
  const t = useTranslations();
  return (
    <ErrorBoundary label={t("error.tracking")}>
      {/* Hidden until saved progress and the query are applied, so the defaults never flash. */}
      <Gate on={["url", "state"]}>
        <TrackingInner path={path} />
      </Gate>
    </ErrorBoundary>
  );
}
