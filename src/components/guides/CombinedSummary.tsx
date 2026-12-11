import { Fragment, type ReactNode } from "react";
import { Cells, UseBlock } from "@/components/guide/PlanSummary";
import { TYPE_ICON } from "@/components/planner/WeaponTypeTabs";
import { useTranslations } from "@/i18n";
import type { CombinedPlan } from "@/lib/plans/combine/combined";
import { combinedUse, type Use } from "@/lib/plans/summary";
import type { Guide } from "@/lib/guide/types";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { storyTotals } from "@/lib/planner/story/story";
import { num } from "@/lib/app/format";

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
  /** What the story pays in the chapter (in all, for the whole story). */
  pays: { label: string; abs: number; gilda: number };
}

/** ABS and gilda the story pays in chapter `c` (chapter 2 with chapter 1's, when nothing is done). */
const chapterPay = (c: number) => ({
  abs: c <= 2 ? storyTotals.abs[c] : storyTotals.abs[c] - storyTotals.abs[c - 1],
  gilda: c <= 2 ? storyTotals.gilda[c] : storyTotals.gilda[c] - storyTotals.gilda[c - 1],
});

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
      total: { label: t("combined.takes"), use: c.total },
      pays: { label: t("combined.pays"), ...chapterPay(c.chapter) },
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
      pays: {
        label: t("combined.storyPays"),
        ...use.chapters
          .map((c) => chapterPay(c.chapter))
          .reduce((a, b) => ({ abs: a.abs + b.abs, gilda: a.gilda + b.gilda }), {
            abs: 0,
            gilda: 0,
          }),
      },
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
              <li className="flex flex-wrap items-baseline justify-between gap-x-3 border-t pt-2 text-sm font-semibold">
                <h4>{g.total.label}</h4>
                <span className="tabular-nums">
                  {t("planner.totalAbs", { n: num(g.total.use.abs) })} ·{" "}
                  {t("planner.totalGilda", { n: num(g.total.use.gilda) })}
                </span>
              </li>
              <li className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <h4 className="text-muted-foreground">{g.pays.label}</h4>
                <span className="text-muted-foreground tabular-nums">
                  {t("planner.totalAbs", { n: num(g.pays.abs) })} ·{" "}
                  {t("planner.totalGilda", { n: num(g.pays.gilda) })}
                </span>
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
                  <td className="py-1 pr-3 text-right">{num(g.total.use.abs)}</td>
                  <td className="py-1 pr-3 text-right">{num(g.total.use.gilda)}</td>
                  <td colSpan={2} />
                </tr>
                <tr className="text-muted-foreground border-t align-top">
                  <th scope="row" className="py-1 pr-3 text-left font-normal">
                    {g.pays.label}
                  </th>
                  <td className="py-1 pr-3 text-right">{num(g.pays.abs)}</td>
                  <td className="py-1 pr-3 text-right">{num(g.pays.gilda)}</td>
                  <td colSpan={2} />
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
