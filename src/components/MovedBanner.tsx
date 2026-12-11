import { useTranslations } from "@/i18n";
import { withRoot } from "@/lib/site/base";
import { isOldCopy } from "@/lib/site/moved";

/**
 * On the copy left at the old address: a bar on every page, which cannot be closed, saying that the
 * app has moved and leading to the page that explains how to bring saved progress along.
 */
export function MovedBanner() {
  const t = useTranslations();
  if (!isOldCopy) return null;
  return (
    <aside
      aria-label={t("moved.label")}
      className="bg-primary text-primary-foreground sticky top-0 z-30 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b-2 px-4 py-2 text-center text-sm font-semibold"
    >
      <span>{t("moved.banner")}</span>
      <a href={withRoot("/moving")} className="underline underline-offset-4">
        {t("moved.bannerLink")}
      </a>
    </aside>
  );
}
