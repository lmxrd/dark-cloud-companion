import { Fragment, type ReactNode } from "react";
import { cn } from "cn";
import { Ref } from "@/components/db/kit";
import { Named, itemIdByName } from "@/components/guide/BuildStepBody";
import { useTranslations } from "@/i18n";
import { chapterById } from "@/lib/gamedata/checklist/data";
import { dbHref } from "@/lib/db/routes";
import { num } from "@/lib/app/format";
import type { DerivedBuild } from "@/lib/guide/derive";
import { planUse, type Use } from "@/lib/plans/summary";
import type { Guide } from "@/lib/guide/types";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { ITEM_GROUPS, itemGroup, type ItemGroup } from "@/lib/planner/inputs/candidates";
import {
  BoxIcon,
  CoinsIcon,
  DiamondIcon,
  ShoppingBasketIcon,
  SparklesIcon,
  type LucideIcon,
} from "lucide-react";
import { weaponType } from "@/lib/weapons/schemas";
import { TYPE_ICON } from "@/components/planner/WeaponTypeTabs";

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

/** Lines of things, each led by an icon whose name is its tooltip and is read out. */
function IconLines({
  lines,
  link,
}: {
  lines: { key: string; Icon: LucideIcon; label: string; entries: [string, number][] }[];
  link: (key: string) => ReactNode;
}) {
  if (!lines.length) return <CountList entries={[]} link={link} />;
  return (
    <ul className="flex flex-col gap-0.5">
      {lines.map(({ key, Icon, label, entries }) => (
        <li key={key} className="flex gap-1.5">
          <span title={label} className="text-muted-foreground mt-0.5 shrink-0">
            <Icon className="size-3.5" aria-hidden />
            <span className="sr-only">{label}:</span>
          </span>
          <span>
            <CountList entries={entries} link={link} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Side weapons a line per weapon type (in the game's order), led by the type's icon. */
export function SideWeapons({ entries }: { entries: [string, number][] }) {
  const t = useTranslations();
  const lines = weaponType.options
    .map((type) => ({
      key: type,
      Icon: TYPE_ICON[type],
      label: t(`weapon.type.${type}` as const),
      entries: entries.filter(([id]) => getWeapon(id).type === type),
    }))
    .filter((l) => l.entries.length);
  return <IconLines lines={lines} link={weaponLink} />;
}

/** The icon of each kind of synth item (gems' is not GemIcon: that is the armbands'). */
const GROUP_ICON: Record<ItemGroup, LucideIcon> = {
  everyday: ShoppingBasketIcon,
  crystals: SparklesIcon,
  gems: DiamondIcon,
  other: BoxIcon,
  coins: CoinsIcon,
};

/** Synth items a line per kind (`ITEM_GROUPS`: everyday items, crystals, gems, other, coins). */
export function Items({ entries }: { entries: [string, number][] }) {
  const t = useTranslations();
  const lines = ITEM_GROUPS.map((group) => ({
    key: group,
    Icon: GROUP_ICON[group],
    label: t(`plan.summary.group.${group}` as const),
    entries: entries.filter(([name]) => itemGroup(name) === group),
  })).filter((l) => l.entries.length);
  return <IconLines lines={lines} link={itemLink} />;
}

/** A chapter's (or the total's) row: ABS, gilda, side weapons and synth items. */
export function Cells({ use }: { use: Use }) {
  return (
    <>
      <td className="py-1 pr-3 text-right">{num(use.abs)}</td>
      <td className="py-1 pr-3 text-right">{num(use.gilda)}</td>
      <td className="min-w-40 py-1 pr-3 font-normal">
        <SideWeapons entries={use.sideWeapons} />
      </td>
      <td className="min-w-48 py-1 font-normal">
        <Items entries={use.items} />
      </td>
    </>
  );
}

/**
 * On a narrow screen, a chapter (or a plan in it, or a total) as a block: its title and costs on
 * one line, then the lists. `strong` marks a total.
 */
export function UseBlock({
  title,
  use,
  strong,
  as: Heading = "h3",
  className,
  small,
}: {
  title: ReactNode;
  use: Use;
  strong?: boolean;
  as?: "h3" | "h4";
  className?: string;
  /** For a title under another heading (a plan in a chapter). */
  small?: boolean;
}) {
  const t = useTranslations();
  return (
    <div className={className}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <Heading className={cn("flex items-center gap-1.5 font-semibold", small && "text-sm")}>
          {title}
        </Heading>
        <span className={cn("tabular-nums", !strong && "text-muted-foreground text-xs")}>
          {t("planner.totalAbs", { n: num(use.abs) })} ·{" "}
          {t("planner.totalGilda", { n: num(use.gilda) })}
        </span>
      </div>
      <dl className="mt-1 flex flex-col gap-1.5 text-sm">
        <div>
          <dt className="text-muted-foreground text-xs">{t("plan.summary.sideWeapons")}</dt>
          <dd>
            <SideWeapons entries={use.sideWeapons} />
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">{t("plan.summary.items")}</dt>
          <dd>
            <Items entries={use.items} />
          </dd>
        </div>
      </dl>
    </div>
  );
}

/**
 * A weapon plan at a glance, above its steps: the ABS, gilda, side weapons and synth items (coins
 * too) of each chapter and in all. A table where there is room for it (by the summary's own width),
 * a block per chapter where there is not.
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
      className="bg-card @container flex flex-col gap-3 rounded-lg border-2 p-3"
    >
      <h2 id="plan-summary" className="font-heading font-extrabold">
        {t("plan.summary")}
      </h2>
      <ol className="flex flex-col gap-2 @2xl:hidden">
        {use.chapters.map((c) => (
          <li key={c.chapter ?? "anytime"} className="border-t pt-2">
            <UseBlock title={chapter(c.chapter)} use={c} />
          </li>
        ))}
        <li className="border-t-2 pt-2">
          <UseBlock title={t("plan.summary.total")} use={use.total} strong />
        </li>
      </ol>
      <div className="hidden overflow-x-auto @2xl:block">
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
