import { ChevronRightIcon } from "lucide-react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/app/base";
import { COLLECTIONS_PATH, COMPARE_PATH } from "@/lib/guide/edit/paths";

/** The tools as tiles: large on the Tools page, smaller (`compact`) on the home page. */
export function ToolsHub({ compact = false }: { compact?: boolean }) {
  const t = useTranslations();
  const tiles = [
    { href: COMPARE_PATH, title: t("nav.compare"), meta: t("tools.compare") },
    { href: COLLECTIONS_PATH, title: t("nav.collections"), meta: t("tools.combine") },
    { href: "/tools/shopping", title: t("nav.shopping"), meta: t("tools.shopping") },
    { href: "/tools/spheres", title: t("nav.spheres"), meta: t("tools.spheres") },
    // Served by the dev server only, so listed only there (and not on the home page).
    ...(import.meta.env.DEV && !compact
      ? [{ href: "/tools/map-editor", title: t("nav.map-editor"), meta: t("tools.mapEditor") }]
      : []),
  ];
  return (
    <ul className={cn("grid gap-3 sm:grid-cols-2", compact && "lg:grid-cols-3")}>
      {tiles.map((tile) => (
        <li key={tile.href}>
          <a
            href={withBase(tile.href)}
            className={cn(
              "bg-card shadow-sticker flex h-full items-center gap-3 rounded-lg border-2 transition-[translate,box-shadow] active:translate-x-(--shadow-offset) active:translate-y-(--shadow-offset) active:shadow-none",
              compact ? "p-3" : "p-4",
            )}
          >
            <span className={cn("flex min-w-0 flex-1 flex-col", compact ? "gap-0.5" : "gap-2")}>
              <span
                className={cn(
                  "font-heading font-extrabold tracking-tight",
                  compact ? "text-sm" : "text-lg",
                )}
              >
                {tile.title}
              </span>
              <span className={cn("text-muted-foreground", compact ? "text-xs" : "text-sm")}>
                {tile.meta}
              </span>
            </span>
            <ChevronRightIcon className="text-muted-foreground size-5 shrink-0" aria-hidden />
          </a>
        </li>
      ))}
    </ul>
  );
}
