import { StepCard, type StepFilters } from "@/components/guide/StepCard";
import { guidePath, withBase } from "@/lib/app/base";
import type { DerivedBuild } from "@/lib/guide/derive";
import type { PlacedStep } from "@/lib/guide/view/dashboard";
import { shownSteps } from "@/lib/guide/view/shown";
import { MAIN_GUIDE_ID, type Guide } from "@/lib/guide/types";
import { useChecks } from "@/lib/state/use-app-store";

/** One guide's steps inside a view. `carried` steps come from earlier chapters. */
export function GuideBlock({
  guide,
  placed,
  derived,
  filters,
  chapterNumber,
}: {
  guide: Guide;
  placed: (PlacedStep & { from?: number })[];
  derived: DerivedBuild;
  filters: StepFilters;
  chapterNumber: number | undefined;
}) {
  const checks = useChecks();
  return (
    <section className="flex flex-col gap-2">
      {guide.id !== MAIN_GUIDE_ID && (
        <h3 className="text-sm font-medium">
          <a className="hover:underline" href={withBase(guidePath(guide.id))}>
            {guide.title}
          </a>
        </h3>
      )}
      {shownSteps(guide, placed, checks, filters).map(({ step, index, from }) => (
        <StepCard
          key={step.id}
          guide={guide}
          step={step}
          index={index}
          derived={derived.steps.get(step.id)}
          filters={filters}
          showWhere={false}
          collapseDone
          carriedFrom={
            from !== undefined && chapterNumber !== undefined && from < chapterNumber
              ? from
              : undefined
          }
        />
      ))}
    </section>
  );
}
