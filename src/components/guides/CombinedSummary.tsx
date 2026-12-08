import { Fragment, type ReactNode } from "react";
import { Cells, UseBlock } from "@/components/guide/PlanSummary";
import { TYPE_ICON } from "@/components/planner/WeaponTypeTabs";
import { useTranslations } from "@/i18n";
import type { CombinedPlan } from "@/lib/guide/combined";
import { combinedUse, type Use } from "@/lib/guide/summary";
import type { Guide } from "@/lib/guide/types";
import { getWeapon } from "@/lib/planner/sources";

/** A plan by its name, led by its weapon's type icon. */
function PlanName({ guide }: { guide: Guide }) {
  const last = guide.steps.at(-1);
  const weaponId = last?.buildUp?.weaponId ?? last?.build?.weaponId;
  const Icon = weaponId ? TYPE_ICON[getWeapon(weaponId).type] : undefined;
  return (
    <>
      {Icon && <Icon className="text-muted-foreground size-3.5 shrink-0" aria-hidden />}
      <span>{guide.title}</span>
    </>
  );
}

interface Group {
  key: string;
  title: string;
  rows: { key: string; label: ReactNode; use: Use }[];
  total: { label: string; use: Use };
}

/**
 * The combined plan at a glance: each chapter plan by plan with its total, then each plan and all
 * of them over the whole story; ABS, gilda, side weapons and synth items. A table where there is
 * room for it (by the overview's own width), a block per chapter where there is not.
 */
export function CombinedSummary({ combined }: { combined: CombinedPlan }) {
  const t = useTranslations();
  const use = combinedUse(combined);
  const groups: Group[] = [
    ...use.chapters.map((c) => ({
      key: String(c.chapter),
      title: t("combined.chapter", { n: c.chapter }),
      rows: c.plans.map((p, i) => ({
        key: String(i),
        label: <PlanName guide={p.guide} />,
        use: p.use,
      })),
      total: { label: t("plan.summary.chapterTotal"), use: c.total },
    })),
    {
      key: "total",
      title: t("plan.summary.total"),
      rows: use.plans.map((p, i) => ({
        key: String(i),
        label: <PlanName guide={p.guide} />,
        use: p.use,
      })),
      total: { label: t("plan.summary.allPlans"), use: use.total },
    },
  ];

  return (
    <section
      aria-labelledby="combined-summary"
      className="bg-card @container flex flex-col gap-3 rounded-lg border-2 p-3"
    >
      <h3 id="combined-summary" className="font-heading font-extrabold">
        {t("plan.summary")}
      </h3>
      <ol className="flex flex-col gap-3 @2xl:hidden">
        {groups.map((g) => (
          <li key={g.key} className="flex flex-col gap-2 border-t-2 pt-2">
            <h4 className="font-heading font-extrabold">{g.title}</h4>
            <ul className="flex flex-col gap-2">
              {g.rows.map((r) => (
                <li key={r.key}>
                  <UseBlock as="h4" title={r.label} use={r.use} small />
                </li>
              ))}
              <li className="border-t pt-2">
                <UseBlock as="h4" title={g.total.label} use={g.total.use} strong />
              </li>
            </ul>
          </li>
        ))}
      </ol>
      <div className="hidden overflow-x-auto @2xl:block">
        <table className="w-full text-sm tabular-nums">
          <thead className="text-muted-foreground text-xs">
            <tr>
              <th className="pr-3 text-left font-medium">{t("plan.summary.plan")}</th>
              <th className="pr-3 text-right font-medium">{t("plan.summary.abs")}</th>
              <th className="pr-3 text-right font-medium">{t("plan.summary.gilda")}</th>
              <th className="pr-3 text-left font-medium">{t("plan.summary.sideWeapons")}</th>
              <th className="text-left font-medium">{t("plan.summary.items")}</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <Fragment key={g.key}>
                <tr className="border-t-2">
                  <th
                    colSpan={5}
                    scope="colgroup"
                    className="pt-2 pb-1 text-left font-heading font-extrabold"
                  >
                    {g.title}
                  </th>
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.key} className="border-t align-top">
                    <th scope="row" className="py-1 pr-3 text-left font-normal">
                      <span className="flex items-center gap-1.5 whitespace-nowrap">{r.label}</span>
                    </th>
                    <Cells use={r.use} />
                  </tr>
                ))}
                <tr className="border-t align-top font-semibold">
                  <th scope="row" className="py-1 pr-3 text-left">
                    {g.total.label}
                  </th>
                  <Cells use={g.total.use} />
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
