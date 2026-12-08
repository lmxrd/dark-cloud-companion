import { Fragment, type ReactNode } from "react";
import { Ref } from "@/components/db/kit";
import { Named, itemIdByName } from "@/components/guide/BuildStepBody";
import { useTranslations } from "@/i18n";
import { chapterById } from "@/lib/data";
import { dbHref } from "@/lib/db/routes";
import { num } from "@/lib/format";
import type { DerivedBuild } from "@/lib/guide/derive";
import { planUse } from "@/lib/guide/summary";
import type { Guide } from "@/lib/guide/types";
import { getWeapon } from "@/lib/planner/sources";

/** Items as "Name ×n" links, separated by commas. */
function ItemList({ items }: { items: [string, number][] }) {
  const t = useTranslations();
  return (
    <>
      {items.map(([name, n], i) => (
        <Fragment key={name}>
          {i > 0 && ", "}
          <span className="whitespace-nowrap">
            <Named kind="item" id={itemIdByName.get(name)}>
              {name}
            </Named>{" "}
            {t("plan.summary.count", { n })}
          </span>
        </Fragment>
      ))}
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground text-xs font-medium">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

/**
 * A weapon plan at a glance, above its steps: the coins and side weapons it uses, and the ABS,
 * gilda and synth items of each chapter and in all.
 */
export function PlanSummary({ guide, derived }: { guide: Guide; derived: DerivedBuild }) {
  const t = useTranslations();
  const use = planUse(guide, derived);
  const chapter = (id: string | undefined) => {
    const c = id ? chapterById.get(id) : undefined;
    return !c
      ? t("dash.anytime")
      : c.phase === "main"
        ? t("guides.chapterShort", { n: c.number })
        : c.title;
  };
  const none = <span className="text-muted-foreground">{t("plan.summary.none")}</span>;

  return (
    <section
      aria-labelledby="plan-summary"
      className="bg-card flex flex-col gap-3 rounded-lg border-2 p-3"
    >
      <h2 id="plan-summary" className="font-heading font-extrabold">
        {t("plan.summary")}
      </h2>
      <dl className="grid gap-3 sm:grid-cols-2">
        <Fact label={t("plan.summary.coins")}>
          {use.coins.length
            ? use.coins.map((c, i) => (
                <Fragment key={i}>
                  {i > 0 && ", "}
                  <span className="whitespace-nowrap">
                    <Named kind="item" id={itemIdByName.get(c.name)}>
                      {c.name}
                    </Named>
                    {c.count > 1 && ` ${t("plan.summary.count", { n: c.count })}`}{" "}
                    {t("plan.summary.in", { chapters: chapter(c.chapter) })}
                  </span>
                </Fragment>
              ))
            : none}
        </Fact>
        <Fact label={t("plan.summary.sideWeapons")}>
          {use.sideWeapons.length
            ? use.sideWeapons.map((s, i) => (
                <Fragment key={s.weaponId}>
                  {i > 0 && ", "}
                  <span className="whitespace-nowrap">
                    <Ref href={dbHref("weapon", s.weaponId)}>{getWeapon(s.weaponId).name}</Ref>{" "}
                    {t("plan.summary.count", { n: s.count })}{" "}
                    {t("plan.summary.in", { chapters: s.chapters.map(chapter).join(", ") })}
                  </span>
                </Fragment>
              ))
            : none}
        </Fact>
      </dl>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead className="text-muted-foreground text-xs">
            <tr>
              <th className="pr-3 text-left font-medium">{t("plan.summary.chapter")}</th>
              <th className="pr-3 text-right font-medium">{t("plan.summary.abs")}</th>
              <th className="pr-3 text-right font-medium">{t("plan.summary.gilda")}</th>
              <th className="text-left font-medium">{t("plan.summary.items")}</th>
            </tr>
          </thead>
          <tbody>
            {use.chapters.map((c) => (
              <tr key={c.chapter ?? "anytime"} className="border-t align-top">
                <td className="py-1 pr-3 whitespace-nowrap">{chapter(c.chapter)}</td>
                <td className="py-1 pr-3 text-right">{num(c.abs)}</td>
                <td className="py-1 pr-3 text-right">{num(c.gilda)}</td>
                <td className="min-w-48 py-1">
                  {c.items.length ? <ItemList items={c.items} /> : none}
                </td>
              </tr>
            ))}
            <tr className="border-t-2 align-top font-semibold">
              <td className="py-1 pr-3">{t("plan.summary.total")}</td>
              <td className="py-1 pr-3 text-right">{num(use.total.abs)}</td>
              <td className="py-1 pr-3 text-right">{num(use.total.gilda)}</td>
              <td className="min-w-48 py-1 font-normal">
                {use.total.items.length ? <ItemList items={use.total.items} /> : none}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
