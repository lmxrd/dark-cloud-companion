import { useEffect, useMemo, useState } from "react";
import { useChecks, useProfile, useReady } from "@/lib/state/use-app-store";
import { CheckIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useTranslations } from "@/i18n";
import { chapterById, sectionById, chapterLabel } from "@/lib/gamedata/checklist/data";
import type { DerivedStep } from "@/lib/guide/derive";
import { hasOwnTick, stepProgress } from "@/lib/guide/view/progress";
import { Ref } from "@/components/db/kit";
import { dbHref } from "@/lib/db/routes";
import {
  cardShown,
  visibleEntries,
  visibleSubsteps,
  type StepFilters,
} from "@/lib/guide/view/shown";
import { stepTickId, type Guide, type Step } from "@/lib/guide/types";
import { setChecked } from "@/lib/state/store";
import { momentText } from "./BuildStepBody";
import { StepContent, stepHeader } from "./StepContent";
import { stepMoment } from "@/lib/guide/view/moment";

export type { StepFilters } from "@/lib/guide/view/shown";

interface Props {
  guide: Guide;
  step: Step;
  index: number;
  derived?: DerivedStep;
  filters: StepFilters;
  /** Chapter number the step was carried over from, when shown in a later chapter. */
  carriedFrom?: number;
  showWhere?: boolean;
  /** Fold finished steps to one line (tap to open). */
  collapseDone?: boolean;
  /** A built-in plan not started yet: steps can be read, not ticked or put on the shopping list. */
  readOnly?: boolean;
}

export function StepCard({
  guide,
  step,
  index,
  derived,
  filters,
  carriedFrom,
  showWhere = true,
  collapseDone = false,
  readOnly = false,
}: Props) {
  const t = useTranslations();
  const checks = useChecks();
  useProfile(); // re-render with the profile (guide edits)
  const entries = useMemo(
    () => visibleEntries(guide, step, checks, filters),
    [guide, step, checks, filters],
  );
  const substeps = useMemo(
    () => visibleSubsteps(guide, step, checks, filters),
    [guide, step, checks, filters],
  );
  const progress = stepProgress(guide, step, checks);
  const complete = progress.total > 0 && progress.done === progress.total;
  // Finished steps start folded; ticking the last item of an open step doesn't fold it under you.
  // Cards mounted after hydration fold at once; while hydrating the ticks aren't loaded yet, so fold
  // as soon as they are. Only that first state decides; later changes are the user's.
  const ready = useReady();
  const [folded, setFolded] = useState(() => ready && collapseDone && complete);
  useEffect(() => {
    if (ready && collapseDone && complete) setFolded(true);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  if (!cardShown(step, entries, filters, substeps.length)) return null;

  const ownTick = !readOnly && hasOwnTick(step) ? stepTickId(guide.id, step.id) : undefined;
  const chapter = step.chapterId ? chapterById.get(step.chapterId) : undefined;
  const section = step.sectionId ? sectionById.get(step.sectionId) : undefined;
  const showCounter = (step.entries.length > 0 || !!step.substeps?.length) && progress.total > 0;
  // A weapon build step says what kind of work it is, not the kind of the section it is first
  // possible in.
  const buildKind = step.build
    ? "synth"
    : step.buildUp
      ? "buildUp"
      : step.prepare
        ? "prepare"
        : undefined;
  // The step header carries the section kind; entries of other sections keep their own badge.
  const { headerSection, groups } = stepHeader(step, entries);
  // The card says what it is: the kind of work of a weapon build step, "Dungeon" or "Boss" for a
  // floor (the card with its facts), and otherwise the one kind of thing it lists (nothing when
  // it lists several).
  const hasFacts = step.entries.some((e) => e.kind === "section");
  const headerLabel = buildKind
    ? t(`step.kind.${buildKind}` as const)
    : headerSection && headerSection.kind !== "story" && hasFacts
      ? t(`section.kind.${headerSection.kind}` as const)
      : groups.size === 1
        ? t(`step.group.${[...groups][0]}` as const)
        : undefined;
  const isFolded = collapseDone && complete && folded;
  const title = <span>{step.title || `${index + 1}`}</span>;
  // The title as a link: a floor's own card to the floor's page, a weapon build step to the
  // weapon's. (Not where the title is the button that unfolds a finished step.)
  const weaponId = step.build?.weaponId ?? step.buildUp?.weaponId ?? step.prepare?.weaponId;
  const titleHref =
    hasFacts && headerSection && headerSection.kind !== "story"
      ? dbHref("floor", headerSection.id)
      : weaponId && step.title
        ? dbHref("weapon", weaponId)
        : undefined;
  const linkedTitle = titleHref ? <Ref href={titleHref}>{step.title}</Ref> : title;

  return (
    <Card size="sm" className="gap-0 py-0 shadow-none">
      <div
        className={`flex flex-wrap items-center gap-2 px-3 py-2 ${isFolded ? "" : "border-b"} ${complete ? "text-muted-foreground" : ""}`}
      >
        {ownTick && (
          <Checkbox
            checked={!!checks[ownTick]}
            onCheckedChange={(v) => setChecked(ownTick, v === true)}
            aria-label={step.title || t("step.markDone")}
          />
        )}
        {collapseDone && complete ? (
          <button
            type="button"
            aria-expanded={!isFolded}
            aria-label={t(isFolded ? "step.expandNamed" : "step.collapseNamed", {
              title: step.title || `${index + 1}`,
            })}
            onClick={() => setFolded(!isFolded)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium"
          >
            <CheckIcon className="size-4 shrink-0" aria-hidden />
            {title}
          </button>
        ) : (
          <span className="text-sm font-medium">{linkedTitle}</span>
        )}
        {showWhere && chapter && (
          <Badge variant="outline" title={chapterLabel(chapter)}>
            {chapter.phase === "main" ? chapter.number : chapter.title}
            {buildKind && chapter.phase === "main"
              ? ` › ${momentText(t, stepMoment(step))}`
              : section && !step.title.includes(section.title)
                ? ` › ${section.title}`
                : ""}
          </Badge>
        )}
        {carriedFrom !== undefined && (
          // A weapon build's chapter is from when the step can be done, not a deadline it missed.
          <Badge variant="secondary">
            {t(step.build || step.buildUp || step.prepare ? "step.since" : "step.carried", {
              n: carriedFrom,
            })}
          </Badge>
        )}
        {headerLabel && (
          <Badge variant="outline" className="ml-auto">
            {headerLabel}
          </Badge>
        )}
        {showCounter && (
          <span
            className={`text-muted-foreground text-xs font-normal tabular-nums ${headerLabel ? "" : "ml-auto"}`}
          >
            {t("step.progress", { done: progress.done, total: progress.total })}
          </span>
        )}
      </div>
      {!isFolded && (
        <CardContent className="flex flex-col gap-1 px-1 py-1">
          <StepContent
            guide={guide}
            step={step}
            derived={derived}
            filters={filters}
            headerSection={headerSection}
            readOnly={readOnly}
          />
        </CardContent>
      )}
    </Card>
  );
}
