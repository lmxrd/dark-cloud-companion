import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useTranslations } from "@/i18n";
import { EditorSection } from "./EditorSection";

/**
 * The editor's pages (under Tools): Create guide and Create plan (`kind`), and the editor for a
 * guide or plan of the user's own.
 */
export function GuideEditorPage({ kind }: { kind?: "guide" | "plan" }) {
  const t = useTranslations();
  return (
    <ErrorBoundary label={t("error.editor")}>
      <EditorSection kind={kind} />
    </ErrorBoundary>
  );
}
