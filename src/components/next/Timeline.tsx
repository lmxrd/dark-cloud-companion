import { useState, type ReactNode } from "react";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckIcon,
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
import { Checkbox } from "@/components/ui/checkbox";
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
    <li className="relative flex gap-3">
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
              <TraceTitle className="max-w-full shrink-0 text-sm sm:max-w-[75%]">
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

/** What a line says after its title: what kind of moment it is, or what a step costs. */
function useDescription() {
  const t = useTranslations();
  return (line: TimelineLine): string => {
    const { guide, step, kind } = line;
    const parts: string[] = [];
    if (line.carriedFrom !== undefined) parts.push(t("step.since", { n: line.carriedFrom }));
    if (WORK.includes(kind)) {
      parts.push(guide.title);
      const cost = derivedFor(guide).steps.get(step.id)?.cost;
      if (kind === "work" && cost)
        parts.push(t("next.cost", { abs: num(cost.abs), gilda: num(cost.gilda) }));
    } else if (kind === "floor" || kind === "boss")
      parts.push(t(`section.kind.${kind === "floor" ? "dungeon" : "boss"}` as const));
    else if (kind === "between") {
      const groups = new Set(
        step.entries.flatMap((e) => {
          if (e.kind !== "item") return [];
          const r = resolveEntry(e);
          return r.kind === "item" ? [ITEM_GROUP_OF[r.item.category]] : [];
        }),
      );
      parts.push([...groups].map((g) => t(`step.group.${g}` as const)).join(", "));
    } else if (guide.id !== MAIN_GUIDE_ID) parts.push(guide.title);
    return parts.filter(Boolean).join(" · ");
  };
}

/**
 * A chapter's lines on one rail: the missable things still open first, then every line in the
 * story's order. A line opens to show its step; the first unfinished one starts open (every
 * line does while searching or under a category chip). Finished lines next to each other fold
 * into one "N done" line.
 */
export function Timeline({
  lines,
  anytime = [],
  missable,
  filters,
  after,
}: {
  lines: TimelineLine[];
  /** Steps without a chapter, folded into one line at the end. */
  anytime?: TimelineLine[];
  missable: ChecklistItem[];
  filters: StepFilters;
  /** The last line: on to the next chapter. */
  after?: ReactNode;
}) {
  const t = useTranslations();
  const checks = useChecks();
  const describe = useDescription();
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const firstOpen = lines.find((l) => !l.done)?.key;
  const showAll = !!filters.needle || !!filters.category;
  const isOpen = (key: string, start: boolean) => opened[key] ?? start;
  const toggle = (key: string) => (v: boolean) => setOpened((o) => ({ ...o, [key]: v }));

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
    const own = hasOwnTick(step) ? stepTickId(guide.id, step.id) : undefined;
    const showCount = line.progress.total > 0 && !(own && line.progress.total === 1);
    return (
      <Row
        key={key}
        marker={<Marker tone={tone}>{line.done ? <CheckIcon /> : <Icon />}</Marker>}
        title={step.title || `${line.index + 1}`}
        description={describe(line)}
        muted={line.done}
        open={isOpen(key, showAll || key === firstOpen)}
        onOpenChange={toggle(key)}
        aside={
          <>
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

  // Runs of finished lines fold into one line.
  const groups: (TimelineLine | TimelineLine[])[] = [];
  for (const line of lines) {
    const last = groups.at(-1);
    if (line.done && Array.isArray(last)) last.push(line);
    else if (line.done && last && !Array.isArray(last) && last.done)
      groups[groups.length - 1] = [last, line];
    else groups.push(line);
  }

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
                open={isOpen(`done-${g[0].key}`, false)}
                onOpenChange={toggle(`done-${g[0].key}`)}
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
              open={isOpen("anytime", false)}
              onOpenChange={toggle("anytime")}
            >
              <ol className="relative flex flex-col gap-1 pl-2">{anytime.map(lineRow)}</ol>
            </Row>
          )}
          {after && (
            <li className="relative flex items-center gap-3">
              <Marker tone="plain">
                <ArrowRightIcon />
              </Marker>
              {after}
            </li>
          )}
        </ol>
      </Trace>
    </CompactSteps>
  );
}
