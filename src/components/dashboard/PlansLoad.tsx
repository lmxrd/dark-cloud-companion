import { COMBINE_PATH } from "@/lib/guide/edit/paths";
import { useMemo } from "react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/app/base";
import { isStoryPlan, plansLoad } from "@/lib/plans/combine/load";
import type { Guide } from "@/lib/guide/types";
import { derivedFor } from "@/lib/guide/view/use-derived";
import { num } from "@/lib/app/format";

/** A cost next to what the story pays, and its share of it (marked when it is more). */
function Share({ need, story }: { need: number; story: number }) {
  const t = useTranslations();
  const pct = story ? Math.round((need / story) * 100) : 0;
  return (
    <span className="flex flex-wrap items-baseline justify-end gap-x-2">
      <span className="text-muted-foreground text-xs tabular-nums">
        {t("load.of", { need: num(need), story: num(story) })}
      </span>
      <span
        className={cn(
          "w-12 text-right font-semibold tabular-nums",
          pct > 100 ? "text-destructive" : "",
        )}
      >
        {pct}%
      </span>
    </span>
  );
}

/**
 * The weapon plans on the dashboard against the story: what they cost together by the end of each
 * chapter, next to what the story has paid by then. Nothing when no weapon plan is on.
 */
export function PlansLoad({ guides }: { guides: Guide[] }) {
  const t = useTranslations();
  const plans = useMemo(() => guides.filter(isStoryPlan), [guides]);
  const load = useMemo(() => plansLoad(plans, derivedFor), [plans]);
  if (!load.length) return null;
  return (
    <section aria-labelledby="overview-load" className="flex flex-col gap-2">
      <h2 id="overview-load" className="font-heading text-base font-extrabold tracking-tight">
        {t("load.title")}
      </h2>
      <p className="text-muted-foreground text-sm">
        {t(plans.length === 1 ? "load.introOne" : "load.intro", { n: plans.length })}
      </p>
      {plans.length > 1 && (
        <p className="text-sm">
          <a
            href={withBase(`${COMBINE_PATH}?plans=${plans.map((g) => g.id).join(",")}`)}
            className="font-semibold underline"
          >
            {t("combined.open")} →
          </a>
        </p>
      )}
      <div className="bg-card overflow-x-auto rounded-lg border-2">
        <table className="w-full min-w-[26rem] text-sm">
          <thead className="bg-muted/60 text-muted-foreground text-xs">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-semibold">
                {t("load.chapter")}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">
                {t("load.abs")}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">
                {t("load.gilda")}
              </th>
            </tr>
          </thead>
          <tbody>
            {load.map((row) => (
              <tr key={row.chapter} className="border-t">
                <th scope="row" className="px-3 py-1.5 text-left font-semibold tabular-nums">
                  {row.chapter}
                </th>
                <td className="px-3 py-1.5">
                  <Share need={row.abs} story={row.storyAbs} />
                </td>
                <td className="px-3 py-1.5">
                  <Share need={row.gilda} story={row.storyGilda} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
