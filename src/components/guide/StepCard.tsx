import { stepNeedsItems } from "@/lib/guide/build-items";
import { Fragment, useEffect, useMemo, useState } from "react";
import { useChecks, useProfile, useReady } from "@/lib/state/use-app-store";
import { CheckIcon } from "lucide-react";
import { CheckRow } from "@/components/chapter/CheckRow";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useTranslations } from "@/i18n";
import { chapterById, sectionById, chapterLabel } from "@/lib/gamedata/checklist/data";
import type { DerivedStep } from "@/lib/guide/derive";
import { hasOwnTick, stepProgress, substepTickIds } from "@/lib/guide/view/progress";
import { Ref } from "@/components/db/kit";
import { ITEM_GROUP_OF, type ItemGroup } from "@/lib/gamedata/checklist/data";
import { dbHref } from "@/lib/db/routes";
import { resolveEntry } from "@/lib/guide/refs";
import type { Section } from "@/lib/gamedata/checklist/data";
import {
  cardShown,
  visibleEntries,
  visibleSubsteps,
  type StepFilters,
} from "@/lib/guide/view/shown";
import {
  stepTickId,
  substepTickId,
  textTickId,
  type Entry,
  type Guide,
  type Step,
} from "@/lib/guide/types";
import { setChecked } from "@/lib/state/store";
import { BuildStepBody, momentText } from "./BuildStepBody";
import { stepMoment } from "@/lib/guide/view/moment";
import { AddToListButton } from "@/components/shopping/AddToListButton";
import { findGuide } from "@/lib/plans/builtin";
import { ItemRow } from "./ItemRow";
import { SectionFacts } from "./SectionFacts";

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
  const profile = useProfile(); // re-render with the profile (guide edits)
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
  const headerSection =
    section ??
    entries.reduce<Section | undefined>((found, e) => {
      if (found || e.kind !== "section") return found;
      const r = resolveEntry(e);
      return r.kind === "section" ? r.section : undefined;
    }, undefined);
  // The card says what it is: the kind of work of a weapon build step, "Dungeon" or "Boss" for a
  // floor (the card with its facts), and otherwise the one kind of thing it lists (nothing when
  // it lists several).
  const hasFacts = step.entries.some((e) => e.kind === "section");
  let shownGroup: ItemGroup | undefined;
  const groups = new Set(
    step.entries.flatMap((e) => {
      if (e.kind !== "item") return [];
      const r = resolveEntry(e);
      return r.kind === "item" ? [ITEM_GROUP_OF[r.item.category]] : [];
    }),
  );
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

  const renderEntries = (list: Entry[], withGroups: boolean) =>
    list.map((e, i) => {
      if (e.kind === "text") {
        const id = textTickId(guide.id, step.id, e.id);
        return (
          <CheckRow
            key={`t${e.id}`}
            dense
            checked={!!checks[id]}
            onChange={(v) => setChecked(id, v)}
            label={e.text}
          />
        );
      }
      const r = resolveEntry(e);
      if (r.kind === "item") {
        // A card with several kinds of things names each kind where it starts.
        const group = ITEM_GROUP_OF[r.item.category];
        const heading = withGroups && groups.size > 1 && group !== shownGroup;
        shownGroup = group;
        return (
          <Fragment key={`i${e.ref}${e.kind === "item" && e.notYet ? "-not-yet" : ""}`}>
            {heading && (
              <h4 className="text-muted-foreground px-2 pt-2 text-[11px] font-bold tracking-wider uppercase first:pt-1">
                {t(`step.group.${group}` as const)}
              </h4>
            )}
            <ItemRow
              item={r.item}
              checks={checks}
              inSection={headerSection?.id}
              cardTitle={step.title}
              notYet={e.kind === "item" && e.notYet}
            />
          </Fragment>
        );
      }
      if (r.kind === "section")
        return (
          <SectionFacts
            key={`s${e.ref}-${i}`}
            section={r.section}
            medals={r.medals}
            checks={checks}
            showFacts={filters.showFacts}
            showKind={r.section.id !== headerSection?.id}
          />
        );
      return null;
    });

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
          {(step.notes || step.build || step.buildUp || step.prepare) && (
            <div className="flex flex-col gap-2 px-2 py-1">
              {step.notes && <p className="text-sm whitespace-pre-wrap">{step.notes}</p>}
              <BuildStepBody
                step={step}
                derived={derived}
                spBonus={guide.build?.spBonus ?? 1}
                guideId={ownTick ? guide.id : undefined}
              />
              {/* Only saved guides: the shopping list follows the guide by id. */}
              {!readOnly && stepNeedsItems(step) && findGuide(guide.id, profile.guides) && (
                <div>
                  <AddToListButton
                    label={t("shopping.addMaterials")}
                    goal={{ kind: "build", guideId: guide.id, stepIds: [step.id] }}
                  />
                </div>
              )}
            </div>
          )}
          {renderEntries(entries, true)}
          {substeps.map(({ sub, entries: subEntries }) => {
            const ids = substepTickIds(guide, step, sub);
            const own = sub.entries.length ? undefined : substepTickId(guide.id, step.id, sub.id);
            const done = ids.filter((id) => checks[id]).length;
            return (
              <div key={sub.id} className="mx-1 mb-1 flex flex-col gap-0.5 border-l-2 pl-2">
                <div className="flex items-center gap-2 px-1 pt-1">
                  {own && !readOnly && (
                    <Checkbox
                      checked={!!checks[own]}
                      onCheckedChange={(v) => setChecked(own, v === true)}
                      aria-label={sub.title || t("step.markDone")}
                    />
                  )}
                  <span
                    className={`text-sm font-medium ${done === ids.length ? "text-muted-foreground" : ""}`}
                  >
                    {sub.title}
                  </span>
                  {!own && (
                    <span className="text-muted-foreground ml-auto text-xs tabular-nums">
                      {t("step.progress", { done, total: ids.length })}
                    </span>
                  )}
                </div>
                {sub.notes && <p className="px-1 text-sm whitespace-pre-wrap">{sub.notes}</p>}
                {renderEntries(subEntries, false)}
              </div>
            );
          })}
        </CardContent>
      )}
    </Card>
  );
}
