import { Fragment, useMemo } from "react";
import { useOwnViews } from "@/lib/state/use-own";
import { CheckRow } from "@/components/chapter/CheckRow";
import { AddToListButton } from "@/components/shopping/AddToListButton";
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
import {
  ITEM_GROUP_OF,
  sectionById,
  type ItemGroup,
  type Section,
} from "@/lib/gamedata/checklist/data";
import { stepNeedsItems } from "@/lib/guide/build-items";
import type { DerivedStep } from "@/lib/guide/derive";
import { resolveEntry } from "@/lib/guide/refs";
import { substepTickId, textTickId, type Entry, type Guide, type Step } from "@/lib/guide/types";
import { hasOwnTick, substepTickIds } from "@/lib/guide/view/progress";
import { visibleEntries, visibleSubsteps, type StepFilters } from "@/lib/guide/view/shown";
import { findGuide } from "@/lib/plans/builtin";
import { setChecked } from "@/lib/state/store";
import { useChecks } from "@/lib/state/use-app-store";
import { BuildStepBody } from "./BuildStepBody";
import { ItemRow } from "./ItemRow";
import { SectionFacts } from "./SectionFacts";

/**
 * What a step's header says about it: the section it is about (its own, or the first its entries
 * name) and the kinds of things it lists.
 */
export function stepHeader(step: Step, entries: Entry[]) {
  const section =
    (step.sectionId ? sectionById.get(step.sectionId) : undefined) ??
    entries.reduce<Section | undefined>((found, e) => {
      if (found || e.kind !== "section") return found;
      const r = resolveEntry(e);
      return r.kind === "section" ? r.section : undefined;
    }, undefined);
  const groups = new Set(
    step.entries.flatMap((e) => {
      if (e.kind !== "item") return [];
      const r = resolveEntry(e);
      return r.kind === "item" ? [ITEM_GROUP_OF[r.item.category]] : [];
    }),
  );
  return { headerSection: section, groups };
}

/**
 * A step's content, without its header: its notes and weapon work, its checklist (by kind, with a
 * heading where a kind starts when it lists several), and its sub-steps. `headerSection` is the
 * section the header is about (not named again on its rows). `compact` leaves out a row's
 * category badge where its kind says it (not for photos, which are scoops or ideas), and folds a
 * checklist of more than `FOLD_OVER` things into a line per kind, each opened on its own.
 */
const FOLD_OVER = 8;

export function StepContent({
  guide,
  step,
  derived,
  filters,
  headerSection,
  readOnly = false,
  compact = false,
}: {
  guide: Guide;
  step: Step;
  derived?: DerivedStep;
  filters: StepFilters;
  headerSection?: Section;
  readOnly?: boolean;
  compact?: boolean;
}) {
  const t = useTranslations();
  const own = useOwnViews();
  const checks = useChecks();
  const entries = useMemo(
    () => visibleEntries(guide, step, checks, filters),
    [guide, step, checks, filters],
  );
  const substeps = useMemo(
    () => visibleSubsteps(guide, step, checks, filters),
    [guide, step, checks, filters],
  );
  const { groups } = stepHeader(step, entries);
  const ownTick = !readOnly && hasOwnTick(step);
  let shownGroup: ItemGroup | undefined;
  // A long checklist, folded into a line per kind of thing.
  const items = entries.filter((e): e is Extract<Entry, { kind: "item" }> => e.kind === "item");
  const folded = compact && items.length > FOLD_OVER;
  const byGroup = Map.groupBy(
    items.filter((e) => !e.notYet),
    (e) => {
      const r = resolveEntry(e);
      return r.kind === "item" ? ITEM_GROUP_OF[r.item.category] : "photos";
    },
  );
  // (Those to be left for now go with their kind, after the others.)
  for (const e of items.filter((e) => e.notYet)) {
    const r = resolveEntry(e);
    const g = r.kind === "item" ? ITEM_GROUP_OF[r.item.category] : "photos";
    byGroup.set(g, [...(byGroup.get(g) ?? []), e]);
  }

  const renderEntries = (list: Entry[], withGroups: boolean) =>
    list.map((e, i) => {
      if (e.kind === "text") {
        const id = textTickId(guide, step.id, e.id);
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
        // A step with several kinds of things names each kind where it starts.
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
              hideCategory={compact && group !== "photos"}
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
    <>
      {(step.notes || step.blocks?.length || step.build || step.buildUp || step.prepare) && (
        <div className="flex flex-col gap-2 px-2 py-1">
          {step.notes && <p className="text-sm whitespace-pre-wrap">{step.notes}</p>}
          {step.blocks?.map((b, i) =>
            b.kind === "code" ? (
              <pre
                key={i}
                className="bg-muted max-w-full overflow-x-auto rounded-md border px-3 py-2 font-mono text-xs leading-snug [tab-size:8]"
              >
                <code>{b.text}</code>
              </pre>
            ) : (
              <p key={i} className="text-sm whitespace-pre-wrap">
                {b.text}
              </p>
            ),
          )}
          <BuildStepBody
            step={step}
            derived={derived}
            spBonus={guide.build?.spBonus ?? 1}
            tickOwner={ownTick ? guide : undefined}
          />
          {/* Only saved guides: the shopping list follows the guide by id. */}
          {!readOnly && stepNeedsItems(step) && findGuide(guide.id, own) && (
            <div>
              <AddToListButton
                label={t("shopping.addMaterials")}
                goal={{ kind: "build", planId: guide.id, stepIds: [step.id] }}
              />
            </div>
          )}
        </div>
      )}
      {folded ? (
        <>
          {renderEntries(
            entries.filter((e) => e.kind !== "item"),
            false,
          )}
          <Trace className="gap-0 px-2">
            {[...byGroup].map(([group, list]) => {
              const ids = list.filter((e) => !e.notYet).map((e) => e.ref);
              const done = ids.filter((id) => checks[id]).length;
              return (
                <TraceCollapsible key={group}>
                  <TraceCollapsibleTrigger className="text-foreground w-full py-1.5">
                    <TraceLine className="text-inherit">
                      <TraceTitle className="text-sm font-medium">
                        {t(`step.group.${group}` as const)}
                      </TraceTitle>
                      <TraceDescription className="text-muted-foreground text-xs">
                        {t("step.progress", { done, total: ids.length })}
                      </TraceDescription>
                    </TraceLine>
                  </TraceCollapsibleTrigger>
                  <TraceCollapsibleContent className="text-foreground mt-0 mb-1 pl-2 leading-normal">
                    {renderEntries(list, false)}
                  </TraceCollapsibleContent>
                </TraceCollapsible>
              );
            })}
          </Trace>
        </>
      ) : (
        renderEntries(entries, true)
      )}
      {substeps.map(({ sub, entries: subEntries }) => {
        const ids = substepTickIds(guide, step, sub);
        const own = sub.entries.length ? undefined : substepTickId(guide, step.id, sub.id);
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
    </>
  );
}
