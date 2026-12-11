import { useMemo, type ReactNode } from "react";
import { ArrowBigUpDashIcon, UserIcon, XIcon } from "lucide-react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Items, SideWeapons } from "@/components/guide/PlanSummary";
import { PlanPicker } from "@/components/guides/PlanPicker";
import { CompareSteps } from "@/components/tools/CompareSteps";
import { useTranslations } from "@/i18n";
import { guidePath, withBase } from "@/lib/app/base";
import { chapterById, chapters } from "@/lib/gamedata/checklist/data";
import { num } from "@/lib/app/format";
import { buildTarget, planVariant, variantName, weaponGuides } from "@/lib/plans/builtin";
import { planBuildUps, planUse, type BuildUp, type PlanUse, type Use } from "@/lib/plans/summary";
import type { Guide } from "@/lib/guide/types";
import type { DerivedBuild } from "@/lib/guide/derive";
import { derivedFor } from "@/lib/guide/view/use-derived";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { Ref } from "@/components/db/kit";
import { dbHref } from "@/lib/db/routes";
import { useProfile } from "@/lib/state/use-app-store";
import { useQueryText } from "@/lib/app/url";

const weaponLink = (id: string) => <Ref href={dbHref("weapon", id)}>{getWeapon(id).name}</Ref>;
const heading = "font-heading text-base font-extrabold tracking-tight";
/** Chapters in the story's order (a plan's steps without a chapter last). */
const CHAPTER_ORDER = chapters.map((c) => c.id);
const chapterRank = (id: string | undefined) =>
  id === undefined ? CHAPTER_ORDER.length : CHAPTER_ORDER.indexOf(id);

/** "+14%" against the first plan's number ("" for the first plan, or when it has none). */
function Share({ n, of }: { n: number; of: number | undefined }) {
  if (of === undefined || !of) return null;
  const p = Math.round((100 * (n - of)) / of);
  return (
    <span className="text-muted-foreground text-xs font-normal">
      {" "}
      ({p > 0 ? "+" : ""}
      {p}%)
    </span>
  );
}

interface Compared {
  guide: Guide;
  derived: DerivedBuild;
  use: PlanUse;
  errors: number;
  buildUps: BuildUp[];
  /** The chapter of the plan's last step with one. */
  doneBy?: string;
}

/**
 * Compare plans (`/tools/compare?plans=a,b,…`): weapon plans side by side, a column per plan, as
 * each plan's page sums itself up ("Plan at a glance"): what it costs and uses in each chapter and
 * in all. Any plans: built-in ones and the user's own. The first plan is the one the others'
 * totals are measured against.
 */
function CompareSection() {
  const t = useTranslations();
  const profile = useProfile();
  const [rawPlans, setRawPlans] = useQueryText("plans");
  const own = useMemo(() => profile.guides.filter((g) => buildTarget(g)), [profile.guides]);
  const builtin = useMemo(() => weaponGuides, []);
  const picked = useMemo(() => {
    const byId = new Map([...own, ...builtin].map((g) => [g.id, g]));
    // Each plan once, in the order given.
    return [...new Set(rawPlans.split(",").filter(Boolean))].flatMap((id) => {
      const g = byId.get(id);
      return g ? [g] : [];
    });
  }, [rawPlans, own, builtin]);
  const setPicked = (gs: Guide[]) => setRawPlans(gs.map((g) => g.id).join(","));
  const add = (g: Guide) => !picked.includes(g) && setPicked([...picked, g]);
  const remove = (g: Guide) => setPicked(picked.filter((x) => x !== g));
  const first = (g: Guide) => setPicked([g, ...picked.filter((x) => x !== g)]);

  const compared: Compared[] = useMemo(
    () =>
      picked.map((guide) => {
        const d = derivedFor(guide);
        return {
          guide,
          derived: d,
          use: planUse(guide, d),
          errors: d.errors.length + [...d.steps.values()].reduce((n, s) => n + s.errors.length, 0),
          buildUps: planBuildUps(guide),
          doneBy: guide.steps.findLast((s) => s.chapterId)?.chapterId,
        };
      }),
    [picked],
  );
  // Every chapter any of the plans does something in (a build-up included), in the story's order.
  const chapterIds = [
    ...new Set(
      compared.flatMap((c) => [
        ...c.use.chapters.map((u) => u.chapter),
        ...c.buildUps.map((b) => b.chapter),
      ]),
    ),
  ].sort((a, b) => chapterRank(a) - chapterRank(b));
  const chapterName = (id: string | undefined) => {
    const c = id ? chapterById.get(id) : undefined;
    return !c
      ? t("dash.anytime")
      : c.phase === "main"
        ? t("guides.chapterShort", { n: c.number })
        : c.title;
  };
  const kindName = (g: Guide) => {
    const variant = planVariant(g.id);
    return variant ? variantName(t, variant) : g.kind === "custom" ? t("compare.yours") : "";
  };
  const base = compared[0]?.use.total;

  /** A row of the table: its name, then a cell per plan. */
  const row = (
    key: string,
    name: ReactNode,
    cell: (c: Compared, i: number) => ReactNode,
    strong?: boolean,
  ) => (
    <tr key={key} className={strong ? "border-t-2 align-top font-semibold" : "border-t align-top"}>
      <th
        scope="row"
        className="bg-card sticky left-0 py-1.5 pr-3 text-left text-xs font-medium whitespace-nowrap"
      >
        {name}
      </th>
      {compared.map((c, i) => (
        <td key={c.guide.id} className="min-w-56 py-1.5 pr-4">
          {cell(c, i)}
        </td>
      ))}
    </tr>
  );
  /** ABS and gilda, the build-ups, then what is made and synthed. */
  const costCell = (use: Use | undefined, buildUps: BuildUp[] = [], total?: boolean) =>
    !use && !buildUps.length ? (
      <span className="text-muted-foreground">–</span>
    ) : (
      <div className="flex flex-col gap-1 font-normal">
        {use && (
          <span className={total ? "font-semibold" : undefined}>
            {t("planner.totalAbs", { n: num(use.abs) })}
            {total && <Share n={use.abs} of={base?.abs} />} ·{" "}
            {t("planner.totalGilda", { n: num(use.gilda) })}
            {total && <Share n={use.gilda} of={base?.gilda} />}
          </span>
        )}
        {buildUps.map((b) => (
          <span key={b.to} className="flex items-start gap-1.5 font-semibold">
            <ArrowBigUpDashIcon
              className="text-muted-foreground mt-0.5 size-4 shrink-0"
              aria-label={t("compare.buildUp")}
            />
            <span>
              {weaponLink(b.from)} → {weaponLink(b.to)}
            </span>
          </span>
        ))}
        {use && <SideWeapons entries={use.sideWeapons} />}
        {use && <Items entries={use.items} />}
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="compare-pick" className="flex max-w-3xl flex-col gap-2">
        <h2 id="compare-pick" className={heading}>
          {t("compare.pick")}
        </h2>
        <PlanPicker own={own} builtin={builtin} onPick={add} label={t("compare.pick")} />
      </section>

      <section aria-labelledby="compare-picked" className="flex max-w-3xl flex-col gap-2">
        <h2 id="compare-picked" className={heading}>
          {t("combined.picked", { n: picked.length })}
        </h2>
        {picked.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("combined.pickedNone")}</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {picked.map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  aria-label={t("combined.remove", { title: g.title })}
                  onClick={() => remove(g)}
                  className="bg-accent text-accent-foreground shadow-sticker-sm flex max-w-full items-center gap-1 rounded-full border-2 px-2.5 py-0.5 text-xs font-semibold"
                >
                  <span className="truncate">{g.title}</span>
                  <XIcon className="size-3 shrink-0" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {picked.length < 2 ? (
        <p className="text-muted-foreground max-w-3xl rounded-lg border-2 border-dashed p-4 text-sm">
          {t("compare.empty")}
        </p>
      ) : (
        <section
          aria-labelledby="compare-result"
          className="bg-card flex flex-col gap-3 rounded-lg border-2 p-3"
        >
          <h2 id="compare-result" className={heading}>
            {t("plan.summary")}
          </h2>
          <p className="text-muted-foreground text-xs">{t("compare.baseline")}</p>
          <div className="overflow-x-auto">
            <table className="text-sm tabular-nums">
              <thead>
                <tr className="align-bottom">
                  <th className="bg-card sticky left-0" />
                  {compared.map(({ guide: g }, i) => (
                    <th key={g.id} scope="col" className="min-w-56 pr-4 pb-2 text-left">
                      <span className="flex flex-col gap-0.5">
                        <span className="text-muted-foreground flex items-center gap-1 text-xs font-medium">
                          {g.kind === "custom" && <UserIcon className="size-3" aria-hidden />}
                          {kindName(g)}
                          {i === 0 && ` · ${t("compare.reference")}`}
                        </span>
                        <a href={withBase(guidePath(g.id))} className="font-semibold underline">
                          {g.title}
                        </a>
                        {i > 0 && (
                          <button
                            type="button"
                            onClick={() => first(g)}
                            className="text-muted-foreground hover:text-foreground self-start text-xs font-normal underline"
                          >
                            {t("compare.makeReference")}
                          </button>
                        )}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {row("route", t("compare.route"), ({ guide: g }) => {
                  const start = g.build?.weaponId;
                  const end = buildTarget(g);
                  return (
                    <span className="font-normal">
                      {start ? getWeapon(start).name : "–"} → {end ? getWeapon(end).name : "–"}
                    </span>
                  );
                })}
                {row("done", t("compare.doneBy"), (c) => (
                  <span className="font-normal">
                    {chapterName(c.doneBy)}
                    {c.errors > 0 && (
                      <span className="text-destructive">
                        {" "}
                        · {t("compare.errors", { n: c.errors })}
                      </span>
                    )}
                  </span>
                ))}
                {chapterIds.map((id) =>
                  row(`ch-${id ?? "anytime"}`, chapterName(id), (c) =>
                    costCell(
                      c.use.chapters.find((u) => u.chapter === id),
                      c.buildUps.filter((b) => b.chapter === id),
                    ),
                  ),
                )}
                {row(
                  "total",
                  t("plan.summary.total"),
                  (c) => costCell(c.use.total, [], true),
                  true,
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {picked.length >= 2 && (
        <CompareSteps
          plans={compared}
          chapterIds={[
            ...new Set(
              compared.flatMap((c) =>
                c.guide.steps
                  .filter((s) => s.build || s.buildUp || s.prepare)
                  .map((s) => s.chapterId),
              ),
            ),
          ].sort((a, b) => chapterRank(a) - chapterRank(b))}
          chapterName={chapterName}
          heading={heading}
        />
      )}
    </div>
  );
}

export function ComparePage() {
  const t = useTranslations();
  return (
    <ErrorBoundary label={t("error.planner")}>
      <CompareSection />
    </ErrorBoundary>
  );
}
