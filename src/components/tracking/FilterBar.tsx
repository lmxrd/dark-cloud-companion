import { Input } from "@/components/ui/input";
import { useTranslations } from "@/i18n";

/** The dashboard's search: what is typed narrows the chapter's lines to what matches. */
export function FilterBar({ onNeedle, needle }: { needle: string; onNeedle: (s: string) => void }) {
  const t = useTranslations();
  return (
    <Input
      type="search"
      placeholder={t("chapter.search")}
      aria-label={t("chapter.search")}
      value={needle}
      onChange={(e) => onNeedle(e.target.value)}
    />
  );
}
