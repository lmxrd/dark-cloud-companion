import { editHref } from "@/lib/guide/edit/paths";
import { useActiveIds, useOwnViews } from "@/lib/state/use-own";
import { stepNeedsItems } from "@/lib/guide/build-items";
import { PageHeader } from "@/components/PageHeader";
import { useChecks, useProfile } from "@/lib/state/use-app-store";
import { cn } from "cn";
import { guideAt, guidePath, hasGuidePage, stripBase, withBase } from "@/lib/app/base";
import { Gate } from "@/components/Gate";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { queryParam, useQueryChoice, useQueryText } from "@/lib/app/url";
import { pageTitle } from "@/lib/app/page-title";
import { $pageName } from "@/lib/app/page-name";
import { chapterPath } from "@/components/tracking/route";
import {
  PLAN_VIEWS,
  PlanDetailedMap,
  PlanStepMap,
  type PlanView,
} from "@/components/guide/PlanMaps";
import { Segments } from "@/components/db/kit";
import {
  ChevronDownIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  MoreHorizontalIcon,
  PlayIcon,
  StarIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { problems } from "@/lib/guide/derive";
import { exportGuide } from "@/components/ContentTransfer";
import { StepCard, type StepFilters } from "@/components/guide/StepCard";
import { PlanSummary } from "@/components/guide/PlanSummary";
import { Button, buttonVariants } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import { ChapterNotes } from "@/components/chapter/ChapterNotes";
import { chapterById, chapterLabel } from "@/lib/gamedata/checklist/data";
import { MAIN_GUIDE_ID } from "@/lib/guide/types";
import { findGuide, isCataloguePlan } from "@/lib/plans/builtin";
import { duplicateGuide, groupByChapter } from "@/lib/guide/edit/ops";
import { isStepDone, stepsProgress } from "@/lib/guide/view/progress";
import { anytimeTimeline, chapterTimeline } from "@/lib/guide/view/timeline";
import { Timeline } from "@/components/tracking/Timeline";
import { derivedFor } from "@/lib/guide/view/use-derived";
import { stepTickId, type Guide } from "@/lib/guide/types";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { deleteGuide, saveGuide, startPlan, toggleGuide } from "@/lib/state/store";
import { AddToListButton } from "@/components/shopping/AddToListButton";
import { num } from "@/lib/app/format";
import { ProgressBar } from "@/components/ui/progress-bar";

const noop = () => () => {};
/** False on the server and while hydrating: a server-rendered button does nothing until then. */
const useHydrated = () =>
  useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );

const pctOf = (p: { done: number; total: number }) =>
  p.total ? Math.round((p.done / p.total) * 100) : 0;
const stepAnchor = (id: string) => `step-${id}`;
const NONE: never[] = [];
const NO_COLORS = new Map<string, string>();
/** A plan started from a built-in one: a plan of the player's own. */
const viewHref = (id: string) => withBase(guidePath({ id, source: "plan" }));
const noSlash = (path: string) => path.replace(/\/+$/, "");
/** The page's query without the old `?id=`, to keep when the address changes. */
const restOfQuery = () => {
  const query = new URLSearchParams(location.search);
  query.delete("id");
  return query.size ? `?${query}` : "";
};

/**
 * The guide's actions: edit / duplicate / export / delete for own guides and plans, duplicate and
 * export for a built-in plan, duplicate for the walkthrough.
 */
function GuideMenu({ guide }: { guide: Guide }) {
  const t = useTranslations();
  const mine = guide.kind === "custom";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline" size="icon-sm" />}
        aria-label={t("dash.moreActions")}
      >
        <MoreHorizontalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {mine && (
          <DropdownMenuItem render={<a href={withBase(editHref(guide))} />}>
            {t("guides.edit")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onClick={() => {
            const copy = duplicateGuide(guide);
            saveGuide(copy);
            location.href = withBase(editHref(copy));
          }}
        >
          {t("guides.duplicate")}
        </DropdownMenuItem>
        {guide.source !== "story" && (
          <DropdownMenuItem onClick={() => void exportGuide(guide)}>
            {t("transfer.export")}
          </DropdownMenuItem>
        )}
        {mine && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                if (!confirm(t("guides.deleteConfirm"))) return;
                deleteGuide(guide.id);
                location.href = withBase("/guides");
              }}
            >
              {t("guides.delete")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * One guide, all its steps: a build-up timeline for weapon builds, chapter groups otherwise. A built-in
 * plan's own page (`/guides/p/<id>`) gives its `id` and renders on the server too. The player's own
 * are shown by the browser (`/guides/view`, served at `/guides/p/<id>` and `/guides/g/<id>`, `SHELLS`),
 * which reads the id from the address; it sends a built-in plan on to its own page while online, and
 * the old `/guides/view?id=<id>` on to the guide's address.
 */
export function GuideViewPage({
  id: pageId,
  heading,
  intro,
}: {
  id?: string;
  /** The page's heading in searched words ("Island King build guide (Balanced)"), instead of the guide's title. */
  heading?: string;
  /** A paragraph saying what the plan is, for first-time readers and search engines. */
  intro?: string;
}) {
  const t = useTranslations();
  const profile = useProfile();
  const checks = useChecks();
  const hydrated = useHydrated();
  // Client-only when shown by the browser: the URL is there from the first render.
  const [id] = useState(
    () => pageId ?? guideAt(stripBase(location.pathname))?.id ?? queryParam("id") ?? "",
  );
  // Offline, the plan's own page may not be saved: this page (always saved) shows it instead.
  const builtinPage = hasGuidePage(id) ? withBase(guidePath({ id })) : undefined;
  const moving =
    !pageId &&
    !!builtinPage &&
    navigator.onLine &&
    noSlash(location.pathname) !== noSlash(builtinPage);
  useEffect(() => {
    if (moving) location.replace(builtinPage + restOfQuery() + location.hash);
  }, [moving, builtinPage]);
  const own = useOwnViews();
  const activeIds = useActiveIds();
  const [needle, setNeedle] = useQueryText("q");
  const [view, setView] = useQueryChoice<PlanView>("view", PLAN_VIEWS, "steps");
  // Chapter groups the user opened or closed; the rest follow the default.
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  // "Expand all" / "Collapse all": every chapter and line, until the next one (a new round
  // starts the timelines afresh, so lines opened by hand follow it too).
  const [expanded, setExpanded] = useState<boolean | undefined>(undefined);
  const [expandRound, setExpandRound] = useState(0);
  const guide = id ? findGuide(id, own) : undefined;
  // Opened by an old address (`?id=`) or as the wrong kind, the address becomes the guide's own.
  const address = !pageId && !moving && guide ? withBase(guidePath(guide)) : undefined;
  useEffect(() => {
    if (!address || noSlash(location.pathname) === noSlash(address)) return;
    if (guide?.source === "story") location.replace(`${address}/`);
    else history.replaceState(history.state, "", address + restOfQuery() + location.hash);
    // Only the address matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address]);
  const groups = useMemo(() => (guide ? [...groupByChapter(guide.steps)] : []), [guide]);
  // Opened by its id the page was rendered as "Guide": the tab and the breadcrumb take its name.
  const named = !pageId && guide ? guide.title : undefined;
  useEffect(() => {
    if (!named) return;
    $pageName.set(named);
    document.title = pageTitle(t, named);
  }, [named, t]);
  if (moving) return null;
  if (!guide) return <p className="text-sm">{t("guides.notFound")}</p>;

  // A built-in plan is a catalogue entry: read here, followed and ticked in the copy Start makes.
  const catalogue = isCataloguePlan(guide);
  const derived = derivedFor(guide);
  const p = stepsProgress(guide, guide.steps, checks);
  const pct = pctOf(p);
  const active = activeIds.includes(guide.id);
  const filters: StepFilters = {
    hideDone: profile.view.hideDone,
    hidePostgame: profile.view.hidePostgame,
    hideMedalOnly: profile.view.hideMedalOnly,
    showFacts: profile.view.showFacts,
    needle: needle.trim().toLowerCase(),
  };
  // A weapon build reads as a timeline of work and build-up steps.
  const isBuild =
    guide.steps.length > 0 && guide.steps.every((s) => s.build || s.buildUp || s.prepare);
  const nextIndex = catalogue ? -1 : guide.steps.findIndex((s) => !isStepDone(guide, s, checks));
  const next = nextIndex >= 0 ? guide.steps[nextIndex] : undefined;
  const groupKey = (chapterId: string | undefined) => chapterId ?? "anytime";
  const isGroupOpen = (key: string) =>
    opened[key] ??
    expanded ??
    (groups.length <= 2 || !!needle || key === groupKey(next?.chapterId));
  const allOpen =
    groups.length > 0 &&
    groups.every(([c]) => isGroupOpen(groupKey(c))) &&
    expanded !== false &&
    expanded !== undefined;
  const expandAll = (open: boolean) => {
    setOpened({});
    setExpanded(open);
    setExpandRound((n) => n + 1);
  };

  const resume = () => {
    if (!next) return;
    setOpened((o) => ({ ...o, [groupKey(next.chapterId)]: true }));
    // Wait for the chapter group to open before scrolling.
    requestAnimationFrame(() =>
      document
        .getElementById(stepAnchor(next.id))
        ?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };
  // From a map: back to the steps, at this one.
  const openStep = (stepId: string) => {
    setView("steps");
    const step = guide.steps.find((s) => s.id === stepId);
    if (step) setOpened((o) => ({ ...o, [groupKey(step.chapterId)]: true }));
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        document
          .getElementById(stepAnchor(stepId))
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      ),
    );
  };
  const nextChapter = next?.chapterId ? chapterById.get(next.chapterId) : undefined;
  const resumeLabel = !next
    ? undefined
    : isBuild
      ? t("guides.resumeStage", { n: nextIndex + 1, title: next.title })
      : nextChapter
        ? t("guides.resumeChapter", {
            chapter:
              nextChapter.phase === "main"
                ? t("guides.chapterShort", { n: nextChapter.number })
                : nextChapter.title,
            title: next.title || nextChapter.title,
          })
        : t("guides.resumeStep", { title: next.title });
  // Build steps with items that aren't ticked yet: "add remaining steps" to the shopping list.
  const remaining = (catalogue ? [] : guide.steps)
    .filter((s) => stepNeedsItems(s))
    .filter((s) => !checks[stepTickId(guide, s.id)])
    .map((s) => s.id);
  const target = guide.steps.at(-1)?.build?.weaponId;
  const finalWeapon = isBuild
    ? (derived.steps.get(guide.steps.at(-1)!.id)?.nextWeaponId ?? target)
    : undefined;

  return (
    <Gate on={["url"]} className="flex flex-col gap-4">
      <PageHeader
        className="mb-0"
        title={heading ?? guide.title}
        description={guide.description}
        actions={<GuideMenu guide={guide} />}
      />
      {intro && <p className="max-w-prose">{intro}</p>}

      {catalogue && (
        <div className="bg-card flex flex-wrap items-center gap-3 rounded-lg border-2 p-3">
          <Button
            disabled={!hydrated}
            onClick={async () => {
              const copy = await startPlan(guide.id);
              if (copy) location.href = viewHref(copy);
            }}
          >
            <PlayIcon />
            {t("guides.start")}
          </Button>
          <p className="text-muted-foreground min-w-0 flex-1 basis-64 text-sm">
            {t("guides.startHint")}{" "}
            <a href={withBase("/help#plans")} className="underline">
              {t("guides.startHelp")}
            </a>
          </p>
        </div>
      )}

      {/* Stays in view while scrolling through long guides. */}
      {!catalogue && (
        <div className="bg-background/95 sticky top-0 z-20 -mx-4 border-b-2 px-4 py-2 backdrop-blur">
          <div className="flex items-center gap-3">
            <ProgressBar
              label={guide.title}
              percent={pct}
              className="h-2.5 min-w-0 flex-1 border-2"
            />
            <span className="text-sm font-semibold tabular-nums">
              {isBuild
                ? t("guides.stages", { done: p.done, total: p.total })
                : t("step.progress", { done: p.done, total: p.total })}
            </span>
            <label className="flex items-center gap-2 text-xs font-medium">
              <span className="hidden sm:inline">{t("guides.active")}</span>
              <Switch
                checked={active}
                onCheckedChange={(v) => toggleGuide(guide.id, v)}
                aria-label={t("guides.active")}
              />
            </label>
          </div>
        </div>
      )}

      {isBuild && guide.build && problems(derived) > 0 && (
        // A plan written by hand (or an older one) the simulator disagrees with is still shown as
        // it is written; the steps say where.
        <p
          role="note"
          className="flex items-start gap-2 rounded-lg border-2 border-amber-500/60 bg-amber-500/10 p-3 text-sm"
        >
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
          <span>{t("plan.disagrees", { n: problems(derived) })}</span>
        </p>
      )}

      {isBuild && guide.build ? (
        <PlanSummary guide={guide} derived={derived} />
      ) : (
        guide.build && (
          <p className="text-muted-foreground text-sm">
            {t("planner.totalAbs", { n: num(derived.total.abs) })} ·{" "}
            {t("planner.totalGilda", { n: num(derived.total.gilda) })}
          </p>
        )
      )}

      {remaining.length > 0 && (
        <div>
          <AddToListButton
            size="sm"
            label={t("shopping.addRemaining")}
            goal={{ kind: "build", planId: guide.id, stepIds: remaining }}
          />
        </div>
      )}

      {/* A guide that is followed continues on the Tracking page, at its next step's chapter with
          only it shown, as from the home page; one that is not, or a step with no chapter, here. */}
      {resumeLabel &&
        (active && next?.chapterId && chapterById.has(next.chapterId) ? (
          <a
            className={cn(buttonVariants(), "w-fit max-w-full")}
            href={withBase(`${chapterPath(next.chapterId)}?guide=${encodeURIComponent(guide.id)}`)}
          >
            <PlayIcon />
            <span className="truncate">{resumeLabel}</span>
          </a>
        ) : (
          <Button className="w-fit max-w-full" onClick={resume}>
            <PlayIcon />
            <span className="truncate">{resumeLabel}</span>
          </Button>
        ))}

      {derived.errors.length > 0 && (
        <ul className="text-destructive list-disc pl-5 text-sm">
          {derived.errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}

      {isBuild && guide.build && (
        <div className="flex flex-col gap-2">
          <Segments
            label={t("plan.view")}
            value={view}
            onChange={setView}
            options={PLAN_VIEWS.map((v) => ({ value: v, label: t(`plan.view.${v}` as const) }))}
          />
          {view !== "steps" && (
            <p className="text-muted-foreground text-xs">
              {view === "map" ? t("plan.mapHint") : t("plan.detailedHint")}
            </p>
          )}
        </div>
      )}

      {isBuild && guide.build && view === "map" ? (
        <PlanStepMap guide={guide} derived={derived} onOpenStep={openStep} />
      ) : isBuild && guide.build && view === "detailed" ? (
        <PlanDetailedMap guide={guide} derived={derived} onOpenStep={openStep} />
      ) : isBuild ? (
        <ol className="relative flex flex-col gap-3 pl-7">
          {/* The timeline's spine. */}
          <span aria-hidden className="bg-border absolute top-2 bottom-2 left-[9px] w-0.5" />
          {guide.steps.map((step, index) => {
            const done = isStepDone(guide, step, checks);
            return (
              <li key={step.id} id={stepAnchor(step.id)} className="relative scroll-mt-20">
                <span
                  aria-hidden
                  className={cn(
                    "absolute top-3 -left-7 size-5 rounded-full border-2",
                    done && !catalogue ? "bg-primary border-border" : "bg-background border-border",
                    index === nextIndex && "ring-secondary ring-3",
                  )}
                />
                <StepCard
                  guide={guide}
                  step={step}
                  index={index}
                  derived={derived.steps.get(step.id)}
                  filters={filters}
                  showWhere={false}
                  collapseDone={!catalogue}
                  readOnly={catalogue}
                />
              </li>
            );
          })}
          {finalWeapon && (
            <li className="relative">
              <span
                aria-hidden
                className="bg-accent absolute top-0.5 -left-7 grid size-5 place-items-center rounded-full border-2"
              >
                <StarIcon className="size-3" />
              </span>
              <span className="font-heading font-extrabold">{getWeapon(finalWeapon).name}</span>
            </li>
          )}
        </ol>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="search"
              className="max-w-xs"
              placeholder={t("guides.searchGuide")}
              aria-label={t("guides.searchGuide")}
              value={needle}
              onChange={(e) => setNeedle(e.target.value)}
            />
            <Button variant="outline" size="sm" onClick={() => expandAll(!allOpen)}>
              {allOpen ? <ChevronsDownUpIcon /> : <ChevronsUpDownIcon />}
              {allOpen ? t("guides.collapseAll") : t("guides.expandAll")}
            </Button>
          </div>
          {/* One rail through the whole guide: each chapter a heading on it, its lines under it. */}
          <div className="relative flex flex-col gap-1 before:absolute before:top-4 before:bottom-4 before:left-[15px] before:border-l-2 before:border-dashed">
            {groups.map(([chapterId, placed]) => {
              const chapter = chapterId ? chapterById.get(chapterId) : undefined;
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
              const key = groupKey(chapterId);
              const lines = chapterId
                ? // Its steps of earlier chapters are under those chapters here.
                  chapterTimeline([guide], chapterId, checks, filters).filter(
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
                        finished
                          ? "bg-primary text-primary-foreground"
                          : "bg-card shadow-sticker-sm",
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
                            : lines.length}
                          <ChevronDownIcon className="size-4 transition-transform group-data-[panel-open]/chapter:rotate-180" />
                        </span>
                      </span>
                      {gp.total > 0 && (
                        <span
                          aria-hidden
                          className="bg-muted h-1 w-full overflow-hidden rounded-full"
                        >
                          <span
                            className="bg-primary block h-full"
                            style={{ width: `${pctOf(gp)}%` }}
                          />
                        </span>
                      )}
                    </span>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="flex flex-col gap-2 pb-3">
                    {guide.id === MAIN_GUIDE_ID && chapterId && !needle && (
                      <div className="pl-11">
                        <ChapterNotes chapterId={chapterId} />
                      </div>
                    )}
                    <Timeline
                      key={`${key}-${expandRound}`}
                      lines={lines}
                      missable={NONE}
                      filters={filters}
                      colors={NO_COLORS}
                      single
                      openAll={expanded}
                      anchor={(line) => stepAnchor(line.step.id)}
                    />
                  </CollapsibleContent>
                </Collapsible>
              );
            })}
          </div>
        </>
      )}
    </Gate>
  );
}
