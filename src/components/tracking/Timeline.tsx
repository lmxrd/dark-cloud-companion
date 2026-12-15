import { useRef, useState, type ReactNode } from "react";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  FlagIcon,
  CheckIcon,
  HistoryIcon,
  HammerIcon,
  ListChecksIcon,
  InfinityIcon,
  MapPinIcon,
  PackageIcon,
  SkullIcon,
  SwordsIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { cn } from "cn";
import { ItemRow } from "@/components/guide/ItemRow";
import { CompactSteps } from "@/components/guide/compact";
import { StepContent } from "@/components/guide/StepContent";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ProgressBar } from "@/components/ui/progress-bar";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import { useTranslations } from "@/i18n";
import { num } from "@/lib/app/format";
import { ITEM_GROUP_OF, type ChecklistItem } from "@/lib/gamedata/checklist/data";
import { resolveEntry } from "@/lib/guide/refs";
import { MAIN_GUIDE_ID, stepTickId } from "@/lib/guide/types";
import { hasOwnTick } from "@/lib/guide/view/progress";
import type { StepFilters } from "@/lib/guide/view/shown";
import type { LineKind, TimelineLine } from "@/lib/guide/view/timeline";
import { derivedFor } from "@/lib/guide/view/use-derived";
import { setChecked } from "@/lib/state/store";
import { useChecks } from "@/lib/state/use-app-store";
import { PlanDot } from "./plan-colors";

const ICONS: Record<LineKind, typeof SwordsIcon> = {
  floor: SwordsIcon,
  boss: SkullIcon,
  between: MapPinIcon,
  work: HammerIcon,
  buildUp: ArrowUpRightIcon,
  prepare: PackageIcon,
  step: ListChecksIcon,
};

const WORK: LineKind[] = ["work", "buildUp", "prepare"];

/** The round marker of a line, on the rail. */
function Marker({
  tone,
  children,
}: {
  tone: "done" | "now" | "work" | "warn" | "plain";
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "bg-card relative z-10 grid size-8 shrink-0 place-items-center rounded-full border-2 [&_svg]:size-4",
        tone === "done" && "border-border/40 text-muted-foreground",
        tone === "now" && "bg-accent text-accent-foreground shadow-sticker-sm",
        tone === "work" && "bg-secondary text-secondary-foreground",
        tone === "warn" && "border-destructive text-destructive",
        tone === "plain" && "border-border/60 text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

/**
 * One row of the rail: its marker, and a line that opens to show what it holds. `aside` sits at
 * the end of the line, outside the button that opens it (a tick, a count).
 */
function Row({
  id,
  marker,
  title,
  description,
  aside,
  open,
  onOpenChange,
  muted,
  danger,
  children,
}: {
  /** An anchor to scroll to. */
  id?: string;
  marker: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  muted?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <li id={id} className="relative flex scroll-mt-20 gap-3">
      {marker}
      <TraceCollapsible open={open} onOpenChange={onOpenChange} className="min-w-0 flex-1">
        <div className="flex min-h-8 items-center gap-2">
          <TraceCollapsibleTrigger
            className={cn(
              "min-w-0 flex-1 py-1",
              muted ? "text-muted-foreground" : "text-foreground",
              danger && "text-destructive",
            )}
          >
            {/* On a phone the description goes under the title. */}
            <TraceLine
              className={cn(
                "flex-col items-start gap-0 text-inherit sm:flex-row sm:items-center sm:gap-2",
                open && !muted && "font-semibold",
              )}
            >
              <TraceTitle
                className={cn("max-w-full shrink-0 text-sm", description && "sm:max-w-[75%]")}
              >
                {title}
              </TraceTitle>
              {description && (
                <TraceDescription className="text-muted-foreground max-w-full min-w-0 shrink truncate text-xs font-normal">
                  {description}
                </TraceDescription>
              )}
            </TraceLine>
          </TraceCollapsibleTrigger>
          {aside}
        </div>
        {/* What the line holds, under its title: no card of its own, the rail beside it. */}
        <TraceCollapsibleContent className="text-foreground mt-0.5 mb-4 ml-0 border-l-0 pr-0 pl-0 leading-normal">
          <div className="-ml-2 flex flex-col gap-0.5">{children}</div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </li>
  );
}

/**
 * What a line says after its title: what kind of moment it is, or whose step it is (the guide's
 * dot, and its name where there is room).
 */
function useDescription(colors: Map<string, string>, single: boolean) {
  const t = useTranslations();
  return (line: TimelineLine): ReactNode => {
    const { guide, step, kind } = line;
    const color = colors.get(guide.id);
    if (color)
      return (
        <span className="flex min-w-0 items-center gap-1.5">
          <PlanDot color={color} title={guide.title} />
          <span className="hidden min-w-0 truncate sm:inline" aria-hidden>
            {guide.title}
          </span>
        </span>
      );
    const parts: string[] = [];
    if (kind === "floor" || kind === "boss") {
      parts.push(t(`section.kind.${kind === "floor" ? "dungeon" : "boss"}` as const));
      // A note on a floor says which; the floor's own card names it in its title.
      if (line.section?.floor && guide.id !== MAIN_GUIDE_ID)
        parts.push(t("section.floorN", { n: line.section.floor }));
    } else if (kind === "between") {
      const groups = new Set(
        step.entries.flatMap((e) => {
          if (e.kind !== "item") return [];
          const r = resolveEntry(e);
          return r.kind === "item" ? [ITEM_GROUP_OF[r.item.category]] : [];
        }),
      );
      parts.push([...groups].map((g) => t(`step.group.${g}` as const)).join(", "));
    } else if (guide.id !== MAIN_GUIDE_ID && !single) parts.push(guide.title);
    return parts.filter(Boolean).join(" · ");
  };
}

/** A work step's cost, at the end of its line: ABS over gilda. */
function Cost({ line }: { line: TimelineLine }) {
  const t = useTranslations();
  const cost = line.kind === "work" && derivedFor(line.guide).steps.get(line.step.id)?.cost;
  if (!cost || (!cost.abs && !cost.gilda)) return null;
  return (
    <span className="text-muted-foreground flex shrink-0 flex-col items-end text-[11px] leading-tight tabular-nums">
      <span>{t("next.costAbs", { abs: num(cost.abs) })}</span>
      <span>{t("next.costGilda", { gilda: num(cost.gilda) })}</span>
    </span>
  );
}

/**
 * A chapter's lines on one rail: the missable things still open first, then every line in the
 * story's order. A line opens to show its step; the first unfinished one starts open (every
 * line does while searching or under a category chip). Finished lines next to each other fold
 * into one "N done" line.
 */
export function Timeline({
  lines: all,
  anytime = [],
  missable,
  filters,
  colors,
  after,
  single = false,
  anchor,
  openAll,
}: {
  lines: TimelineLine[];
  /** Steps without a chapter, folded into one line at the end. */
  anytime?: TimelineLine[];
  missable: ChecklistItem[];
  filters: StepFilters;
  /** The guides' colours (`planColors`), for the dot that says whose a line is. */
  colors: Map<string, string>;
  /** The last line, the chapter's end (`ChapterEnd`). */
  after?: ReactNode;
  /** One guide's lines on its own page: they don't name the guide. */
  single?: boolean;
  /** Each line's anchor, to scroll to it. */
  anchor?: (line: TimelineLine) => string | undefined;
  /** Every line open (or closed) to start with, instead of the first unfinished one. */
  openAll?: boolean;
}) {
  const t = useTranslations();
  const checks = useChecks();
  const describe = useDescription(colors, single);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  // Steps carried from earlier chapters go together in one line at the top, folded.
  const earlier = all.filter((l) => l.carriedFrom !== undefined);
  const lines = all.filter((l) => l.carriedFrom === undefined);
  const firstOpen = lines.find((l) => !l.done)?.key;
  const showAll = !!filters.needle || !!filters.category;
  const isOpen = (key: string, start: boolean) => opened[key] ?? openAll ?? start;
  const toggle = (key: string) => (v: boolean) => setOpened((o) => ({ ...o, [key]: v }));
  const [openFolds, setOpenFolds] = useState<Set<string>>(() => new Set());
  // Whether each line was done when last shown, and the lines ticked done while shown.
  const seen = useRef(new Map<string, boolean>());
  const tickedHere = useRef(new Set<string>());

  const lineRow = (line: TimelineLine) => {
    const { guide, step, kind, key } = line;
    const Icon = ICONS[kind];
    const tone = line.done
      ? "done"
      : key === firstOpen
        ? "now"
        : WORK.includes(kind)
          ? "work"
          : "plain";
    const own = hasOwnTick(step) ? stepTickId(guide, step.id) : undefined;
    const showCount = line.progress.total > 0 && !(own && line.progress.total === 1);
    return (
      <Row
        key={key}
        id={anchor?.(line)}
        marker={<Marker tone={tone}>{line.done ? <CheckIcon /> : <Icon />}</Marker>}
        title={step.title || `${line.index + 1}`}
        description={describe(line)}
        muted={line.done}
        open={isOpen(key, showAll || key === firstOpen)}
        onOpenChange={toggle(key)}
        aside={
          <>
            <Cost line={line} />
            {showCount && (
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {t("step.progress", { done: line.progress.done, total: line.progress.total })}
              </span>
            )}
            {own && (
              <Checkbox
                checked={!!checks[own]}
                onCheckedChange={(v) => setChecked(own, v === true)}
                aria-label={step.title || t("step.markDone")}
              />
            )}
          </>
        }
      >
        <StepContent
          guide={guide}
          step={step}
          derived={derivedFor(guide).steps.get(step.id)}
          filters={filters}
          headerSection={line.section}
          compact
        />
      </Row>
    );
  };

  // Runs of finished lines fold into one line; but a line ticked while it is shown stays where it
  // is, so that it does not vanish under the hand that ticked it.
  for (const line of lines) {
    if (seen.current.get(line.key) === false && line.done) tickedHere.current.add(line.key);
    seen.current.set(line.key, line.done);
  }
  const folds = (line: TimelineLine) => line.done && !tickedHere.current.has(line.key);
  const groups: (TimelineLine | TimelineLine[])[] = [];
  for (const line of lines) {
    const last = groups.at(-1);
    if (folds(line) && Array.isArray(last)) last.push(line);
    else if (folds(line) && last && !Array.isArray(last) && folds(last))
      groups[groups.length - 1] = [last, line];
    else groups.push(line);
  }
  // An opened fold stays open while any of its lines is in it (a line unticked leaves it).
  const foldOpen = (g: TimelineLine[]) => g.some((l) => openFolds.has(l.key));
  const toggleFold = (g: TimelineLine[]) => (open: boolean) =>
    setOpenFolds((o) => {
      const next = new Set(o);
      for (const l of g) {
        if (open) next.add(l.key);
        else next.delete(l.key);
      }
      return next;
    });

  return (
    <CompactSteps value>
      <Trace className="gap-0">
        <ol
          aria-label={t("next.timeline")}
          className="relative flex flex-col gap-1 before:absolute before:top-4 before:bottom-4 before:left-[15px] before:border-l-2 before:border-dashed"
        >
          {missable.length > 0 && (
            <Row
              marker={
                <Marker tone="warn">
                  <TriangleAlertIcon />
                </Marker>
              }
              title={t("dash.missableCount", { n: missable.length })}
              danger
              open={isOpen("missable", false)}
              onOpenChange={toggle("missable")}
            >
              {missable.map((i) => (
                <ItemRow key={i.id} item={i} checks={checks} />
              ))}
            </Row>
          )}
          {earlier.length > 0 && (
            <Row
              marker={
                <Marker tone="work">
                  <HistoryIcon />
                </Marker>
              }
              title={t("next.earlier")}
              description={
                <span className="flex items-center gap-1">
                  {[...new Set(earlier.map((l) => l.guide))].map((g) => (
                    <PlanDot key={g.id} color={colors.get(g.id)} title={g.title} />
                  ))}
                </span>
              }
              aside={
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  {earlier.length}
                </span>
              }
              open={isOpen("earlier", showAll)}
              onOpenChange={toggle("earlier")}
            >
              <ol className="relative flex flex-col gap-1 pl-2">{earlier.map(lineRow)}</ol>
            </Row>
          )}
          {groups.map((g) =>
            Array.isArray(g) ? (
              <Row
                key={`done-${g[0].key}`}
                marker={
                  <Marker tone="done">
                    <CheckIcon />
                  </Marker>
                }
                title={t("next.done", { n: g.length })}
                description={g.map((l) => l.step.title).join(" · ")}
                muted
                open={foldOpen(g)}
                onOpenChange={toggleFold(g)}
              >
                <ol className="relative flex flex-col gap-1 pl-2">{g.map(lineRow)}</ol>
              </Row>
            ) : (
              lineRow(g)
            ),
          )}
          {anytime.length > 0 && (
            <Row
              marker={
                <Marker tone="plain">
                  <InfinityIcon />
                </Marker>
              }
              title={t("dash.anytime")}
              description={t("next.anytimeHint")}
              aside={
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  {anytime.length}
                </span>
              }
              open={isOpen("anytime", showAll)}
              onOpenChange={toggle("anytime")}
            >
              <ol className="relative flex flex-col gap-1 pl-2">{anytime.map(lineRow)}</ol>
            </Row>
          )}
          {after}
        </ol>
      </Trace>
    </CompactSteps>
  );
}

/**
 * The chapter's finish line, at the end of its rail: how much of it is left, and the way on to the
 * next chapter, made much of once everything here is done.
 */
export function ChapterEnd({
  title,
  doneTitle,
  progress,
  next,
  onNext,
}: {
  /** "End of chapter 3", and "Chapter 3 done!" once it is. */
  title: string;
  doneTitle: string;
  progress: { done: number; total: number };
  /** The next chapter's label, if there is one. */
  next?: string;
  onNext: () => void;
}) {
  const t = useTranslations();
  const left = progress.total - progress.done;
  const done = left === 0;
  const percent = progress.total ? Math.round((progress.done / progress.total) * 100) : 100;
  return (
    // The rail ends at the flag: below it the page's background covers it.
    <li className="after:bg-background relative mt-2 flex gap-3 after:absolute after:top-8 after:bottom-0 after:left-[13px] after:w-1.5">
      <Marker tone={done ? "now" : "plain"}>
        <FlagIcon />
      </Marker>
      <section
        aria-label={title}
        className={cn(
          "flex min-w-0 flex-1 flex-col gap-2 rounded-lg border-2 p-3",
          done ? "border-border bg-accent/15" : "border-border/50 border-dashed",
        )}
      >
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-heading text-base font-extrabold tracking-tight">
            {done ? doneTitle : title}
          </h3>
          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
            {t("step.progress", { done: progress.done, total: progress.total })}
          </span>
        </div>
        <ProgressBar label={title} percent={percent} className="h-1.5" />
        <p className="text-muted-foreground text-xs">
          {done ? t("next.allHere") : t("next.leftHere", { n: num(left) })}
        </p>
        {next && (
          <Button
            variant={done ? "secondary" : "outline"}
            className="mt-1 h-auto w-fit max-w-full justify-start py-1.5 text-left whitespace-normal"
            onClick={onNext}
          >
            {t("dash.goNext", { title: next })}
            <ArrowRightIcon data-icon="inline-end" />
          </Button>
        )}
      </section>
    </li>
  );
}
