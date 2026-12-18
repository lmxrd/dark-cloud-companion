import { Fragment, type ReactNode } from "react";
import { ArrowBigUpDashIcon, PackageIcon } from "lucide-react";
import { Ref } from "@/components/db/kit";
import { GrindLink } from "@/components/tools/GrindLink";
import { Named, itemIdByName, momentText } from "@/components/guide/BuildStepBody";
import { stepMoment } from "@/lib/guide/view/moment";
import { useTranslations } from "@/i18n";
import { num } from "@/lib/app/format";
import { dbHref } from "@/lib/db/routes";
import type { DerivedBuild } from "@/lib/guide/derive";
import { groupSynths } from "@/lib/guide/synths";
import type { Guide, Step } from "@/lib/guide/types";
import { getWeapon } from "@/lib/planner/inputs/sources";
import type { Recipe, SynthUse } from "@/lib/planner/types";
import type { AbilityId } from "@/lib/weapons/schemas";

export interface DetailedPlan {
  guide: Guide;
  derived: DerivedBuild;
}

const weaponLink = (id: string) => <Ref href={dbHref("weapon", id)}>{getWeapon(id).name}</Ref>;
const itemLink = (name: string) => (
  <Named kind="item" id={itemIdByName.get(name)}>
    {name}
  </Named>
);

/** "Name ×n" links, most first, separated by commas. */
function Counts({ counts }: { counts: Map<string, number> }) {
  const t = useTranslations();
  return (
    <>
      {[...counts]
        .sort((a, b) => b[1] - a[1])
        .map(([name, n], i) => (
          <Fragment key={name}>
            {i > 0 && ", "}
            <span className="whitespace-nowrap">
              {itemLink(name)} {t("plan.summary.count", { n })}
            </span>
          </Fragment>
        ))}
    </>
  );
}

/** The items in `synths`, the same item counted once. */
function itemCounts(synths: readonly SynthUse[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const s of synths)
    if (s.kind === "item") counts.set(s.name, (counts.get(s.name) ?? 0) + s.count);
  return counts;
}

/**
 * A side weapon in one line: "2 × Heavy Hammer +5 (from Battle Wrench +4) ← Gunpowder ×15 · Durable",
 * with the weapons it is built up from, what it is filled with and the abilities it passes on.
 */
function SideWeapon({
  recipe,
  count = 1,
  abilities = [],
  prepared,
}: {
  recipe: Recipe;
  count?: number;
  abilities?: readonly string[];
  prepared?: boolean;
}) {
  const t = useTranslations();
  const last = recipe.stages[recipe.stages.length - 1];
  const via = recipe.stages.slice(0, -1);
  const items = itemCounts(recipe.stages.flatMap((st) => st.synths));
  return (
    <li>
      {count > 1 && `${t("plan.summary.count", { n: count })} `}
      <span className="font-medium">
        {weaponLink(last.weaponId)} +{last.levelTo}
      </span>
      {via.length > 0 && (
        <span className="text-muted-foreground">
          {" "}
          ({t("compare.steps.from")}{" "}
          {via.map((st, i) => (
            <Fragment key={i}>
              {i > 0 && " → "}
              {weaponLink(st.weaponId)} +{st.levelTo}
            </Fragment>
          ))}
          )
        </span>
      )}
      {" ← "}
      {items.size ? (
        <Counts counts={items} />
      ) : (
        <span className="text-muted-foreground">{t("compare.steps.noItems")}</span>
      )}
      {abilities.length > 0 && (
        <span className="font-semibold">
          {" · "}
          {abilities.map((a, i) => (
            <Fragment key={a}>
              {i > 0 && ", "}
              <Ref href={dbHref("ability", a)}>{t(`ability.${a as AbilityId}` as const)}</Ref>
            </Fragment>
          ))}
        </span>
      )}
      {prepared && <span className="text-muted-foreground"> · {t("compare.steps.prepared")}</span>}
    </li>
  );
}

/** One step of a plan: what it works on, what it costs and what it synths. */
function StepLines({ step, derived }: { step: Step; derived: DerivedBuild }) {
  const t = useTranslations();
  const d = derived.steps.get(step.id);
  const where = (
    <span className="text-muted-foreground text-xs"> · {momentText(t, stepMoment(step))}</span>
  );
  const cost = d && (d.cost.abs > 0 || d.cost.gilda > 0) && (
    <span className="text-muted-foreground">
      {" · "}
      {t("planner.totalAbs", { n: num(d.cost.abs) })} ·{" "}
      {t("planner.totalGilda", { n: num(d.cost.gilda) })}
    </span>
  );
  if (step.buildUp)
    return (
      <div className="flex items-start gap-1.5 font-semibold">
        <ArrowBigUpDashIcon
          className="text-muted-foreground mt-0.5 size-4 shrink-0"
          aria-label={t("compare.buildUp")}
        />
        <span>
          {d?.fromWeaponId && <>{weaponLink(d.fromWeaponId)} → </>}
          {weaponLink(step.buildUp.weaponId)}
          {where}
        </span>
      </div>
    );
  if (step.prepare)
    return (
      <div className="flex flex-col gap-0.5">
        <span className="flex items-start gap-1.5">
          <PackageIcon className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-semibold">{t("compare.steps.prepare")}</span>
            {cost}
            {where}
          </span>
        </span>
        <ul className="ml-5.5 flex list-disc flex-col gap-0.5 pl-3">
          {step.prepare.recipes.map((r, i) => (
            <SideWeapon key={i} recipe={r} />
          ))}
        </ul>
      </div>
    );
  const b = step.build!;
  const spheres = d?.spheres ?? [];
  const groups = groupSynths(b);
  const loose = itemCounts(b.synths);
  return (
    <div className="flex flex-col gap-0.5">
      <span>
        <span className="font-semibold">
          {t("compare.steps.work", { weapon: getWeapon(b.weaponId).name, level: b.levelTo })}
        </span>
        {cost}
        {where}
      </span>
      {d && (
        <span className="text-muted-foreground flex items-center gap-1 text-xs">
          {t("compare.steps.after", { at: d.stats.at, level: d.level })}
          <GrindLink step={step} weaponId={b.weaponId} stats={d.stats} />
        </span>
      )}
      {(groups.some((g) => g.kind === "sphere") || loose.size > 0) && (
        <ul className="flex list-disc flex-col gap-0.5 pl-4">
          {groups.map((g) =>
            g.kind === "sphere" ? (
              <SideWeapon
                key={g.first}
                recipe={g.recipe}
                count={g.count}
                abilities={spheres[g.first]?.abilities}
                prepared={g.prepared}
              />
            ) : null,
          )}
          {loose.size > 0 && (
            <li>
              <span className="text-muted-foreground">{t("compare.steps.loose")} </span>
              <Counts counts={loose} />
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

const isPlanStep = (s: Step) => !!(s.build || s.buildUp || s.prepare);

/**
 * The plans' steps side by side, a row per chapter and a column per plan: each work step's weapon,
 * level, cost and Attack after it, the side weapons it synths (with what fills them and the
 * abilities they pass on) and the items synthed straight on; build-ups and side weapons made ahead.
 */
export function CompareSteps({
  plans,
  chapterIds,
  chapterName,
  heading,
}: {
  plans: DetailedPlan[];
  chapterIds: (string | undefined)[];
  chapterName: (id: string | undefined) => ReactNode;
  heading: string;
}) {
  const t = useTranslations();
  return (
    <section
      aria-labelledby="compare-steps"
      className="bg-card flex flex-col gap-3 rounded-lg border-2 p-3"
    >
      <h2 id="compare-steps" className={heading}>
        {t("compare.steps")}
      </h2>
      <p className="text-muted-foreground text-xs">{t("compare.steps.intro")}</p>
      <div className="overflow-x-auto">
        <table className="text-sm tabular-nums">
          <thead>
            <tr className="align-bottom">
              <th className="bg-card sticky left-0" />
              {plans.map(({ guide: g }) => (
                <th key={g.id} scope="col" className="min-w-72 pr-4 pb-2 text-left font-semibold">
                  {g.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {chapterIds.map((id) => (
              <tr key={id ?? "anytime"} className="border-t align-top">
                <th
                  scope="row"
                  className="bg-card sticky left-0 py-2 pr-3 text-left text-xs font-medium whitespace-nowrap"
                >
                  {chapterName(id)}
                </th>
                {plans.map(({ guide, derived }) => {
                  const steps = guide.steps.filter((s) => isPlanStep(s) && s.chapterId === id);
                  return (
                    <td key={guide.id} className="min-w-72 py-2 pr-4">
                      {steps.length ? (
                        <ol className="flex flex-col gap-2.5">
                          {steps.map((s) => (
                            <li key={s.id}>
                              <StepLines step={s} derived={derived} />
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <span className="text-muted-foreground">–</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
