import {
  COLLECTIONS_PATH,
  CREATE_GUIDE_PATH,
  CREATE_PLAN_PATH,
  GENERATE_PATH,
} from "@/lib/guide/edit/paths";
import { COMPARE_PATH } from "@/lib/guide/edit/paths";
import { useChecks } from "@/lib/state/use-app-store";
import { useActiveIds, useOwnRows } from "@/lib/state/use-own";
import { exportCollection, exportGuide } from "@/components/ContentTransfer";
import type { Collection } from "@/lib/content/schemas";
import { cn } from "cn";
import { useMemo, useState } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BookOpenIcon,
  ChevronDownIcon,
  ColumnsIcon,
  LayersIcon,
  MoreHorizontalIcon,
  NotebookPenIcon,
  PencilRulerIcon,
  PlusIcon,
  SearchIcon,
  ShareIcon,
  SparklesIcon,
} from "lucide-react";
import { guidePath, withBase } from "@/lib/app/base";
import { editCollectionHref } from "@/lib/plans/combine/combined";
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
import { useQueryText } from "@/lib/app/url";
import { Gate } from "@/components/Gate";
import {
  buildTarget,
  BASELINE_VARIANT,
  byVariant,
  JUNGLEJIM_FAQ,
  PLAN_VARIANTS,
  planVariant,
  variantName,
  weaponGuides,
} from "@/lib/plans/builtin";
import { HelpPopover } from "@/components/ui/help-popover";
import { mainWalkthrough } from "@/lib/guide/main";
import { guideProgress } from "@/lib/guide/view/progress";
import { MAIN_GUIDE_ID, type Guide } from "@/lib/guide/types";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { deriveBuild } from "@/lib/guide/derive";
import {
  deleteCollection,
  moveCollection,
  moveGuide,
  toggleCollection,
  toggleGuide,
} from "@/lib/state/store";

const viewHref = (g: Guide) => withBase(guidePath(g.id));
/** A weapon's plans in the table: those with a variant (a column). */
const tablePlans = (plans: Guide[]) => plans.filter((g) => planVariant(g.id));
/** A weapon's built-in plans on the compare page: the baseline (JungleJim's recipe) first. */
const compareHref = (plans: Guide[]) =>
  `${COMPARE_PATH}?plans=${tablePlans(plans)
    .map((g) => ({ g, v: planVariant(g.id)! }))
    .sort(
      (a, b) =>
        Number(b.v === BASELINE_VARIANT) - Number(a.v === BASELINE_VARIANT) || byVariant(a.v, b.v),
    )
    .map(({ g }) => g.id)
    .join(",")}`;
/** The table's columns: the weapon, then one per variant (`--cols`, in the grid classes). */
const columns = { "--cols": PLAN_VARIANTS.length } as React.CSSProperties;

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

/**
 * The buttons that move an entry of My guides a place up or down: always on a wide screen, on a
 * phone only while the list is being reordered (they would leave the names no room).
 */
function MoveButtons({ title, move }: { title: string; move: Move }) {
  const t = useTranslations();
  return (
    <span className="hidden shrink-0 group-data-[ordering]/mine:flex md:flex">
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
  const activeGuides = useActiveIds();
  const p = guideProgress(guide, checks);
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  return (
    <li className={cn("flex items-center gap-3 py-2.5 pr-3", inCollection ? "pl-4" : "pl-3")}>
      {icon}
      <a href={viewHref(guide)} className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="truncate text-sm font-semibold hover:underline">{guide.title}</span>
          </span>
          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
            {t("step.progress", { done: p.done, total: p.total })}
          </span>
        </span>
        <span aria-hidden className="bg-muted h-1.5 overflow-hidden rounded-full">
          <span className="bg-primary block h-full" style={{ width: `${pct}%` }} />
        </span>
      </a>
      {guide.source !== "story" && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground hidden shrink-0 sm:inline-flex"
          onClick={() => void exportGuide(guide)}
          aria-label={`${t("transfer.export")}: ${guide.title}`}
          title={t("transfer.export")}
        >
          <ShareIcon />
        </Button>
      )}
      {move && <MoveButtons title={guide.title} move={move} />}
      {!inCollection && (
        <Switch
          checked={activeGuides.includes(guide.id)}
          onCheckedChange={(v) => toggleGuide(guide.id, v)}
          aria-label={`${t("guides.active")}: ${guide.title}`}
        />
      )}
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
  collection,
  on,
  guides,
  move,
  reorder,
}: {
  collection: Collection;
  on: boolean;
  guides: Guide[];
  move?: Move;
  reorder: boolean;
}) {
  const t = useTranslations();
  const name = collection.name;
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
              <DropdownMenuItem render={<a href={withBase(editCollectionHref(collection))} />}>
                {t("combined.again")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportCollection(collection.id, name)}>
                {t("transfer.export")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  if (confirm(t("combined.deleteConfirm", { n: guides.length })))
                    deleteCollection(collection.id);
                }}
              >
                {t("combined.delete")}
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  if (confirm(t("combined.deleteAllConfirm", { n: guides.length })))
                    deleteCollection(collection.id, { withMembers: true });
                }}
              >
                {t("combined.deleteAll")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {/* After the menu, so the arrows are in one column with the rows' own. */}
          {move && <MoveButtons title={name} move={move} />}
          <Switch
            checked={on}
            onCheckedChange={(v) => toggleCollection(collection.id, v)}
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
  const rows = useOwnRows();
  const transfer = useContentTransfer();
  const [q, setQ] = useQueryText("q");
  const needle = q.trim().toLowerCase();
  const match = (g: Guide) => !needle || g.title.toLowerCase().includes(needle);

  // My guides: the story and the profile's own guides, plans and collections in the order they
  // are followed. A row stays where it is when it is switched on or off; Home and Tracking show
  // the switched-on ones in this order.
  const entries = rows;
  const own = rows.filter((r) => r.kind !== "story");
  const shown = entries.filter((e) =>
    e.kind === "story"
      ? match(mainWalkthrough)
      : e.kind === "collection"
        ? !needle || e.collection.name.toLowerCase().includes(needle) || e.views.some(match)
        : match(e.view),
  );
  // (Not while searching: a place among the rows that match is not a place in the list.)
  const reorder = !needle;
  // On a phone the arrows show only while reordering.
  const [ordering, setOrdering] = useState(false);
  const moveOf = (at: number, by: Move["by"]): Move | undefined =>
    reorder && entries.length > 1
      ? { first: at === 0, last: at === entries.length - 1, by }
      : undefined;

  // Built-in weapon builds: one row per starred weapon, grouped by owner and type, with a column
  // per variant (always in the same order).
  const builds = useMemo(() => {
    const byTarget = new Map<string, Guide[]>();
    for (const g of weaponGuides) {
      const target = buildTarget(g) ?? g.id;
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
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button />}>
                <PlusIcon />
                {t("guides.new")}
                <ChevronDownIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-72 max-w-[calc(100vw-2rem)]">
                {(
                  [
                    [GENERATE_PATH, SparklesIcon, "guides.newGenerate", "guides.newGenerateHint"],
                    [CREATE_PLAN_PATH, PencilRulerIcon, "guides.newPlan", "guides.newPlanHint"],
                    [CREATE_GUIDE_PATH, NotebookPenIcon, "guides.newGuide", "guides.newGuideHint"],
                    [
                      COLLECTIONS_PATH,
                      LayersIcon,
                      "guides.combinePlans",
                      "guides.newCollectionHint",
                    ],
                  ] as const
                ).map(([href, Icon, name, hint]) => (
                  <DropdownMenuItem
                    key={href}
                    render={<a href={withBase(href)} />}
                    className="items-start"
                  >
                    <Icon className="mt-0.5" />
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold">{t(name)}</span>
                      <span className="text-muted-foreground text-xs">{t(hint)}</span>
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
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
        <div className="flex items-center justify-between gap-2">
          <h2 id="guides-mine" className={heading}>
            {t("guides.custom")}
          </h2>
          {reorder && entries.length > 1 && (
            <Button
              variant="ghost"
              size="xs"
              className="md:hidden"
              aria-pressed={ordering}
              onClick={() => setOrdering((o) => !o)}
            >
              {ordering ? t("guides.reorderDone") : t("guides.reorder")}
            </Button>
          )}
        </div>
        {shown.length > 0 && (
          <ul className={cn(list, "group/mine")} data-ordering={ordering || undefined}>
            {shown.map((e) => {
              const at = entries.indexOf(e);
              if (e.kind === "story")
                return (
                  <GuideRow
                    key={MAIN_GUIDE_ID}
                    guide={mainWalkthrough}
                    icon={
                      <BookOpenIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                    }
                    move={moveOf(at, (by) => moveGuide(MAIN_GUIDE_ID, by))}
                  />
                );
              return e.kind === "collection" ? (
                <CollectionBlock
                  key={e.collection.id}
                  collection={e.collection}
                  on={e.on}
                  guides={e.views}
                  move={moveOf(at, (by) => moveCollection(e.collection.id, by))}
                  reorder={reorder}
                />
              ) : (
                <GuideRow
                  key={e.view.id}
                  guide={e.view}
                  move={moveOf(at, (by) => moveGuide(e.view.id, by))}
                />
              );
            })}
          </ul>
        )}
        {own.length === 0 && (
          <div className="flex flex-col gap-3 rounded-lg border-2 border-dashed p-4">
            <p className="text-muted-foreground text-sm">{t("guides.customEmpty")}</p>
            <ul className="flex flex-col gap-3">
              {(
                [
                  ["guides.way.start", "guides.way.startAction", "#guides-builds"],
                  ["guides.way.plan", "guides.openPlanner", withBase("/guides/generate")],
                  ["guides.way.combine", "guides.way.combineAction", withBase(COLLECTIONS_PATH)],
                  [
                    "guides.way.writePlan",
                    "guides.way.writePlanAction",
                    withBase(CREATE_PLAN_PATH),
                  ],
                  ["guides.way.write", "guides.way.writeAction", withBase(CREATE_GUIDE_PATH)],
                ] as const
              ).map(([text, action, href]) => (
                <li
                  key={text}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
                >
                  <p className="min-w-0 flex-1 basis-60 text-sm">{t(text)}</p>
                  <Button variant="outline" nativeButton={false} render={<a href={href} />}>
                    {t(action)}
                  </Button>
                </li>
              ))}
            </ul>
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
            style={columns}
            className="bg-muted/60 text-muted-foreground hidden items-center gap-1.5 border-b-2 px-3 py-1.5 text-[10px] font-bold tracking-wider uppercase sm:grid sm:grid-cols-[minmax(0,1fr)_repeat(var(--cols),6.5rem)]"
          >
            <span role="columnheader">{t("guides.buildsWeapon")}</span>
            {PLAN_VARIANTS.map((k) => (
              <span
                key={k}
                role="columnheader"
                className="flex items-center justify-center gap-1 text-center"
              >
                {variantName(t, k)}
                {k === BASELINE_VARIANT && (
                  <HelpPopover label={t("guides.junglejim.help")} align="end">
                    <span className="flex flex-col gap-2">
                      <span>{t("guides.junglejim.about")}</span>
                      <a
                        href={JUNGLEJIM_FAQ}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold underline"
                      >
                        {t("guides.junglejim.link")}
                      </a>
                    </span>
                  </HelpPopover>
                )}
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
                    // On phones the plans sit on a second line under the name, a column each.
                    style={columns}
                    className="border-border/20 grid grid-cols-[repeat(var(--cols),minmax(0,1fr))] items-center gap-x-1.5 gap-y-1.5 border-b px-3 py-2 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_repeat(var(--cols),6.5rem)]"
                  >
                    <span
                      role="rowheader"
                      className="col-span-full flex min-w-0 items-center gap-2 sm:col-span-1"
                    >
                      <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                      <span className="truncate text-sm font-semibold">{weapon.name}</span>
                      {tablePlans(variants).length > 1 && (
                        <a
                          href={withBase(compareHref(variants))}
                          aria-label={t("compare.weaponNamed", { weapon: weapon.name })}
                          title={t("compare.weaponNamed", { weapon: weapon.name })}
                          className="text-muted-foreground hover:text-foreground ml-auto flex shrink-0 items-center gap-1 text-xs font-semibold underline sm:mr-2"
                        >
                          <ColumnsIcon className="size-3.5" aria-hidden />
                          {t("compare.weapon")}
                        </a>
                      )}
                    </span>
                    {PLAN_VARIANTS.map((k) => {
                      const g = variants.find((v) => planVariant(v.id) === k);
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
                            {variantName(t, k)}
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
