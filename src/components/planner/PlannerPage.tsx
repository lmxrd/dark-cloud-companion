import { useTranslations } from "@/i18n";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { clearPlannerInputs } from "@/lib/state/store";
import { GeneratorSection } from "./GeneratorSection";

/**
 * The planner: generates a weapon build, opened in the guide editor (under Guides) to be changed by
 * hand. Combining plans is a tool of its own (`/tools/collections`).
 */
export function PlannerPage() {
  const t = useTranslations();
  return (
    <ErrorBoundary
      label={t("error.planner")}
      recover={{ label: t("error.resetPlanner"), run: clearPlannerInputs }}
    >
      <GeneratorSection />
    </ErrorBoundary>
  );
}
