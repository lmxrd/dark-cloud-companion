import { PickaxeIcon } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/app/base";
import type { Step } from "@/lib/guide/types";
import { floorReached } from "@/lib/guide/view/moment";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { grindHref } from "@/lib/weapons/grind-link";
import type { Stats } from "@/lib/weapons/schemas";

/**
 * An icon button to Where to grind, set to a weapon as it is at a plan's step: its stats, and the
 * floor reached by the time the step is done.
 */
export function GrindLink({
  step,
  weaponId,
  stats,
  className,
}: {
  step: Pick<Step, "chapterId" | "sectionId">;
  weaponId: string;
  stats: Stats;
  className?: string;
}) {
  const t = useTranslations();
  const label = t("grind.fromStats", { weapon: getWeapon(weaponId).name });
  return (
    <a
      href={withBase(grindHref(weaponId, stats, floorReached(step)))}
      aria-label={label}
      title={label}
      className={cn(
        buttonVariants({ variant: "ghost", size: "icon-xs" }),
        "text-muted-foreground shrink-0",
        className,
      )}
    >
      <PickaxeIcon aria-hidden />
    </a>
  );
}
