import { STAT_KEYS, type AbilityId, type Stats } from "@/lib/weapons/schemas";
import { buildUpBonus } from "@/lib/weapons/mechanics";
import { recipeItems, stageItems, stepItems } from "@/lib/guide/build-items";
import { useTranslations, type Translate } from "@/i18n";
import type { DerivedStep } from "@/lib/guide/derive";
import type { Step } from "@/lib/guide/types";
import { chapterById, sectionById } from "@/lib/gamedata/checklist/data";
import { floorReached, stepMoment, type Moment } from "@/lib/guide/view/moment";
import { grindHref } from "@/lib/weapons/grind-link";
import { withBase } from "@/lib/app/base";
import { buttonVariants } from "@/components/ui/button";
import { PickaxeIcon } from "lucide-react";
import {
  getWeapon,
  itemAvailability,
  supportAllyByType,
  synthSourceByName,
} from "@/lib/planner/inputs/sources";
import { simulateRecipe } from "@/lib/planner/simulate";
import { addShoppingGoal, setSynthChecked } from "@/lib/state/store";
import { levelTick, partTicks, synthLines, synthTicks } from "@/lib/guide/synths";
import { stepTickId, type TickOwner } from "@/lib/guide/types";
import { useChecks } from "@/lib/state/use-app-store";
import { Checkbox } from "@/components/ui/checkbox";
import { AddToListButton } from "@/components/shopping/AddToListButton";
import { enemyFirstSection } from "@/lib/planner/story/timeline";
import { Fragment, type ReactNode } from "react";
import { cn } from "cn";
import { Ref } from "@/components/db/kit";
import { chapterHref, dbHref, type DbKind } from "@/lib/db/routes";
import { names } from "@/lib/gamedata";
import type { Acquire, Recipe, SynthUse } from "@/lib/planner/types";
import { num } from "@/lib/app/format";
import { useCompactSteps } from "./compact";

const name = (id: string) => getWeapon(id).name;

// Plans name items and enemies, not their ids: the page of each is found by its name.
const idByName = (of: Record<string, string>) =>
  new Map(Object.entries(of).map(([id, n]) => [n, id]));
export const itemIdByName = idByName(names.items);
const enemyIdByName = idByName(names.enemies);
const shopIdByName = idByName(names.shops);

/** Stands in for a name while a sentence is worded, so that the name can be put in as a link. */
const SLOT = "\u0000";
/** A worded sentence with a link where its `SLOT` is. */
function fill(text: string, link: ReactNode): ReactNode {
  const [before, after = ""] = text.split(SLOT);
  return (
    <>
      {before}
      {link}
      {after}
    </>
  );
}
/** "128 ABS", "940 gilda" or "688 ABS and 940 gilda"; nothing when both are 0. */
function costText(t: Translate, abs: number, gilda: number): string | undefined {
  if (abs > 0 && gilda > 0) return t("planner.step.costBoth", { abs: num(abs), gilda: num(gilda) });
  if (abs > 0) return t("planner.totalAbs", { n: num(abs) });
  if (gilda > 0) return t("planner.totalGilda", { n: num(gilda) });
  return undefined;
}
/** A sub-step's cost after its line, muted: " · 688 ABS and 940 gilda". */
function Cost({ abs = 0, gilda = 0, suffix }: { abs?: number; gilda?: number; suffix?: string }) {
  const t = useTranslations();
  const text = costText(t, abs, gilda);
  if (!text) return null;
  return (
    <span className="text-muted-foreground text-xs"> · {suffix ? `${text} ${suffix}` : text}</span>
  );
}
/** The gilda of buying `synths`' items (those found cost nothing). */
function itemsGilda(synths: readonly SynthUse[]): number {
  let gilda = 0;
  for (const x of synths)
    if (x.kind === "item" && !x.found)
      gilda += (synthSourceByName.get(x.name)?.price ?? 0) * x.count;
  return gilda;
}

/** A weapon's name as a link to its page. */
const weaponLink = (id: string) => <Ref href={dbHref("weapon", id)}>{name(id)}</Ref>;
/** A section's name as a link to its floor's page, or to its chapter. */
const sectionLink = (s: { id: string; kind: string; chapterId: string; title: string }) => (
  <Ref href={s.kind === "story" ? chapterHref(s.chapterId) : dbHref("floor", s.id)}>{s.title}</Ref>
);

/** A name as a link to the thing's page, or as it is when it has none. */
export function Named({ kind, id, children }: { kind: DbKind; id?: string; children: string }) {
  return id ? <Ref href={dbHref(kind, id)}>{children}</Ref> : <>{children}</>;
}

export function acquireText(t: Translate, a: Acquire) {
  if (a.kind === "shop") return t("planner.acquire.shop", { shop: a.shop, price: a.price });
  if (a.kind === "invent") return t("planner.acquire.invent", { gilda: a.gilda });
  return t("planner.acquire.have");
}

/** An ability's name as a link to its page. */
function AbilityLink({ id }: { id: string }) {
  const t = useTranslations();
  return <Ref href={dbHref("ability", id)}>{t(`ability.${id as AbilityId}` as const)}</Ref>;
}

/** A compact amount | item table, most first. */
function ItemTable({
  items,
  className,
}: {
  items: Iterable<[string, number]>;
  className?: string;
}) {
  const t = useTranslations();
  const rows = [...items].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return (
    <table className={cn("text-xs tabular-nums", className)}>
      <thead className="sr-only">
        <tr>
          <th>{t("planner.step.amount")}</th>
          <th>{t("planner.step.itemName")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([n, c]) => (
          <tr key={n}>
            <td className="pr-2 text-right font-semibold">{c}×</td>
            <td>
              <Named kind="item" id={itemIdByName.get(n)}>
                {n}
              </Named>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RecipeView({ recipe, spBonus = 1 }: { recipe: Recipe; spBonus?: number }) {
  const t = useTranslations();
  // SP per stage: what its items use, out of what the weapon has after levelling.
  const log = simulateRecipe(recipe, { spBonus }).log;
  const snaps = log.filter((l) => l.type === "state" && l.depth === 1);
  // What each stage costs: its levelling's ABS and its items' gilda (the log's entries up to the
  // stage's state).
  const stageCost: { abs: number; gilda: number }[] = [];
  let open = { abs: 0, gilda: 0 };
  for (const l of log) {
    if (l.depth !== 1) continue;
    if (l.type === "level") open.abs += l.abs;
    else if (l.type === "item") open.gilda += l.gilda;
    else if (l.type === "state") {
      stageCost.push(open);
      open = { abs: 0, gilda: 0 };
    }
  }
  return (
    <ol className="text-muted-foreground mt-1 flex list-decimal flex-col gap-1 pl-5 text-xs">
      <li>
        {fill(t("planner.step.acquire", { weapon: SLOT }), weaponLink(recipe.stages[0].weaponId))}:{" "}
        {recipe.acquire.kind === "shop"
          ? fill(
              t("planner.acquire.shop", { shop: SLOT, price: recipe.acquire.price }),
              <Named kind="shop" id={shopIdByName.get(recipe.acquire.shop)}>
                {recipe.acquire.shop}
              </Named>,
            )
          : acquireText(t, recipe.acquire)}
      </li>
      {recipe.stages.map((s, i) => {
        const used = s.synths.reduce((n, x) => n + (x.kind === "item" ? x.count : 0), 0);
        const snap = snaps[i];
        const left = snap?.type === "state" ? snap.sp : undefined;
        return (
          <li key={i}>
            <Named kind="weapon" id={s.weaponId}>
              {name(s.weaponId)}
            </Named>{" "}
            {left !== undefined && (
              <span className="tabular-nums">
                ({t("planner.step.spUsed", { used, total: left + used })}){" "}
              </span>
            )}
            +{s.levelTo}
            <Cost abs={stageCost[i]?.abs} gilda={stageCost[i]?.gilda} />
            {s.synths.length > 0 && (
              <ItemTable
                className="text-foreground my-0.5"
                items={s.synths.reduce((m, x) => {
                  const key = x.kind === "item" ? x.name : t("planner.step.aSphere");
                  return m.set(key, (m.get(key) ?? 0) + (x.kind === "item" ? x.count : 1));
                }, new Map<string, number>())}
              />
            )}
            {i < recipe.stages.length - 1 && (
              <span className="block">
                →{" "}
                {fill(
                  t("planner.step.buildup", { weapon: SLOT }),
                  weaponLink(recipe.stages[i + 1].weaponId),
                )}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Every item a step needs, spheres included, in an accordion. */
function AllItems({ items }: { items: Map<string, number> }) {
  const t = useTranslations();
  return (
    <details>
      <summary className="text-muted-foreground cursor-pointer py-1 text-xs">
        {t("planner.step.allItems")}
      </summary>
      <ItemTable items={items} className="mt-1" />
    </details>
  );
}

/** One weapon-build stage: what to do and what the weapon looks like afterwards (derived by the simulator). */
export function BuildStepBody({
  step,
  derived,
  spBonus = 1,
  tickOwner,
}: {
  step: Step;
  derived?: DerivedStep;
  /** The guide the step is followed in: its synths can then be ticked one by one. */
  tickOwner?: TickOwner;
  /** The guide's support-ally setting (for the SP of the spheres' side weapons). */
  spBonus?: number;
}) {
  const t = useTranslations();
  if (step.buildUp) return <BuildUpBody step={step} derived={derived} />;
  if (step.prepare) return <PrepareBody step={step} derived={derived} spBonus={spBonus} />;
  const stage = step.build;
  if (!stage) return null;
  const lines = synthLines(stage);
  // On the timeline nothing is said twice: the line says what the step costs, the step's one
  // button lists its materials, the stage's stats are those after its last synth, and with one
  // synth its items are the step's.
  const compact = useCompactSteps();
  const oneLine = compact && lines.length <= 1;
  const last = (r: Recipe) => r.stages[r.stages.length - 1];
  const spheres = lines.filter((g) => g.kind === "sphere");
  const weapon = getWeapon(stage.weaponId);
  const next = derived?.nextWeaponId ? getWeapon(derived.nextWeaponId) : undefined;
  const ticks = tickOwner ? synthTicks(tickOwner, step.id, stage) : [];
  const levelTickId = tickOwner ? levelTick(tickOwner, step.id, stage) : undefined;
  // Every part ticked on its own: the step is done when they all are.
  const parts = tickOwner ? partTicks(tickOwner, step.id, stage) : [];
  // What each line of spheres costs to make (side weapons made ahead were paid for then), and what
  // the levelling costs: the step's ABS less its spheres'.
  const sphereCost = (g: (typeof spheres)[number]) => {
    if (g.prepared) return undefined;
    const c = simulateRecipe(g.recipe, { spBonus }).cost;
    return { abs: c.abs * g.count, gilda: c.gilda * g.count };
  };
  const levelAbs =
    derived &&
    Math.max(0, derived.cost.abs - spheres.reduce((n, g) => n + (sphereCost(g)?.abs ?? 0), 0));
  // The weapon right after a line of synths (`last`: its last synth's position).
  // The weapon after a line of synths (from its first to its last synth, by position), with what
  // the line added.
  const statsAfter = (at: number[], passed: string[] = []) => {
    if (compact && at.includes(stage.synths.length - 1)) return null;
    const made = (derived?.synths ?? []).filter((a) => at.includes(a.at));
    const first = made[0];
    const after = made.at(-1);
    // What the line carries in all: what its synths would add were no stat at its maximum.
    const carried: Partial<Stats> = {};
    for (const m of made)
      for (const [k, v] of Object.entries(m.carried) as [keyof typeof carried, number][])
        carried[k] = (carried[k] ?? 0) + v;
    return (
      after && (
        <StatsPanel
          step={step}
          when="synth"
          weapon={weapon}
          sp={after.sp}
          stats={after.stats}
          abilities={after.abilities}
          requirements={derived?.requirements}
          before={first?.before}
          carried={carried}
          passed={passed}
        />
      )
    );
  };
  const tick = (id: string | undefined, label: string, body: ReactNode) =>
    id ? (
      <SynthTick
        stepTick={stepTickId(tickOwner!, step.id)}
        synthTick={id}
        synths={parts}
        label={label}
      >
        {body}
      </SynthTick>
    ) : (
      body
    );
  const sphereLine = (g: (typeof spheres)[number], tickId: string | undefined) => {
    const passed = derived?.spheres[g.first];
    const sphereText = (weapon: string) =>
      t(g.count > 1 ? "planner.step.sphereCount" : "planner.step.sphere", {
        count: g.count,
        weapon,
        level: last(g.recipe).levelTo,
        sp: last(g.recipe).levelTo,
      });
    return (
      <>
        {tick(
          tickId,
          sphereText(name(last(g.recipe).weaponId)),
          <div>
            <p>
              {fill(sphereText(SLOT), weaponLink(last(g.recipe).weaponId))}
              <Cost
                abs={sphereCost(g)?.abs}
                gilda={sphereCost(g)?.gilda}
                suffix={t(g.count > 1 ? "planner.step.toMakeAll" : "planner.step.toMake")}
              />
              {g.prepared ? (
                <span className="text-muted-foreground text-xs">
                  {" "}
                  · {t(g.itemsHere ? "planner.step.levelledEarlier" : "planner.step.prepared")}
                </span>
              ) : (
                <AllyNote
                  weaponIds={g.recipe.stages
                    .filter((st) => st.levelTo > 0)
                    .map((st) => st.weaponId)}
                />
              )}
              {compact && !oneLine && (
                <LineToList
                  name={sphereText(name(last(g.recipe).weaponId))}
                  items={[
                    ...(g.prepared
                      ? g.itemsHere
                        ? stageItems(last(g.recipe))
                        : []
                      : recipeItems(g.recipe)),
                  ].map(([n, qty]) => [n, qty * g.count])}
                />
              )}
            </p>
            {g.itemsHere && (
              <p>
                <Cost
                  gilda={itemsGilda(last(g.recipe).synths) * g.count}
                  suffix={t("planner.step.forItems")}
                />
              </p>
            )}
            {g.itemsHere && (
              <ItemTable
                className="my-0.5 text-xs"
                items={[...stageItems(last(g.recipe))].map(([name, n]) => [name, n * g.count])}
              />
            )}
            {!g.prepared && (
              <>
                {/* On the timeline the step is already opened to be done: its recipe is shown. */}
                {compact ? (
                  <RecipeView recipe={g.recipe} spBonus={spBonus} />
                ) : (
                  <details>
                    <summary className="text-muted-foreground cursor-pointer py-1 text-xs">
                      {t("planner.step.prepare")}
                    </summary>
                    <RecipeView recipe={g.recipe} spBonus={spBonus} />
                  </details>
                )}
                {!compact && <SphereMaterials recipe={g.recipe} count={g.count} />}
              </>
            )}
            {statsAfter(g.at, passed?.abilities)}
          </div>,
        )}
      </>
    );
  };
  return (
    <WithStats
      stats={
        derived && (
          <StatsPanel
            step={step}
            when="stage"
            weapon={weapon}
            level={derived.level}
            sp={derived.sp}
            stats={derived.stats}
            abilities={derived.abilities}
            requirements={derived.requirements}
            before={derived.start}
            carried={derived.start && stageAdds(derived.start, derived)}
            passed={derived.spheres.flatMap((s) => s.abilities)}
          />
        )
      }
    >
      <When step={step} />
      {stage.levelTo > 0 &&
        tick(
          levelTickId,
          t("planner.step.levelOnly", { weapon: weapon.name, to: stage.levelTo }),
          <p>
            {fill(
              t("planner.step.levelOnly", { weapon: SLOT, to: stage.levelTo }),
              weaponLink(stage.weaponId),
            )}
            <Cost abs={levelAbs} />
            <AllyNote weaponIds={[stage.weaponId]} />
          </p>,
        )}
      {lines.map((line, i) => {
        if (line.kind !== "items") return <Fragment key={i}>{sphereLine(line, ticks[i])}</Fragment>;
        const items = line.items;
        return (
          <Fragment key={i}>
            {tick(
              ticks[i],
              t("planner.step.items", {
                weapon: weapon.name,
                sp: items.reduce((n, g) => n + g.count, 0),
              }).replace(/:$/, ""),
              <div>
                <p>
                  {fill(
                    t("planner.step.items", {
                      weapon: SLOT,
                      sp: items.reduce((n, g) => n + g.count, 0),
                    }).replace(/:$/, ""),
                    weaponLink(stage.weaponId),
                  )}
                  <Cost
                    gilda={itemsGilda(items.flatMap((g) => g.at.map((a) => stage.synths[a])))}
                  />
                  :
                  {compact && !oneLine && (
                    <LineToList
                      name={t("planner.step.items", {
                        weapon: weapon.name,
                        sp: items.reduce((n, g) => n + g.count, 0),
                      }).replace(/:$/, "")}
                      items={items.map((g) => [g.name, g.count])}
                    />
                  )}
                </p>
                <ul
                  className="mt-0.5 grid grid-cols-[auto_1fr] gap-x-2 text-xs tabular-nums"
                  aria-label={t("planner.step.synths")}
                >
                  {items.map((g, i) => {
                    const found = itemAvailability(g.name).kind === "found";
                    return (
                      <li key={i} className="contents">
                        <span className="text-right font-semibold">{g.count}×</span>
                        <span>
                          <Named kind="item" id={itemIdByName.get(g.name)}>
                            {g.name}
                          </Named>
                          {found && (
                            <span className="text-muted-foreground"> · {t("items.foundOnly")}</span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                {!compact && (
                  <div className="mt-1">
                    <AddToListButton
                      label={t("shopping.addStepItems")}
                      onAdd={() => {
                        for (const g of items)
                          addShoppingGoal({ kind: "item", name: g.name, qty: g.count });
                      }}
                    />
                  </div>
                )}
                {statsAfter(line.at)}
              </div>,
            )}
          </Fragment>
        );
      })}
      {stageItems(stage).size > 0 && !oneLine && <AllItems items={stageItems(stage)} />}
      {derived && (
        <>
          {/* On the timeline the level and SP after the stage lead the folded stats' line. */}
          {!compact && (
            <p className="text-muted-foreground text-xs">
              {`${t("planner.step.cost", {
                abs: num(derived.cost.abs),
                gilda: num(derived.cost.gilda),
              })} · `}
              {t("planner.after", { level: derived.level, sp: derived.sp })}
            </p>
          )}
          {next && (
            <p className="font-medium">
              {fill(t("planner.step.buildup", { weapon: SLOT }), weaponLink(next.id))}
            </p>
          )}
          {next && <KillList weapon={next} />}
          {derived.errors.length > 0 && (
            <div className="text-destructive text-xs">
              <p className="font-medium">{t("step.problems")}</p>
              <ul className="list-disc pl-5">
                {derived.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </WithStats>
  );
}

/**
 * What a stage adds to its weapon: the levelling (from the stage's start to its first synth, or to
 * its end) and all that its synths pass on, in full even where a stat at its maximum takes less.
 */
function stageAdds(start: { stats: Stats }, derived: DerivedStep): Partial<Stats> {
  const levelled = derived.synths[0]?.before ?? { stats: derived.stats };
  const adds: Partial<Stats> = {};
  for (const k of STAT_KEYS) adds[k] = levelled.stats[k] - start.stats[k];
  for (const m of derived.synths)
    for (const [k, v] of Object.entries(m.carried) as [keyof typeof adds, number][])
      adds[k] = (adds[k] ?? 0) + v;
  return adds;
}

/**
 * A step's body with the weapon's stats beside it on a wide card, and after it on a narrow one.
 * The card's own width decides (a container query), not the screen's.
 */
function WithStats({ stats, children }: { stats: ReactNode; children: ReactNode }) {
  // On the timeline the stats come last, folded away.
  if (useCompactSteps())
    return (
      <div className="flex flex-col gap-2 text-sm">
        {children}
        {stats}
      </div>
    );
  if (!stats) return <div className="flex flex-col gap-2 text-sm">{children}</div>;
  return (
    <div className="@container">
      <div className="grid gap-x-5 gap-y-2 text-sm @xl:grid-cols-[minmax(0,1fr)_minmax(0,19rem)]">
        <div className="flex min-w-0 flex-col gap-2">{children}</div>
        <div className="min-w-0 @xl:border-l @xl:pl-5">{stats}</div>
      </div>
    </div>
  );
}

const STATS_TEXT = {
  stage: {
    summary: "planner.step.stats",
    legend: "planner.step.statsLegend",
    legendNeeds: "planner.step.statsLegendNeeds",
  },
  synth: {
    summary: "planner.step.statsSynth",
    legend: "planner.step.statsSynthLegend",
    legendNeeds: "planner.step.statsSynthLegendNeeds",
  },
  buildUp: {
    summary: "planner.step.statsBuildUp",
    legend: "planner.step.statsBuildUpLegend",
    legendNeeds: "planner.step.statsBuildUpLegendNeeds",
  },
} as const;

/**
 * The weapon's stats against its maximum, with what the next weapon needs marked, and its
 * abilities, in an accordion: after a stage, after one synth, or at a build-up.
 */
function StatsPanel({
  step,
  when,
  weapon,
  level,
  sp,
  stats,
  abilities,
  requirements,
  before,
  carried = {},
  passed = [],
  bonus = {},
}: {
  /** The step it belongs to: where in the story the weapon is, for Where to grind. */
  step: Step;
  when: keyof typeof STATS_TEXT;
  weapon: ReturnType<typeof getWeapon>;
  /** After a stage: the weapon's level then (it leads the folded line on the timeline). */
  level?: number;
  /** SP the weapon has left to synth with. */
  sp: number;
  /** Its stats, durability after Attack as in the game (no build-up requires it). */
  stats: Stats;
  abilities: string[];
  requirements?: Stats;
  /** After a synth: the weapon before it, so what it added shows (in blue). */
  before?: { stats: Stats };
  /** After a synth: what it carries, shown in full even where a stat at its maximum took less. */
  carried?: Partial<Stats>;
  /** Abilities the synth passed on, marked in the list. */
  passed?: string[];
  /** At a build-up: what building up adds to each stat (`buildUpBonus`). */
  bonus?: Partial<Stats>;
}) {
  const t = useTranslations();
  const compact = useCompactSteps();
  const body = (
    <>
      <p className="text-muted-foreground mt-1 text-[0.7rem]">
        {t(requirements ? STATS_TEXT[when].legendNeeds : STATS_TEXT[when].legend)}
      </p>
      <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
        {STAT_KEYS.filter((k) => stats[k] !== undefined)
          .map((k) => ({
            key: k as string,
            label: t(`stat.${k}` as const),
            value: stats[k],
            from: before?.stats[k] ?? stats[k],
            carries: carried[k] ?? 0,
            of: weapon.maxStats[k],
            need: requirements?.[k] ?? 0,
            adds: bonus[k] ?? 0,
          }))
          .map(({ key, label, value, from, carries, of, need, adds }) => {
            const max = of || 1;
            const share = (n: number) => Math.min(100, (100 * n) / max);
            const pct = (n: number) => `${share(n)}%`;
            const gain = value - from;
            return (
              <div
                key={key}
                className={cn("flex flex-col gap-0.5", need > value && "text-destructive")}
              >
                {/* With what was added (`before`), the numbers get a line of their own under the
                  label, in every cell alike; otherwise they share the label's. */}
                <span
                  className={cn(
                    "flex justify-between gap-x-1",
                    before ? "flex-col" : "items-baseline",
                  )}
                >
                  <span className="truncate">{label}</span>
                  <span className="self-end whitespace-nowrap tabular-nums">
                    {/* After a synth: before, what it carries, and what the stat is now. */}
                    {carries !== 0 && (
                      <>
                        <span className="text-muted-foreground">{from} </span>
                        <span className="text-gain font-semibold">
                          {carries > 0 ? `+${carries}` : `−${-carries}`}
                        </span>
                        <span className="text-muted-foreground"> → </span>
                      </>
                    )}
                    <span className="font-semibold">{value}</span>
                    <span className="text-muted-foreground"> / {of}</span>
                  </span>
                </span>
                {/* The bar fills to the stat, what the synth added in blue; a tick marks what the
                  next weapon needs. */}
                <span aria-hidden className="bg-muted relative h-1 rounded-full">
                  <span className="absolute inset-0 overflow-hidden rounded-full">
                    <span
                      className="bg-primary absolute inset-y-0 left-0"
                      style={{ width: pct(from) }}
                    />
                    {gain > 0 && (
                      <span
                        className="bg-gain absolute inset-y-0"
                        style={{ left: pct(from), width: `${share(value) - share(from)}%` }}
                      />
                    )}
                  </span>
                  {need > 0 && (
                    <span
                      className="bg-foreground absolute -top-0.5 h-2 w-0.5 -translate-x-1/2"
                      style={{ left: pct(need) }}
                    />
                  )}
                </span>
                {(need > 0 || adds > 0) && (
                  <span className="text-muted-foreground text-[0.7rem] tabular-nums">
                    {need > 0 && t("planner.step.needs", { n: need })}
                    {need > 0 && adds > 0 && " · "}
                    {adds > 0 && (
                      <span className="text-gain">
                        {t("planner.step.buildUpBonus", { n: adds })}
                      </span>
                    )}
                  </span>
                )}
              </div>
            );
          })}
      </div>
      <p className="mt-1.5 text-xs">
        <span className="text-muted-foreground">{t("planner.step.spLeft")}: </span>
        <span className="font-semibold tabular-nums">{sp}</span>
      </p>
      <p className="mt-0.5 text-xs">
        <span className="text-muted-foreground">{t("planner.abilities")}: </span>
        {abilities.length > 0
          ? abilities.map((a, i) => (
              <Fragment key={a}>
                {i > 0 && ", "}
                {passed.includes(a) ? (
                  <span className="text-gain font-semibold">
                    <AbilityLink id={a} />
                  </span>
                ) : (
                  <AbilityLink id={a} />
                )}
              </Fragment>
            ))
          : t("planner.step.noAbilities")}
      </p>
    </>
  );
  // After one synth it is one look among several, folded away; a stage's or a build-up's is the
  // step's own and always shown (but on the timeline, where every look is folded).
  // Where to grind with the weapon as it is here, from the step's place in the story.
  const grind = (
    <a
      href={withBase(grindHref(weapon.id, stats, floorReached(step)))}
      aria-label={t("grind.fromStats", { weapon: weapon.name })}
      title={t("grind.fromStats", { weapon: weapon.name })}
      className={cn(
        buttonVariants({ variant: "ghost", size: "icon-xs" }),
        "text-muted-foreground shrink-0",
      )}
    >
      <PickaxeIcon aria-hidden />
    </a>
  );
  if (when !== "synth" && !compact)
    return (
      <section>
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-muted-foreground py-1 text-xs">{t(STATS_TEXT[when].summary)}</h4>
          {grind}
        </div>
        {body}
      </section>
    );
  // On the timeline the folded stats say themselves in one line: Attack against its maximum, the
  // other stats the weapon has, and its SP; a stat short of what the next weapon needs in red.
  const line = compact && (
    <span className="tabular-nums">
      {level !== undefined && `${t("planner.afterLevel", { level })} · `}
      {STAT_KEYS.filter((k) => k === "at" || stats[k] > 0).map((k, i) => (
        <Fragment key={k}>
          {i > 0 && " · "}
          <span className={cn((requirements?.[k] ?? 0) > stats[k] && "text-destructive")}>
            {k === "at"
              ? `${t("stat.at")} ${stats[k]}/${weapon.maxStats[k]}`
              : `${t(`stat.short.${k}` as const)} ${stats[k]}`}
          </span>
        </Fragment>
      ))}
      {` · ${t("planner.step.spLeftShort", { n: sp })}`}
    </span>
  );
  // The button sits beside the folded line, outside it, so that pressing it never folds or
  // unfolds the stats.
  return (
    <div className="relative">
      <details>
        <summary
          className="text-muted-foreground cursor-pointer py-1 pr-8 text-xs"
          title={line ? t(STATS_TEXT[when].summary) : undefined}
        >
          {line || t(STATS_TEXT[when].summary)}
        </summary>
        {body}
      </details>
      <div className="absolute top-0 right-0">{grind}</div>
    </div>
  );
}

/** A prepare step: side weapons levelled (and filled) now, kept for a later step's spheres. */
function PrepareBody({
  step,
  derived,
  spBonus,
}: {
  step: Step;
  derived?: DerivedStep;
  spBonus: number;
}) {
  const t = useTranslations();
  const prep = step.prepare!;
  const groups: { recipe: Recipe; count: number }[] = [];
  for (const r of prep.recipes) {
    const same = groups.find((g) => JSON.stringify(g.recipe) === JSON.stringify(r));
    if (same) same.count++;
    else groups.push({ recipe: r, count: 1 });
  }
  const items = stepItems(step);
  const compact = useCompactSteps();
  const oneGroup = compact && groups.length <= 1;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <When step={step} />
      <p className="text-muted-foreground text-xs">
        {fill(t("planner.step.prepareFor", { weapon: SLOT }), weaponLink(prep.weaponId))}
      </p>
      {groups.map((g, i) => {
        const last = g.recipe.stages[g.recipe.stages.length - 1];
        return (
          <div key={i}>
            <p>
              {fill(
                t(g.count > 1 ? "planner.step.makeCount" : "planner.step.make", {
                  count: g.count,
                  weapon: SLOT,
                  level: last.levelTo,
                }),
                weaponLink(last.weaponId),
              )}
              <Cost
                abs={simulateRecipe(g.recipe, { spBonus }).cost.abs * g.count}
                gilda={simulateRecipe(g.recipe, { spBonus }).cost.gilda * g.count}
                suffix={t(g.count > 1 ? "planner.step.toMakeAll" : "planner.step.toMake")}
              />
              <AllyNote
                weaponIds={g.recipe.stages.filter((st) => st.levelTo > 0).map((st) => st.weaponId)}
              />
            </p>
            <RecipeView recipe={g.recipe} spBonus={spBonus} />
            {!compact && <SphereMaterials recipe={g.recipe} count={g.count} />}
          </div>
        );
      })}
      {items.size > 0 && !oneGroup && <AllItems items={items} />}
      {derived && !compact && (
        <p className="text-muted-foreground text-xs">
          {t("planner.step.cost", {
            abs: num(derived.cost.abs),
            gilda: num(derived.cost.gilda),
          })}
        </p>
      )}
      {derived && derived.errors.length > 0 && (
        <div className="text-destructive text-xs">
          <p className="font-medium">{t("step.problems")}</p>
          <ul className="list-disc pl-5">
            {derived.errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** A step's moment in a few words, after its chapter: "after the beginning", "after floor X". */
export function momentText(t: Translate, m: Moment): string {
  if (m.kind === "begin") return t("step.at.begin");
  if (m.kind === "end") return t("step.at.end");
  return t(`step.at.${m.kind}` as const, { section: m.section.title });
}

/**
 * When to do a step: after the beginning of its chapter, after a floor, a boss fight or a story
 * beat, or before the end of its chapter (`stepMoment`).
 */
function When({ step }: { step: Step }) {
  const t = useTranslations();
  const compact = useCompactSteps();
  const chapter = step.chapterId ? chapterById.get(step.chapterId) : undefined;
  // (On the timeline, the step's place says when.)
  if (chapter?.phase !== "main" || compact) return null;
  const n = chapter.number;
  const m = stepMoment(step);
  return (
    <p className="text-muted-foreground text-xs font-medium">
      {m.kind === "begin"
        ? t("planner.step.whenChapter", { n })
        : m.kind === "end"
          ? t("planner.step.whenEnd", { n })
          : fill(t(WHEN_KEY[m.kind], { section: SLOT, n }), sectionLink(m.section))}
    </p>
  );
}

const WHEN_KEY = {
  floor: "planner.step.whenFloor",
  boss: "planner.step.whenBoss",
  story: "planner.step.when",
} as const;

/** The enemies a weapon needs defeated before building up into it, with where each is first met. */
function KillList({ weapon }: { weapon: ReturnType<typeof getWeapon> }) {
  const t = useTranslations();
  if (!weapon.requiresKills.length) return null;
  const next = weapon;
  return (
    <div className="text-xs">
      <p>{fill(t("planner.step.kills", { weapon: SLOT }), weaponLink(next.id))}</p>
      <ul className="list-disc pl-5" aria-label={t("planner.step.kills", { weapon: next.name })}>
        {next.requiresKills.map((enemy) => {
          const met = enemyFirstSection(enemy);
          const where = met ? sectionById.get(met) : undefined;
          const ch = where ? chapterById.get(where.chapterId) : undefined;
          return (
            <li key={enemy}>
              <span className="font-medium">
                <Named kind="enemy" id={enemyIdByName.get(enemy)}>
                  {enemy}
                </Named>
              </span>
              {where && (
                <span className="text-muted-foreground">
                  {" "}
                  ·{" "}
                  {fill(
                    t("planner.step.metAt", { section: SLOT, n: ch?.number ?? where.chapterId }),
                    sectionLink(where),
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A build-up step: the requirements of the next weapon against the weapon's stats, and its kills. */
function BuildUpBody({ step, derived }: { step: Step; derived?: DerivedStep }) {
  const t = useTranslations();
  const target = getWeapon(step.buildUp!.weaponId);
  const from = derived?.fromWeaponId ? getWeapon(derived.fromWeaponId) : undefined;
  // On the timeline the line's title names the weapon built up to.
  const compact = useCompactSteps();
  return (
    <WithStats
      stats={
        derived &&
        from && (
          <StatsPanel
            step={step}
            when="buildUp"
            weapon={from}
            sp={derived.sp}
            stats={derived.stats}
            abilities={derived.abilities}
            requirements={derived.requirements}
            bonus={Object.fromEntries(STAT_KEYS.map((k) => [k, buildUpBonus(target.baseStats[k])]))}
          />
        )
      }
    >
      <When step={step} />
      <div>
        {!compact && (
          <p className="font-medium">
            {fill(t("planner.step.buildup", { weapon: SLOT }), weaponLink(target.id))}
          </p>
        )}
        {from && derived && (
          <p className="text-muted-foreground text-xs">
            {fill(
              t("planner.step.buildUpFrom", { weapon: SLOT, level: derived.level }),
              weaponLink(from.id),
            )}
          </p>
        )}
      </div>
      <KillList weapon={target} />
      {derived && derived.errors.length > 0 && (
        <div className="text-destructive text-xs">
          <p className="font-medium">{t("step.problems")}</p>
          <ul className="list-disc pl-5">
            {derived.errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </div>
      )}
    </WithStats>
  );
}

/**
 * " · with Cedric": the support ally to have along while levelling these weapons (+1 SP per level),
 * for the weapon types that have one.
 */
function AllyNote({ weaponIds }: { weaponIds: string[] }) {
  const t = useTranslations();
  const allies = [
    ...new Map(
      weaponIds.flatMap((id) => {
        const ally = supportAllyByType.get(getWeapon(id).type);
        return ally ? [[ally.npcId, ally.name] as const] : [];
      }),
    ),
  ];
  if (!allies.length) return null;
  return (
    <span className="text-muted-foreground text-xs">
      {" "}
      ·{" "}
      {fill(
        t("planner.step.withAlly", { ally: SLOT }),
        allies.map(([id, ally], i) => (
          <Fragment key={id}>
            {i > 0 && ", "}
            <Ref href={dbHref("npc", id)}>{ally}</Ref>
          </Fragment>
        )),
      )}
    </span>
  );
}

/**
 * On the timeline, a cart icon at the end of one synth of a step of several: adds that synth's
 * materials to the shopping list as plain items (the step's own button adds the whole step).
 */
function LineToList({ name, items }: { name: string; items: [string, number][] }) {
  const t = useTranslations();
  if (!items.length) return null;
  return (
    <>
      {" "}
      <AddToListButton
        iconOnly
        label={t("shopping.addLineMaterials", { name })}
        onAdd={() => {
          for (const [item, qty] of items) addShoppingGoal({ kind: "item", name: item, qty });
        }}
      />
    </>
  );
}

/** Adds a sphere's materials (for all its copies) to the shopping list as plain items. */
function SphereMaterials({ recipe, count }: { recipe: Recipe; count: number }) {
  const t = useTranslations();
  const needs = recipeItems(recipe);
  if (!needs.size) return null;
  return (
    <div className="mt-1">
      <AddToListButton
        label={t(count > 1 ? "shopping.addSphereMaterialsAll" : "shopping.addSphereMaterials")}
        onAdd={() => {
          for (const [name, qty] of needs)
            addShoppingGoal({ kind: "item", name, qty: qty * count });
        }}
      />
    </div>
  );
}

/**
 * A synth of a work step with a tick of its own, for a step done in parts. It shows as done when the
 * step is (see `setSynthChecked`).
 */
function SynthTick({
  stepTick,
  synthTick,
  synths,
  label,
  children,
}: {
  stepTick: string;
  synthTick: string;
  synths: string[];
  label: string;
  children: ReactNode;
}) {
  const t = useTranslations();
  const checks = useChecks();
  const done = !!checks[synthTick] || !!checks[stepTick];
  return (
    <div className="flex items-start gap-2">
      <Checkbox
        className="mt-0.5"
        checked={done}
        onCheckedChange={(v) => setSynthChecked(stepTick, synthTick, synths, v === true)}
        aria-label={t("step.synthDone", { synth: label })}
      />
      <div className={cn("min-w-0 flex-1", done && "text-muted-foreground")}>{children}</div>
    </div>
  );
}
