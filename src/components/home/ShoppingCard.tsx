import { ChevronRightIcon, ShoppingCartIcon } from "lucide-react";
import { useShopping } from "@/components/shopping/useShopping";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/app/base";

/**
 * The shopping list at a glance: how many things are left to buy and the shops most of them are
 * at; nothing while the list has no goals.
 */
export function ShoppingCard() {
  const t = useTranslations();
  const { shopping, list } = useShopping();
  if (shopping.goals.length === 0 || list.left === 0) return null;
  const now = list.stops.flatMap((s) => s.lines).filter((l) => l.buy > 0).length;
  const stops = list.stops
    .filter((s) => s.open)
    .slice(0, 2)
    .map((s) => `${s.shop} (${s.lines.filter((l) => l.buy > 0).length})`);
  return (
    <a
      href={withBase("/tools/shopping")}
      className="bg-card hover:bg-muted/40 flex items-center gap-3 rounded-lg border-2 p-3"
    >
      <ShoppingCartIcon className="text-muted-foreground size-5 shrink-0" aria-hidden />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold">{t("home.shopping", { n: list.left })}</span>
        {(now > 0 || list.later.length > 0) && (
          <span className="text-muted-foreground truncate text-xs">
            {now > 0
              ? t("home.shopping.stops", { shops: stops.join(", ") })
              : t("home.shopping.later", { n: list.later.length })}
          </span>
        )}
      </span>
      <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
    </a>
  );
}
