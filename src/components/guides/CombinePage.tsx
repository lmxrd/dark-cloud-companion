import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useTranslations } from "@/i18n";
import { CombineSection } from "./CombineSection";

/** Collections (`/tools/collections`): guides and weapon plans followed together. */
export function CombinePage() {
  const t = useTranslations();
  return (
    <ErrorBoundary label={t("error.planner")}>
      <CombineSection />
    </ErrorBoundary>
  );
}
