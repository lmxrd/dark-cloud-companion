import { useTranslations } from "@/i18n";
import { names } from "@/lib/db/data";
import { misc } from "@/lib/gamedata/misc";
import { dbHref } from "@/lib/db/routes";
import { Ref } from "../kit";
import { SectionRef } from "../sources";

const pct = (n: number) => `${Math.round(n * 10) / 10}%`;

/**
 * What breaking boxes, pots and rocks in dungeons gives: the game's three tables, from the start,
 * from Steve's Battle and from Monica's joining in Sindain, an item a row and a column per table.
 */
export function BreakablesPage() {
  const t = useTranslations();
  const drops = misc.throwableDrops;
  const stages = [...new Set(drops.map((d) => d.fromSectionId ?? null))];
  const items = [...new Set(drops.map((d) => d.itemId))];
  const chance = (item: string, stage: string | null) =>
    drops.find((d) => d.itemId === item && (d.fromSectionId ?? null) === stage)?.chancePercent;
  // Best chance in any table first: the list reads as what is most worth breaking for.
  const best = (item: string) => Math.max(...stages.map((s) => chance(item, s) ?? 0));
  items.sort((a, b) => best(b) - best(a) || names.items[a].localeCompare(names.items[b]));
  const nothing = (stage: string | null) =>
    100 -
    drops
      .filter((d) => (d.fromSectionId ?? null) === stage)
      .reduce((n, d) => n + d.chancePercent, 0);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground max-w-prose text-sm">{t("breakables.howTo")}</p>
      <div className="bg-card overflow-x-auto rounded-lg border-2">
        <table className="w-full text-sm tabular-nums">
          <caption className="sr-only">{t("nav.breakables")}</caption>
          <thead>
            <tr className="border-b-2 text-left align-bottom">
              <th scope="col" className="p-2 pl-3">
                {t("breakables.item")}
              </th>
              {stages.map((s) => (
                <th key={s ?? "start"} scope="col" className="p-2 text-right font-semibold">
                  {s ? (
                    <>
                      {t("db.fromSection")} <SectionRef id={s} />
                    </>
                  ) : (
                    t("db.fromStart")
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i} className="border-b border-dashed">
                <th scope="row" className="p-2 pl-3 text-left font-medium">
                  <Ref href={dbHref("item", i)}>{names.items[i]}</Ref>
                </th>
                {stages.map((s) => {
                  const c = chance(i, s);
                  return (
                    <td key={s ?? "start"} className="p-2 text-right font-mono">
                      {c === undefined ? <span className="text-muted-foreground">–</span> : pct(c)}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <th scope="row" className="text-muted-foreground p-2 pl-3 text-left font-medium">
                {t("breakables.nothing")}
              </th>
              {stages.map((s) => (
                <td key={s ?? "start"} className="text-muted-foreground p-2 text-right font-mono">
                  {pct(nothing(s))}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
