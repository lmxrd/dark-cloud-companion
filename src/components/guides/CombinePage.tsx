import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useTranslations } from "@/i18n";
import { CombineSection } from "./CombineSection";

/** Combine plans (`/guides/combine`): weapon plans fitted together into one collection. */
export function CombinePage() {
  const t = useTranslations();
  return (
    <ErrorBoundary label={t("error.planner")}>
      <CombineSection />
    </ErrorBoundary>
  );
}
