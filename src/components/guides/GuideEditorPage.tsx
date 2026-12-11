import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useTranslations } from "@/i18n";
import { EditorSection } from "./EditorSection";

/** The guide editor's page (under Guides): writes or changes a guide of the user's own. */
export function GuideEditorPage() {
  const t = useTranslations();
  return (
    <ErrorBoundary label={t("error.editor")}>
      <EditorSection />
    </ErrorBoundary>
  );
}
