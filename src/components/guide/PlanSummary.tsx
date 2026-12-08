import { Fragment, type ReactNode } from "react";
import { Ref } from "@/components/db/kit";
import { Named, itemIdByName } from "@/components/guide/BuildStepBody";
import { useTranslations } from "@/i18n";
import { chapterById } from "@/lib/data";
import { dbHref } from "@/lib/db/routes";
import { num } from "@/lib/format";
import type { DerivedBuild } from "@/lib/guide/derive";
import { planUse, type ChapterUse } from "@/lib/guide/summary";
import type { Guide } from "@/lib/guide/types";
import { getWeapon } from "@/lib/planner/sources";

/** Things as "Name ×n" links, separated by commas; "None" when there are none. */
function CountList({
  entries,
  link,
}: {
  entries: [string, number][];
  link: (key: string) => ReactNode;
}) {
  const t = useTranslations();
  if (!entries.length)
    return <span className="text-muted-foreground">{t("plan.summary.none")}</span>;
  return (
    <>
      {entries.map(([key, n], i) => (
        <Fragment key={key}>
          {i > 0 && ", "}
          <span className="whitespace-nowrap">
            {link(key)} {t("plan.summary.count", { n })}
          </span>
        </Fragment>
      ))}
    </>
  );
}

const itemLink = (name: string) => (
  <Named kind="item" id={itemIdByName.get(name)}>
    {name}
  </Named>
);
const weaponLink = (id: string) => <Ref href={dbHref("weapon", id)}>{getWeapon(id).name}</Ref>;

/** A chapter's (or the total's) row: ABS, gilda, side weapons and synth items. */
function Cells({ use }: { use: Omit<ChapterUse, "chapter"> }) {
  return (
    <>
      <td className="py-1 pr-3 text-right">{num(use.abs)}</td>
      <td className="py-1 pr-3 text-right">{num(use.gilda)}</td>
      <td className="min-w-40 py-1 pr-3 font-normal">
        <CountList entries={use.sideWeapons} link={weaponLink} />
      </td>
      <td className="min-w-48 py-1 font-normal">
        <CountList entries={use.items} link={itemLink} />
      </td>
    </>
  );
}

/**
 * A weapon plan at a glance, above its steps: the ABS, gilda, side weapons and synth items (coins
 * too) of each chapter and in all.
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

  return (
    <section
      aria-labelledby="plan-summary"
      className="bg-card flex flex-col gap-3 rounded-lg border-2 p-3"
    >
      <h2 id="plan-summary" className="font-heading font-extrabold">
        {t("plan.summary")}
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead className="text-muted-foreground text-xs">
            <tr>
              <th className="pr-3 text-left font-medium">{t("plan.summary.chapter")}</th>
              <th className="pr-3 text-right font-medium">{t("plan.summary.abs")}</th>
              <th className="pr-3 text-right font-medium">{t("plan.summary.gilda")}</th>
              <th className="pr-3 text-left font-medium">{t("plan.summary.sideWeapons")}</th>
              <th className="text-left font-medium">{t("plan.summary.items")}</th>
            </tr>
          </thead>
          <tbody>
            {use.chapters.map((c) => (
              <tr key={c.chapter ?? "anytime"} className="border-t align-top">
                <td className="py-1 pr-3 whitespace-nowrap">{chapter(c.chapter)}</td>
                <Cells use={c} />
              </tr>
            ))}
            <tr className="border-t-2 align-top font-semibold">
              <td className="py-1 pr-3">{t("plan.summary.total")}</td>
              <Cells use={use.total} />
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
