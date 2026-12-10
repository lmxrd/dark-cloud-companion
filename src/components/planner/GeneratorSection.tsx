import { cn } from "cn";
import { stepNeedsItems } from "@/lib/guide/buildItems";
import { useEffect, useMemo, useState } from "react";
import { withBase } from "@/lib/base";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import { STAT_KEYS, type AbilityId, type Stats, type Weapon, type WeaponType } from "@/lib/schemas";
import { startToState } from "@/lib/guide/derive";
import { EDITOR_PATH, handOverDraft } from "@/lib/guide/draft";
import { planResultToGuide, stateToBuildStart } from "@/lib/guide/fromPlan";
import { GEMS_CHAPTER, ITEM_SETS, type ItemSet } from "@/lib/planner/candidates";
import { WORKER_FAILED, cancelPlanner, loadTemplates, runPlanner } from "@/lib/planner/client";
import { ancestorsOf, finalWeaponIds, rootWeaponIds } from "@/lib/planner/graph";
import {
  earliestChapter,
  STORY_DEFAULTS,
  type AbilitySource,
  type PlanProgress,
  type PlanResult,
} from "@/lib/planner/plan";
import type { Objective } from "@/lib/planner/solve";
import { getWeapon, weaponById, weaponData } from "@/lib/planner/sources";
import { placeResult } from "@/lib/planner/timeline";
import { freshState, type WeaponState } from "@/lib/weapons/mechanics";
import { $profile, addShoppingGoal, saveGuide, setPlannerInputs } from "@/lib/store";
import type { PlannerInputs } from "@/lib/profiles";
import { queryParam, setQuery } from "@/lib/url";
import { AbilityPicker } from "./AbilityPicker";
import { AddToListButton } from "@/components/shopping/AddToListButton";
import { PlanPreview } from "./PlanPreview";
import { Segmented } from "./Segmented";
import { StartSpecs } from "./StartSpecs";
import { selectClass, WeaponSelect } from "./WeaponSelect";
import { TargetSpecs } from "./TargetSpecs";
import { WeaponTypeTabs } from "./WeaponTypeTabs";

function defaultStart(targetId: string): string {
  const anc = [...ancestorsOf(targetId)];
  return anc.find((id) => rootWeaponIds.has(id)) ?? targetId;
}

/**
 * The default target of a type: the alphabetically first final weapon (e.g. Grade Zero), or — for
 * types without one (clubs) — the alphabetically first weapon of the highest SP tier.
 */
function defaultTargetOf(type: WeaponType): string {
  const first = (ws: Weapon[]) => [...ws].sort((a, b) => a.name.localeCompare(b.name))[0]?.id;
  const finals = weaponData.weapons.filter((w) => w.type === type && finalWeaponIds.includes(w.id));
  if (finals.length) return first(finals)!;
  const ws = weaponData.weapons.filter((w) => w.type === type);
  const top = Math.max(...ws.map((w) => w.spPerLevel));
  return first(ws.filter((w) => w.spPerLevel === top))!;
}

const isZero = (s: Stats) => STAT_KEYS.every((k) => s[k] === 0);

/**
 * The chapter the planner starts at for a target: the earliest it can be built in, but not before
 * chapter 2, when Conda's Goods opens (the everyday items for most stats are sold there).
 */
const defaultChapter = (start: string, id: string) => Math.max(2, earliestChapter(start, id));

const CHAPTERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

type SolveTime = "quick" | "thorough" | "best" | "excellent";
/**
 * Seconds the solver may spend on each route it solves exactly (twice that when following the
 * story). Measured over the built-in plans against 60 s: 10 s costs ~3% more ABS, 15 s ~2%, 30 s
 * under 1%; below 10 s solves often end without any plan. The built-in plans use 120 s.
 */
const SOLVE_SECONDS: Record<SolveTime, number> = {
  quick: 15,
  thorough: 30,
  best: 60,
  excellent: 120,
};

/** Remembered inputs moved to another target, as if it had been picked in the form. */
function retarget(inputs: PlannerInputs, id: string): PlannerInputs {
  const w = getWeapon(id);
  const keepStart = inputs.customStart && ancestorsOf(id).has(inputs.start.weaponId);
  return {
    ...inputs,
    targetId: id,
    endStats: { ...w.maxStats },
    endLevel: 0,
    endDu: w.maxDu,
    customStart: keepStart,
    maxChapter: defaultChapter(defaultStart(id), id),
  };
}

/**
 * Generates an optimal weapon build: pick a weapon type (left tabs), a target weapon with required
 * specs, optional abilities, a start point and the limits; the result can be opened in the editor or
 * saved as a guide.
 */
export function GeneratorSection() {
  const t = useTranslations();
  // The last inputs are remembered per profile; ignore ones that point at weapons that no longer exist.
  const remembered = $profile.get().planner;
  const valid =
    remembered && weaponById.has(remembered.targetId) && weaponById.has(remembered.start.weaponId)
      ? remembered
      : undefined;
  // Weapon pages link here with ?target=<weapon id>; it replaces the remembered target.
  const [linked] = useState(() => {
    const id = queryParam("target");
    return id && weaponById.has(id) ? id : undefined;
  });
  const saved0 = linked && valid && linked !== valid.targetId ? retarget(valid, linked) : valid;
  const initialTarget = linked ?? saved0?.targetId ?? defaultTargetOf("wrench");
  const [typeTab, setTypeTab] = useState<WeaponType>(() => getWeapon(initialTarget).type);
  const [targetId, setTargetId] = useState(initialTarget);
  // Target specs default to the weapon's max stats (all-zero inputs come from older remembered data).
  const [endStats, setEndStats] = useState<Stats>(() =>
    saved0 && !isZero(saved0.endStats) ? saved0.endStats : { ...getWeapon(initialTarget).maxStats },
  );
  const [endLevel, setEndLevel] = useState(saved0?.endLevel ?? 0);
  // Saved inputs leave durability out when it is 0; with none saved, it starts at the maximum (Max).
  const [endDu, setEndDu] = useState(saved0 ? (saved0.endDu ?? 0) : getWeapon(initialTarget).maxDu);
  const [abilities, setAbilities] = useState<AbilityId[]>(saved0?.abilities ?? []);
  const [abilitySource, setAbilitySource] = useState<AbilitySource>(
    saved0?.abilitySource ?? "spheres",
  );
  const [itemSets, setItemSets] = useState<ItemSet[]>(
    saved0?.itemSets?.length ? saved0.itemSets : ["everyday"],
  );
  // Gems are sold from chapter 8: a plan that may use them is a chapter 8 plan.
  const gems = itemSets.includes("gems");
  const toggleSet = (set: ItemSet, on: boolean) =>
    setItemSets((cur) => {
      const next = on ? [...cur, set] : cur.filter((x) => x !== set);
      // At least one set: the last one can't be unticked.
      return next.length ? ITEM_SETS.filter((x) => next.includes(x)) : cur;
    });
  const [solveTime, setSolveTime] = useState<SolveTime>(saved0?.solveTime ?? "quick");
  // Following the story is the default: it is how the built-in plans work.
  const [story, setStory] = useState(saved0?.story ?? true);
  const [fromChapter, setFromChapter] = useState(saved0?.fromChapter ?? 1);
  const [customStart, setCustomStart] = useState(saved0?.customStart ?? false);
  const [start, setStart] = useState<WeaponState>(() =>
    saved0?.customStart
      ? // ABS toward the next level isn't asked for any more: a remembered amount is dropped.
        { ...startToState(saved0.start), abs: 0 }
      : freshState(getWeapon(defaultStart(initialTarget))),
  );
  const [support, setSupport] = useState(saved0 ? saved0.start.spBonus === 1 : true);
  const [objective, setObjective] = useState<Objective>(saved0?.objective ?? "abs");
  const [maxChapter, setMaxChapter] = useState(
    () => saved0?.maxChapter ?? defaultChapter(defaultStart(initialTarget), initialTarget),
  );
  // Following the story, the first chapter the target can be reached in from the start weapon (the
  // optimal search starts from the line's first weapon at the latest): an earlier one can't be
  // picked. A free build's chapter only says which items and shops to use, so any chapter will do.
  const earliest = useMemo(
    () => earliestChapter(customStart ? start.weaponId : defaultStart(targetId), targetId),
    [customStart, start.weaponId, targetId],
  );
  const minChapter = story ? earliest : 1;
  // The content the plan may use: with gems, chapter 8; never before the target can be reached.
  const chapter = gems ? GEMS_CHAPTER : Math.max(maxChapter, minChapter);
  const [budget, setBudget] = useState(saved0?.budget ?? "");
  // Switched off, the budget field keeps its number greyed out; only a switched-on budget is saved.
  const [budgetOn, setBudgetOn] = useState(!!saved0?.budget?.trim());
  const gildaCap = !story && budgetOn && budget.trim() ? Math.max(0, Number(budget)) : undefined;
  // Following the story, ABS and gilda are weighed by the effort of earning them and the story pays
  // its own gilda: "Optimise for" and the budget are for a free build only.
  const goalObjective: Objective = story ? "abs" : objective;
  const [progress, setProgress] = useState<PlanProgress | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<PlanResult | null>(null);
  const [used, setUsed] = useState<{
    start: WeaponState;
    spBonus: number;
    goalLabel: string;
    /** The chapter a story plan was asked to start in (1: the beginning). */
    fromChapter: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Remember the inputs whenever they change.
  useEffect(() => {
    const { acquire: _a, ...startPart } = stateToBuildStart(start, support ? 1 : 0);
    setPlannerInputs({
      targetId,
      objective,
      maxChapter,
      budget: budgetOn ? budget : "",
      abilities,
      abilitySource,
      itemSets,
      solveTime,
      story,
      ...(fromChapter > 1 ? { fromChapter } : {}),
      customStart,
      endStats,
      endLevel,
      ...(endDu ? { endDu } : {}),
      start: startPart,
    });
  }, [
    targetId,
    objective,
    maxChapter,
    budget,
    budgetOn,
    abilities,
    abilitySource,
    itemSets,
    solveTime,
    story,
    fromChapter,
    customStart,
    endStats,
    endLevel,
    endDu,
    start,
    support,
  ]);

  // Elapsed time while planning, so a long solve doesn't look stuck.
  useEffect(() => {
    if (!running) return;
    const began = Date.now();
    setElapsed(0);
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - began) / 1000)), 500);
    return () => clearInterval(timer);
  }, [running]);

  // The target dropdown puts the final weapons of the line in their own tier at the top, then groups
  // the rest by SP tier (the game's low/mid/high weapon tiers), highest first, so endgame weapons
  // sit above starter weapons like the Battle Wrench.
  const typeWeapons = useMemo(() => {
    const ofType = weaponData.weapons.filter((x) => x.type === typeTab);
    const name = (a: Weapon, b: Weapon) => a.name.localeCompare(b.name);
    const finals = ofType.filter((w) => finalWeaponIds.includes(w.id)).sort(name);
    const byTier = new Map<number, Weapon[]>();
    for (const w of ofType.filter((x) => !finals.includes(x)))
      byTier.set(w.spPerLevel, [...(byTier.get(w.spPerLevel) ?? []), w]);
    return [
      ...(finals.length ? [{ sp: "final" as const, weapons: finals }] : []),
      ...[...byTier.entries()]
        .sort(([a], [b]) => b - a)
        .map(([sp, weapons]) => ({ sp, weapons: [...weapons].sort(name) })),
    ];
  }, [typeTab]);
  const startOptions = useMemo(() => ancestorsOf(targetId), [targetId]);
  const target = getWeapon(targetId);

  /** Selecting a target prefills its max specs (stats and durability) and, unless a custom start is set, the line's first weapon. */
  const selectTarget = (id: string) => {
    setTargetId(id);
    setEndStats({ ...getWeapon(id).maxStats });
    setEndLevel(0);
    setEndDu(getWeapon(id).maxDu);
    const from = defaultStart(id);
    if (!ancestorsOf(id).has(start.weaponId)) setStart(freshState(getWeapon(from)));
    setMaxChapter(defaultChapter(from, id));
    setResult(null);
  };

  const changeType = (type: WeaponType) => {
    setTypeTab(type);
    if (target.type === type) return;
    // Switching a tab defaults to the type's highest-tier weapon.
    selectTarget(defaultTargetOf(type));
  };

  const chooseStartPoint = (mode: "optimal" | "custom") => {
    setCustomStart(mode === "custom");
    setResult(null);
    if (mode === "optimal") setStart(freshState(getWeapon(defaultStart(targetId))));
  };

  // The linked target is now remembered with the other inputs: drop it from the URL so a reload
  // keeps whatever the user picks next.
  useEffect(() => {
    if (linked) setQuery({ target: null }, { replace: true });
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Warm the sphere-template cache for the current option set while the user fills in the form,
  // so the first "generate plan" doesn't pay for it (it all runs in the planner worker).
  useEffect(() => {
    loadTemplates({ maxChapter: chapter, spBonus: support ? 1 : 0, sets: itemSets }).catch(
      () => {},
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter, support, itemSets]);

  const goalLabel = STAT_KEYS.every((k) => endStats[k] >= target.maxStats[k])
    ? t("planner.goal.max")
    : isZero(endStats)
      ? t("planner.goal.reach")
      : t("planner.customGoal");

  // A story plan can start in a later chapter, no later than the content it may use.
  const startIn = story ? (gems ? GEMS_CHAPTER : Math.min(fromChapter, maxChapter)) : 1;
  const generate = async () => {
    setRunning(true);
    setError(null);
    setResult(null);
    setSaved(false);
    setProgress(null);
    try {
      const r = await runPlanner(
        {
          start,
          // "Optimal" searches every acquirable weapon in the target's build-up line for the
          // cheapest start; a custom start is used exactly as given.
          optimalStart: !customStart,
          targetId,
          objective: goalObjective,
          goal: {
            kind: "stats",
            stats: endStats,
            level: endLevel,
            ...(endDu ? { du: endDu } : {}),
          },
          maxChapter: chapter,
          spBonus: support ? 1 : 0,
          maxGilda: gildaCap,
          abilities,
          abilitySource,
          itemSets,
          // Following the story, the model is larger: give it twice the time.
          timeLimitSec: SOLVE_SECONDS[solveTime] * (story ? 2 : 1),
          ...(story
            ? {
                progression:
                  startIn > 1 ? { ...STORY_DEFAULTS, fromChapter: startIn } : STORY_DEFAULTS,
              }
            : {}),
        },
        setProgress,
      );
      setResult(r);
      // The optimal search may start from a different weapon than the form's default.
      const startUsed =
        !customStart && r.plan?.stages[0]
          ? freshState(getWeapon(r.plan.stages[0].weaponId))
          : start;
      setUsed({ start: startUsed, spBonus: support ? 1 : 0, goalLabel, fromChapter: startIn });
    } catch (e) {
      if (String(e).includes("cancelled")) return;
      const message = String(e instanceof Error ? e.message : e);
      setError(message === WORKER_FAILED ? t("planner.workerFailed") : message);
    } finally {
      setRunning(false);
    }
  };

  /** The generated build as a guide. */
  const draft = useMemo(() => {
    if (result?.status !== "ok" || !used) return null;
    const kind = result.stageChapters
      ? t("planner.mode.story")
      : t(`planner.obj.${goalObjective}` as const);
    const title = `${target.name} — ${kind}`;
    return planResultToGuide({
      title,
      description: [
        kind,
        used.goalLabel,
        ...(used.fromChapter > 1 ? [t("planner.fromChapterShort", { n: used.fromChapter })] : []),
        t(result.stageChapters ? "planner.finishByShort" : "planner.chapterShort", { n: chapter }),
      ].join(" · "),
      result,
      start: used.start,
      spBonus: used.spBonus,
      ...(result.acquire ? { acquire: result.acquire } : {}),
      // Following the story, steps go after the sections the planner placed them in.
      ...(result.stageChapters
        ? {
            placement: placeResult(result, "story", used.fromChapter),
            tidySpheres: true,
            splitEarly: {
              absGrindShare: STORY_DEFAULTS.absGrindShare ?? STORY_DEFAULTS.grindShare,
              gildaGrindShare: STORY_DEFAULTS.gildaGrindShare ?? STORY_DEFAULTS.grindShare,
              ...(used.fromChapter > 1 ? { fromChapter: used.fromChapter } : {}),
              ...(STORY_DEFAULTS.coinsFrom ? { coinsFrom: STORY_DEFAULTS.coinsFrom } : {}),
            },
          }
        : {}),
    });
    // The description should describe the request that produced the result, not later form edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  const summary = [
    target.name,
    goalLabel,
    customStart ? t("planner.startPoint.customShort") : t("planner.startPoint.optimalShort"),
    story ? t("planner.mode.storyShort") : t(`planner.objShort.${objective}` as const),
    ...(startIn > 1 ? [t("planner.fromChapterShort", { n: startIn })] : []),
    t(story ? "planner.finishByShort" : "planner.chapterShort", { n: chapter }),
  ].join(" · ");
  const chapterSelect = (label: string) => (
    <Label className="flex flex-col items-start gap-1">
      {label}
      <select
        className={selectClass}
        value={chapter}
        disabled={gems}
        onChange={(e) => setMaxChapter(Number(e.target.value))}
      >
        {CHAPTERS.map((n) => (
          <option key={n} value={n} disabled={n < minChapter}>
            {n < minChapter
              ? t("planner.chapterTooEarly", { n, weapon: target.name })
              : t("planner.chapterOption", { n })}
          </option>
        ))}
      </select>
    </Label>
  );
  const panel = "bg-card flex min-w-0 flex-col gap-4 rounded-xl border-2 p-4";

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-sm">{t("planner.intro2")}</p>

      {/* The target across the page (its stats and abilities side by side where there is room),
          the start weapon and the options beside each other under it. */}
      <div className="flex flex-col gap-4">
        <section className={cn(panel, "@container")} aria-label={t("planner.target")}>
          <h2 className="font-heading font-extrabold tracking-tight">{t("planner.target")}</h2>
          <WeaponTypeTabs value={typeTab} onChange={changeType} />
          <Label className="flex flex-col items-start gap-1">
            {t("planner.pickTarget")}
            <select
              className={selectClass}
              value={targetId}
              onChange={(e) => selectTarget(e.target.value)}
            >
              {typeWeapons.map((g) => (
                <optgroup
                  key={g.sp}
                  label={
                    g.sp === "final" ? t("planner.finalTier") : t("planner.spTier", { n: g.sp })
                  }
                >
                  {g.weapons.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <span className="text-muted-foreground text-xs font-normal">
              {t("planner.spTier", { n: target.spPerLevel })}
            </span>
          </Label>
          <div className="grid gap-x-8 gap-y-4 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <TargetSpecs
              weaponId={targetId}
              stats={endStats}
              level={endLevel}
              du={endDu}
              onDu={setEndDu}
              onStats={setEndStats}
              onLevel={setEndLevel}
            />
            <div className="flex min-w-0 flex-col gap-4">
              <AbilityPicker abilities={abilities} onChange={setAbilities} />
              {abilities.length > 0 && (
                <Label className="flex w-full flex-col items-start gap-1">
                  {t("planner.abilitySource")}
                  <select
                    className={selectClass}
                    value={abilitySource}
                    onChange={(e) => setAbilitySource(e.target.value as AbilitySource)}
                  >
                    <option value="spheres">{t("planner.abilitySource.spheres")}</option>
                    <option value="cheapest">{t("planner.abilitySource.cheapest")}</option>
                  </select>
                </Label>
              )}
            </div>
          </div>
        </section>

        <div className="flex flex-col gap-4">
          <section className={cn(panel, "@container")} aria-label={t("planner.startSection")}>
            <h2 className="font-heading font-extrabold tracking-tight">
              {t("planner.startSection")}
            </h2>
            <Segmented
              label={t("planner.startPoint")}
              value={customStart ? "custom" : "optimal"}
              options={[
                { value: "optimal", label: t("planner.startPoint.optimal") },
                { value: "custom", label: t("planner.startPoint.custom") },
              ]}
              onChange={chooseStartPoint}
            />
            {customStart ? (
              <div className="flex flex-col gap-3">
                <Label className="flex w-full flex-col items-start gap-1">
                  {t("planner.pickStart")}
                  <WeaponSelect
                    value={start.weaponId}
                    ids={startOptions}
                    tierOrder
                    onChange={(id) => setStart(freshState(getWeapon(id)))}
                  />
                </Label>
                <StartSpecs state={start} onChange={setStart} />
              </div>
            ) : (
              <p className="text-muted-foreground text-xs">{t("planner.startPoint.optimalHint")}</p>
            )}
            <Label className="flex items-center gap-2 text-sm">
              <Switch checked={support} onCheckedChange={setSupport} />
              {t("planner.support")}
            </Label>
          </section>

          <section className={cn(panel, "@container")} aria-label={t("planner.optionsSection")}>
            <h2 className="font-heading font-extrabold tracking-tight">
              {t("planner.optionsSection")}
            </h2>
            {/* How to plan and its chapters on the left, what it may use and how long on the right. */}
            <div className="grid gap-x-8 gap-y-4 @3xl:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <Segmented
                    label={t("planner.mode")}
                    value={story}
                    options={[
                      { value: true, label: t("planner.mode.story") },
                      { value: false, label: t("planner.mode.free") },
                    ]}
                    onChange={setStory}
                  />
                  <span className="text-muted-foreground text-xs">
                    {t(story ? "planner.mode.storyHint" : "planner.mode.freeHint")}
                  </span>
                </div>
                {story ? (
                  <div className="flex flex-col gap-1.5">
                    <div className="grid grid-cols-2 gap-3">
                      <Label className="flex flex-col items-start gap-1">
                        {t("planner.fromChapter")}
                        <select
                          className={selectClass}
                          value={startIn}
                          disabled={gems}
                          onChange={(e) => setFromChapter(Number(e.target.value))}
                        >
                          {CHAPTERS.filter((n) => n <= chapter).map((n) => (
                            <option key={n} value={n}>
                              {n === 1
                                ? t("planner.fromChapter.start")
                                : t("planner.chapterOption", { n })}
                            </option>
                          ))}
                        </select>
                      </Label>
                      {chapterSelect(t("planner.finishBy"))}
                    </div>
                    <span className="text-muted-foreground text-xs">
                      {gems ? t("planner.gemsChapter") : t("planner.chaptersHint")}
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {chapterSelect(t("planner.chapter"))}
                    {gems && (
                      <span className="text-muted-foreground text-xs">
                        {t("planner.gemsChapter")}
                      </span>
                    )}
                  </div>
                )}
                {!story && (
                  <>
                    <Label className="flex flex-col items-start gap-1">
                      {t("planner.objective")}
                      <select
                        className={selectClass}
                        value={objective}
                        onChange={(e) => setObjective(e.target.value as Objective)}
                      >
                        {(["abs", "gilda", "steps"] as const).map((o) => (
                          <option key={o} value={o}>
                            {t(`planner.obj.${o}` as const)}
                          </option>
                        ))}
                      </select>
                    </Label>
                    <div className="flex flex-col gap-1.5">
                      <Label className="flex items-center gap-2 text-sm">
                        <Switch checked={budgetOn} onCheckedChange={setBudgetOn} />
                        {t("planner.budget")}
                      </Label>
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        aria-label={t("planner.budgetAmount")}
                        placeholder={t("planner.budgetPlaceholder")}
                        disabled={!budgetOn}
                        value={budget}
                        onChange={(e) => setBudget(e.target.value)}
                      />
                    </div>
                  </>
                )}
              </div>
              <div className="flex min-w-0 flex-col gap-4">
                <fieldset className="flex w-full flex-col gap-2">
                  <legend className="mb-1 text-sm font-medium">{t("planner.items")}</legend>
                  {ITEM_SETS.map((set) => (
                    <Label key={set} className="flex items-start gap-2 text-sm">
                      <Checkbox
                        className="mt-0.5"
                        checked={itemSets.includes(set)}
                        disabled={itemSets.length === 1 && itemSets[0] === set}
                        onCheckedChange={(on) => toggleSet(set, on)}
                      />
                      <span className="flex flex-col gap-0.5">
                        {t(`planner.items.${set}` as const)}
                        <span className="text-muted-foreground text-xs font-normal">
                          {t(`planner.items.${set}Hint` as const)}
                        </span>
                      </span>
                    </Label>
                  ))}
                  {itemSets.some((x) => x !== "everyday") && (
                    <p className="text-xs text-amber-700 dark:text-amber-400" role="note">
                      {t("planner.items.slow")}
                    </p>
                  )}
                </fieldset>
                <Label className="flex w-full flex-col items-start gap-1">
                  {t("planner.solveTime")}
                  <select
                    className={selectClass}
                    value={solveTime}
                    onChange={(e) => setSolveTime(e.target.value as SolveTime)}
                  >
                    {(["quick", "thorough", "best", "excellent"] as const).map((v) => (
                      <option key={v} value={v}>
                        {t(`planner.solveTime.${v}` as const, {
                          n: SOLVE_SECONDS[v] * (story ? 2 : 1),
                        })}
                      </option>
                    ))}
                  </select>
                </Label>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Generate stays one tap away: pinned above the phone tab bar, at the bottom on desktop. */}
      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 md:bottom-4">
        <div className="bg-card shadow-sticker flex flex-col gap-2 rounded-xl border-2 p-2 pl-3">
          <div className="flex items-center gap-2">
            <p className="text-muted-foreground min-w-0 flex-1 truncate text-xs" title={summary}>
              {summary}
            </p>
            {running && (
              <Button
                variant="outline"
                onClick={() => {
                  cancelPlanner();
                  setRunning(false);
                }}
              >
                {t("planner.cancel")}
              </Button>
            )}
            <Button onClick={generate} disabled={running} className="shrink-0">
              {running ? t("planner.running") : t("planner.generate")}
            </Button>
          </div>
          {running && (
            <div className="flex flex-col gap-1 pr-1" role="status" aria-live="polite">
              <p className="text-xs">
                {t(`planner.progress.${progress?.phase ?? "templates"}` as const, {
                  done: (progress?.done ?? 0) + 1,
                  total: progress?.total ?? 1,
                })}{" "}
                <span className="text-muted-foreground tabular-nums">
                  · {t("planner.elapsed", { s: elapsed })}
                </span>
              </p>
              <div className="bg-muted h-1.5 overflow-hidden rounded-full">
                <div
                  className="bg-primary h-full transition-all"
                  style={{
                    width: `${progress ? Math.round(((["templates", "rank", "solve", "finish"].indexOf(progress.phase) + progress.done / Math.max(1, progress.total)) / 4) * 100) : 5}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {error && (
        <p className="text-destructive text-sm">{t("planner.error", { message: error })}</p>
      )}
      {result?.status === "no-path" && <p className="text-sm">{t("planner.noPath")}</p>}
      {result?.status === "infeasible" && <p className="text-sm">{t("planner.infeasible")}</p>}

      {draft && (
        <section aria-label={t("planner.result")} className="flex flex-col gap-4">
          <h2 className="font-heading text-xl font-extrabold tracking-tight">
            {t("planner.result")}
          </h2>
          {result?.abilitiesMissing && (
            <p className="text-sm">
              {t("planner.abilitiesMissing", {
                list: result.abilitiesMissing.map((a) => t(`ability.${a}` as const)).join(", "),
              })}
            </p>
          )}
          {result?.statsShort && (
            <p className="text-sm">
              {t("planner.statsShort", {
                list: result.statsShort.map((k) => t(`stat.${k}` as const)).join(", "),
              })}
            </p>
          )}
          <PlanPreview guide={draft} />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={saved}
              onClick={() => {
                saveGuide(draft, { activate: true });
                setSaved(true);
              }}
            >
              {t("planner.saveAsGuide")}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                handOverDraft(draft);
                location.href = withBase(`${EDITOR_PATH}?draft`);
              }}
            >
              {t("planner.openInEditor")}
            </Button>
            {draft.steps.some((s) => stepNeedsItems(s)) && (
              <AddToListButton
                size="sm"
                label={t("shopping.saveAndAdd")}
                onAdd={() => {
                  // The list follows the guide by id, so the plan is saved first.
                  if (!saved) {
                    saveGuide(draft, { activate: true });
                    setSaved(true);
                  }
                  addShoppingGoal({
                    kind: "build",
                    guideId: draft.id,
                    stepIds: draft.steps.filter((s) => stepNeedsItems(s)).map((s) => s.id),
                  });
                }}
              />
            )}
            {saved && (
              <span className="text-sm" role="status">
                {t("planner.saved")}{" "}
                <a className="underline" href={withBase("/guides")}>
                  {t("nav.guides")}
                </a>
              </span>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
