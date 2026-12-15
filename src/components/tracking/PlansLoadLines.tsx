import { useMemo } from "react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/app/base";
import { num } from "@/lib/app/format";
import type { Guide } from "@/lib/guide/types";
import { derivedFor } from "@/lib/guide/view/use-derived";
import { COLLECTIONS_PATH } from "@/lib/guide/edit/paths";
import { isStoryPlan, plansLoad } from "@/lib/plans/combine/load";

/**
 * What the weapon plans that are on cost by the end of a chapter, against what the story has paid
 * by then, with a way to fit them in Collections; nothing when no plan has a step by then.
 */
export function PlansLoadLines({
  guides,
  chapterNumber,
}: {
  guides: Guide[];
  chapterNumber: number;
}) {
  const t = useTranslations();
  const plans = useMemo(() => guides.filter(isStoryPlan), [guides]);
  const row = useMemo(
    () => plansLoad(plans, derivedFor).find((r) => r.chapter === chapterNumber),
    [plans, chapterNumber],
  );
  if (!row) return null;
  const share = (label: string, need: number, story: number) => {
    const p = story ? Math.round((need / story) * 100) : 0;
    return (
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="flex items-baseline gap-2">
          <span className="text-muted-foreground text-xs tabular-nums">
            {t("next.loadShare", { need: num(need), story: num(story) })}
          </span>
          <span className={cn("font-semibold tabular-nums", p > 100 && "text-destructive")}>
            {p}%
          </span>
        </span>
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-1">
      <p className="text-muted-foreground text-xs">{t("next.loadBy", { n: chapterNumber })}</p>
      {share(t("load.abs"), row.abs, row.storyAbs)}
      {share(t("load.gilda"), row.gilda, row.storyGilda)}
      <a
        className="w-fit text-xs font-semibold underline"
        href={withBase(`${COLLECTIONS_PATH}?plans=${plans.map((g) => g.id).join(",")}`)}
      >
        {t("combined.open")} →
      </a>
    </div>
  );
}
