import { useChecks, useProfile } from "@/lib/useAppStore";
import { cn } from "cn";
import { useMemo } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BookOpenIcon,
  LayersIcon,
  MoreHorizontalIcon,
  PlusIcon,
  SearchIcon,
} from "lucide-react";
import { withBase } from "@/lib/base";
import { useContentTransfer } from "@/components/ContentTransfer";
import { PageHeader } from "@/components/PageHeader";
import { TYPE_ICON } from "@/components/planner/WeaponTypeTabs";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import { useQueryText } from "@/lib/url";
import { Gate } from "@/components/Gate";
import { newerPlan, planVariant, weaponGuides } from "@/lib/guide/builtin";
import { mainWalkthrough } from "@/lib/guide/main";
import { guideEntries } from "@/lib/guide/order";
import { guideProgress } from "@/lib/guide/progress";
import { MAIN_GUIDE_ID, type Guide } from "@/lib/guide/types";
import { getWeapon } from "@/lib/planner/sources";
import { deriveBuild } from "@/lib/guide/derive";
import { deleteGuides, moveCollection, moveGuide, toggleGuide, toggleGuides } from "@/lib/store";

const viewHref = (g: Guide) => withBase(`/guides/view?id=${encodeURIComponent(g.id)}`);

/** The weapon a build guide ends in: its last build step's weapon or build-up target. */
function targetOf(g: Guide): string | undefined {
  const last = g.steps.findLast((s) => s.build || s.buildUp);
  return last?.buildUp?.weaponId ?? last?.build?.weaponId;
}

/** The plan kinds of the built-in weapon builds, in the table's column order. */
const PLAN_KINDS = ["balanced", "earliest", "gildaMax"] as const;
const KIND_OF_VARIANT: Record<string, (typeof PLAN_KINDS)[number]> = {
  balanced: "balanced",
  earliest: "earliest",
  "gilda-max": "gildaMax",
};
const kindOf = (g: Guide) => KIND_OF_VARIANT[planVariant(g.id) ?? ""];

/** Owner and type groups, in the weapon list's order. */
const BUILD_GROUPS = [
  { owner: "max", type: "wrench" },
  { owner: "max", type: "gun" },
  { owner: "max", type: "club" },
  { owner: "monica", type: "sword" },
  { owner: "monica", type: "armband" },
] as const;

/** A build's finish chapter and total ABS ("47k"), worked out once per guide. */
const summaries = new Map<string, { chapter: string; abs: string } | undefined>();
function buildSummary(g: Guide) {
  if (!summaries.has(g.id)) {
    const last = g.steps.findLast((s) => s.build && s.chapterId);
    const abs = deriveBuild(g).total.abs;
    summaries.set(
      g.id,
      last?.chapterId
        ? {
            chapter: last.chapterId,
            abs: abs >= 1000 ? `${Math.round(abs / 1000)}k` : String(Math.round(abs)),
          }
        : undefined,
    );
  }
  return summaries.get(g.id);
}

/** Where an entry stands among the ones it can change places with, and how it is moved. */
interface Move {
  first: boolean;
  last: boolean;
  by: (by: -1 | 1) => void;
}

/** The buttons that move an entry of My guides a place up or down. */
function MoveButtons({ title, move }: { title: string; move: Move }) {
  const t = useTranslations();
  return (
    <span className="flex shrink-0">
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={move.first}
        onClick={() => move.by(-1)}
        aria-label={`${t("editor.moveUp")}: ${title}`}
      >
        <ArrowUpIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={move.last}
        onClick={() => move.by(1)}
        aria-label={`${t("editor.moveDown")}: ${title}`}
      >
        <ArrowDownIcon />
      </Button>
    </span>
  );
}

/**
 * A calm list row: title (opens the guide), a small bar, the buttons that move it and the
 * dashboard switch at the right. A plan of a combined plan is listed under its collection
 * (`inCollection`).
 */
function GuideRow({
  guide,
  icon,
  inCollection = false,
  move,
}: {
  guide: Guide;
  icon?: React.ReactNode;
  inCollection?: boolean;
  move?: Move;
}) {
  const t = useTranslations();
  const checks = useChecks();
  const { activeGuides } = useProfile();
  const p = guideProgress(guide, checks);
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  return (
    <li className={cn("flex items-center gap-3 py-2.5 pr-3", inCollection ? "pl-4" : "pl-3")}>
      {icon}
      <a href={viewHref(guide)} className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="truncate text-sm font-semibold hover:underline">{guide.title}</span>
            {newerPlan(guide) && (
              <span className="text-muted-foreground shrink-0 rounded-full border px-1.5 text-[10px] font-semibold whitespace-nowrap">
                {t("guides.newerBadge")}
              </span>
            )}
          </span>
          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
            {t("step.progress", { done: p.done, total: p.total })}
          </span>
        </span>
        <span aria-hidden className="bg-muted h-1.5 overflow-hidden rounded-full">
          <span className="bg-primary block h-full" style={{ width: `${pct}%` }} />
        </span>
      </a>
      {move && <MoveButtons title={guide.title} move={move} />}
      <Switch
        checked={activeGuides.includes(guide.id)}
        onCheckedChange={(v) => toggleGuide(guide.id, v)}
        aria-label={`${t("guides.active")}: ${guide.title}`}
      />
    </li>
  );
}

/**
 * A collection under My guides (the plans of a combined plan), set apart as one block: its name
 * with a "Combined" mark, one switch that puts all of its plans on the dashboard or takes them
 * off, and the plans under a coloured rail, each opening on its own and with its own switch.
 * `move` moves the whole collection; `reorder` says whether its plans can change places.
 */
function CollectionBlock({
  name,
  guides,
  move,
  reorder,
}: {
  name: string;
  guides: Guide[];
  move?: Move;
  reorder: boolean;
}) {
  const t = useTranslations();
  const { activeGuides } = useProfile();
  const ids = guides.map((g) => g.id);
  return (
    <li>
      <section aria-label={name} className="flex flex-col">
        <div className="bg-accent/20 flex items-center gap-3 border-b-2 px-3 py-2">
          <LayersIcon className="size-4 shrink-0" aria-hidden />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-extrabold">{name}</span>
            <span className="text-muted-foreground text-xs">
              {t("combined.count", { n: guides.length })}
            </span>
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline" size="icon-sm" />}
              aria-label={`${t("dash.moreActions")}: ${name}`}
            >
              <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem
                render={
                  <a
                    href={withBase(
                      `/tools/planner/combine?plans=${ids.join(",")}&replace=${encodeURIComponent(guides[0].collection!.id)}`,
                    )}
                  />
                }
              >
                {t("combined.again")}
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  if (confirm(t("combined.deleteConfirm", { n: guides.length }))) deleteGuides(ids);
                }}
              >
                {t("combined.delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {/* After the menu, so the arrows are in one column with the rows' own. */}
          {move && <MoveButtons title={name} move={move} />}
          <Switch
            checked={ids.every((id) => activeGuides.includes(id))}
            onCheckedChange={(v) => toggleGuides(ids, v)}
            aria-label={t("combined.switch", { name })}
          />
        </div>
        <ul className="border-accent ml-3 divide-y border-l-4">
          {guides.map((g, i) => (
            <GuideRow
              key={g.id}
              guide={g}
              inCollection
              move={
                reorder && guides.length > 1
                  ? {
                      first: i === 0,
                      last: i === guides.length - 1,
                      by: (by) => moveGuide(g.id, by),
                    }
                  : undefined
              }
            />
          ))}
        </ul>
      </section>
    </li>
  );
}

const list = "bg-card divide-y-2 overflow-hidden rounded-lg border-2";
const heading = "font-heading text-base font-extrabold tracking-tight";

export function GuidesPage() {
  const t = useTranslations();
  const { guides, walkthroughAfter } = useProfile();
  const transfer = useContentTransfer();
  const [q, setQ] = useQueryText("q");
  const needle = q.trim().toLowerCase();
  const match = (g: Guide) => !needle || g.title.toLowerCase().includes(needle);

  // My guides: the main walkthrough and the profile's own guides in their order, the plans made
  // together (a combined plan's) as one entry. A guide stays where it is when it is switched on
  // or off; the dashboard shows the switched-on ones in this order.
  const entries = useMemo(
    () => guideEntries({ guides, walkthroughAfter }),
    [guides, walkthroughAfter],
  );
  const shown = entries.filter((e) =>
    e === MAIN_GUIDE_ID
      ? match(mainWalkthrough)
      : e.collection
        ? !needle || e.collection.name.toLowerCase().includes(needle) || e.guides.some(match)
        : match(e.guides[0]),
  );
  // (Not while searching: a place among the rows that match is not a place in the list.)
  const reorder = !needle;
  const moveOf = (at: number, by: Move["by"]): Move | undefined =>
    reorder && entries.length > 1
      ? { first: at === 0, last: at === entries.length - 1, by }
      : undefined;

  // Built-in weapon builds: one row per starred weapon, grouped by owner and type, with a column
  // per plan kind (always in the same order).
  const builds = useMemo(() => {
    const byTarget = new Map<string, Guide[]>();
    for (const g of weaponGuides) {
      const target = targetOf(g) ?? g.id;
      byTarget.set(target, [...(byTarget.get(target) ?? []), g]);
    }
    return BUILD_GROUPS.map((grp) => ({
      ...grp,
      rows: [...byTarget]
        .filter(([target]) => getWeapon(target).type === grp.type)
        .sort(([a], [b]) => getWeapon(a).name.localeCompare(getWeapon(b).name)),
    })).filter((grp) => grp.rows.length);
  }, []);
  const shownBuilds = builds
    .map((grp) => ({
      ...grp,
      rows: grp.rows.filter(
        ([target, variants]) =>
          !needle || getWeapon(target).name.toLowerCase().includes(needle) || variants.some(match),
      ),
    }))
    .filter((grp) => grp.rows.length);

  return (
    <Gate on={["url", "state"]} className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        title={t("guides.title")}
        description={t("guides.intro")}
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="outline" size="icon" />}
                aria-label={t("dash.moreActions")}
              >
                <MoreHorizontalIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem disabled={!transfer.canExport} onClick={transfer.exportAll}>
                  {t("transfer.exportAll")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={transfer.openImport}>
                  {t("transfer.import")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              nativeButton={false}
              render={<a href={withBase("/tools/planner/editor?new")} />}
            >
              <PlusIcon />
              {t("guides.new")}
            </Button>
          </>
        }
      />
      {transfer.input}
      {transfer.message}

      <div className="bg-background/95 sticky top-0 z-20 -mx-4 px-4 py-2 backdrop-blur">
        <label className="bg-card focus-within:ring-ring flex h-10 items-center gap-2 rounded-md border-2 px-3 focus-within:ring-2">
          <SearchIcon className="text-muted-foreground size-4" aria-hidden />
          <input
            type="search"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            placeholder={t("guides.search")}
            aria-label={t("guides.search")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
      </div>

      <section aria-labelledby="guides-mine" className="flex flex-col gap-2">
        <h2 id="guides-mine" className={heading}>
          {t("guides.custom")}
        </h2>
        {shown.length > 0 && (
          <ul className={list}>
            {shown.map((e) => {
              const at = entries.indexOf(e);
              if (e === MAIN_GUIDE_ID)
                return (
                  <GuideRow
                    key={e}
                    guide={mainWalkthrough}
                    icon={
                      <BookOpenIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                    }
                    move={moveOf(at, (by) => moveGuide(MAIN_GUIDE_ID, by))}
                  />
                );
              return e.collection ? (
                <CollectionBlock
                  key={e.collection.id}
                  name={e.collection.name}
                  guides={e.guides}
                  move={moveOf(at, (by) => moveCollection(e.collection!.id, by))}
                  reorder={reorder}
                />
              ) : (
                <GuideRow
                  key={e.guides[0].id}
                  guide={e.guides[0]}
                  move={moveOf(at, (by) => moveGuide(e.guides[0].id, by))}
                />
              );
            })}
          </ul>
        )}
        {guides.length === 0 && (
          <div className="flex flex-col items-start gap-3 rounded-lg border-2 border-dashed p-4">
            <p className="text-muted-foreground text-sm">{t("guides.customEmpty")}</p>
            <Button nativeButton={false} render={<a href={withBase("/tools/planner")} />}>
              {t("guides.openPlanner")}
            </Button>
          </div>
        )}
        <p className="text-muted-foreground text-xs">{t("transfer.hint")}</p>
      </section>

      <section aria-labelledby="guides-builds" className="flex flex-col gap-2">
        <h2 id="guides-builds" className={heading}>
          {t("guides.weaponBuilds")}
        </h2>
        <div className={cn(list, "divide-y-0")} role="table" aria-label={t("guides.weaponBuilds")}>
          <div
            role="row"
            className="bg-muted/60 text-muted-foreground hidden items-center gap-1.5 border-b-2 px-3 py-1.5 text-[10px] font-bold tracking-wider uppercase sm:grid sm:grid-cols-[minmax(0,1fr)_repeat(3,6.5rem)]"
          >
            <span role="columnheader">{t("guides.buildsWeapon")}</span>
            {PLAN_KINDS.map((k) => (
              <span key={k} role="columnheader" className="text-center">
                {t(`guides.kind.${k}` as const)}
              </span>
            ))}
          </div>
          {shownBuilds.map((grp) => (
            <div key={grp.type} role="rowgroup">
              <div
                role="row"
                className="bg-muted/30 text-muted-foreground border-b px-3 py-1 text-[11px] font-semibold [&:not(:first-child)]:border-t-2"
              >
                <span role="rowheader">
                  {t(`weapons.${grp.owner}` as const)} · {t(`weapon.type.${grp.type}` as const)}
                </span>
              </div>
              {grp.rows.map(([target, variants]) => {
                const weapon = getWeapon(target);
                const Icon = TYPE_ICON[weapon.type];
                return (
                  <div
                    key={target}
                    role="row"
                    // On phones the plans sit on a second line under the name, in the same three columns.
                    className="border-border/20 grid grid-cols-3 items-center gap-x-1.5 gap-y-1.5 border-b px-3 py-2 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_repeat(3,6.5rem)]"
                  >
                    <span
                      role="rowheader"
                      className="col-span-3 flex min-w-0 items-center gap-2 sm:col-span-1"
                    >
                      <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                      <span className="truncate text-sm font-semibold">{weapon.name}</span>
                    </span>
                    {PLAN_KINDS.map((k) => {
                      const g = variants.find((v) => kindOf(v) === k);
                      if (!g)
                        return (
                          <span
                            key={k}
                            role="cell"
                            className="text-muted-foreground/60 text-center"
                          >
                            –
                          </span>
                        );
                      const sum = buildSummary(g);
                      return (
                        <span key={k} role="cell" className="flex flex-col items-center gap-0.5">
                          <a
                            href={viewHref(g)}
                            aria-label={g.title}
                            className="border-border/40 text-muted-foreground hover:border-border w-full truncate rounded-full border-2 px-1.5 py-0.5 text-center text-xs font-semibold whitespace-nowrap"
                          >
                            {t(`guides.kind.${k}` as const)}
                          </a>
                          {sum && (
                            <span className="text-muted-foreground text-[10px] whitespace-nowrap tabular-nums">
                              {t("guides.buildSummary", { ch: sum.chapter, abs: sum.abs })}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </section>
    </Gate>
  );
}
