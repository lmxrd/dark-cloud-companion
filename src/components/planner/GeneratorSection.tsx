import { cn } from "cn";
import { NativeSelect } from "@/components/ui/native-select";
import { stepNeedsItems } from "@/lib/guide/build-items";
import { useEffect, useMemo, useState } from "react";
import { withBase } from "@/lib/app/base";
import { num } from "@/lib/app/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import {
  STAT_KEYS,
  type AbilityId,
  type Stats,
  type Weapon,
  type WeaponType,
} from "@/lib/weapons/schemas";
import { startToState } from "@/lib/guide/derive";
import { handOverDraft } from "@/lib/guide/edit/draft";
import { CREATE_PLAN_PATH } from "@/lib/guide/edit/paths";
import { stateToBuildStart } from "@/lib/planner/to-guide/from-stages";
import { WORKER_FAILED, cancelPlanner, runPlanner } from "@/lib/planner/worker/client";
import { ancestorsOf, finalWeaponIds, rootWeaponIds } from "@/lib/planner/inputs/graph";
import { Checkbox } from "@/components/ui/checkbox";
import { ITEM_SETS, type ItemSet } from "@/lib/planner/inputs/candidates";
import { earliestFinish, type PlanWeaponOptions, type Variant } from "@/lib/planner/plan-weapon";
import { storyTotals } from "@/lib/planner/story/story";
import { DEFAULT_ABILITIES, VARIANT_RULES } from "@/lib/planner/variants";
import { getWeapon, weaponById, weaponData } from "@/lib/planner/inputs/sources";
import type { PlanProgress, WeaponPlan } from "@/lib/planner/worker/worker";
import { freshState, type WeaponState } from "@/lib/weapons/mechanics";
import { $profile, addShoppingGoal, saveGuide, setPlannerInputs } from "@/lib/state/store";
import type { PlannerInputs } from "@/lib/state/profiles";
import { queryParam, setQuery } from "@/lib/app/url";
import { AbilityPicker } from "./AbilityPicker";
import { AddToListButton } from "@/components/shopping/AddToListButton";
import { PlanPreview } from "./PlanPreview";
import { Segmented } from "./Segmented";
import { StartSpecs } from "./StartSpecs";
import { WeaponSelect } from "./WeaponSelect";
import { TargetSpecs } from "./TargetSpecs";
import { WeaponTypeTabs } from "./WeaponTypeTabs";

/** The start budget's choices: these shares of what the story has paid before the plan starts. */
const BUDGET_SHARES = [0.25, 0.5, 0.75];

/**
 * A share of what the story has paid before the chapter the plan starts in, to the hundred below
 * (none from the beginning or chapter 2, whose pay the plan counts from chapter 1's).
 */
const storyBudget = (startIn: number, share: number) =>
  startIn <= 2 ? 0 : Math.floor((storyTotals.gilda[startIn - 1] * share) / 100) * 100;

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
 * The chapter a plan for a target finishes by, by default: chapter 7, as the built-in plans, or the
 * first the target can be finished by when that is later.
 */
/** The item sets a kind of plan uses unless others are ticked: its variant's own. */
const defaultItems = (v: Variant): ItemSet[] => [...VARIANT_RULES[v].items];
const sameSets = (a: readonly ItemSet[], b: readonly ItemSet[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

const defaultChapter = (id: string) => Math.max(7, earliestFinish(id));

const CHAPTERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

/** Remembered inputs moved to another target, as if it had been picked in the form. */
function retarget(inputs: PlannerInputs, id: string): PlannerInputs {
  const w = getWeapon(id);
  const keepStart = inputs.customStart && ancestorsOf(id).has(inputs.start.weaponId);
  return {
    ...inputs,
    targetId: id,
    endStats: { ...w.maxStats },
    customStart: keepStart,
    maxChapter: defaultChapter(id),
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
  // Target specs, durability included, default to the weapon's max stats (all-zero inputs come
  // from older remembered data).
  const [endStats, setEndStats] = useState<Stats>(() =>
    saved0 && !isZero(saved0.endStats) ? saved0.endStats : { ...getWeapon(initialTarget).maxStats },
  );
  const [abilities, setAbilities] = useState<AbilityId[]>(
    // As the planner's own default (and the CLI's): the best abilities.
    saved0?.abilities ?? [...DEFAULT_ABILITIES],
  );
  const [fromChapter, setFromChapter] = useState(saved0?.fromChapter ?? 1);
  // Gilda held now, beyond what the story pays (Gilda max has gilda free: not asked there).
  const [startGilda, setStartGilda] = useState(saved0?.startGilda ?? 0);
  // Following the story (Balanced) or Gilda max, each with its own item sets unless others are
  // ticked.
  const [variant, setVariant] = useState<Variant>(saved0?.variant ?? "balanced");
  const gildaMax = variant === "gilda-max";
  const [itemSets, setItemSets] = useState<ItemSet[]>(
    saved0?.itemSets?.length ? saved0.itemSets : defaultItems(saved0?.variant ?? "balanced"),
  );
  // Each variant's own items and chapters (Gilda max in chapter 8; the player may set others).
  const chooseVariant = (v: Variant) => {
    setVariant(v);
    setItemSets(defaultItems(v));
    setFromChapter(v === "gilda-max" ? VARIANT_RULES[v].fromChapter : 1);
    setMaxChapter(v === "gilda-max" ? VARIANT_RULES[v].toChapter : defaultChapter(targetId));
  };
  const toggleSet = (set: ItemSet, on: boolean) =>
    setItemSets((cur) => {
      const next = on ? [...cur, set] : cur.filter((x) => x !== set);
      // At least one set: the last one can't be unticked.
      return next.length ? ITEM_SETS.filter((x) => next.includes(x)) : cur;
    });
  const [customStart, setCustomStart] = useState(saved0?.customStart ?? false);
  const [start, setStart] = useState<WeaponState>(() =>
    saved0?.customStart
      ? // ABS toward the next level isn't asked for any more: a remembered amount is dropped.
        { ...startToState(saved0.start), abs: 0 }
      : freshState(getWeapon(defaultStart(initialTarget))),
  );
  const [support, setSupport] = useState(saved0 ? saved0.start.spBonus === 1 : true);
  const [recruitLate, setRecruitLate] = useState(saved0?.recruitLate ?? false);
  const [maxChapter, setMaxChapter] = useState(
    () => saved0?.maxChapter ?? defaultChapter(initialTarget),
  );
  // The plan finishes by `chapter`, no earlier than the target can be finished by from the start
  // weapon, and starts in `startIn` (1: the beginning, planned from chapter 2), no later than that.
  const minChapter = useMemo(
    () => earliestFinish(targetId, customStart ? start.weaponId : undefined),
    [customStart, start.weaponId, targetId],
  );
  const chapter = Math.max(maxChapter, minChapter);
  const startIn = Math.min(fromChapter, chapter);
  const [progress, setProgress] = useState<PlanProgress | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<WeaponPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Remember the inputs whenever they change.
  useEffect(() => {
    const { acquire: _a, ...startPart } = stateToBuildStart(start, support ? 1 : 0);
    setPlannerInputs({
      targetId,
      maxChapter,
      abilities,
      ...(fromChapter > 1 ? { fromChapter } : {}),
      ...(startGilda > 0 ? { startGilda } : {}),
      ...(gildaMax ? { variant } : {}),
      ...(sameSets(itemSets, defaultItems(variant)) ? {} : { itemSets }),
      ...(recruitLate ? { recruitLate } : {}),
      customStart,
      endStats,
      start: startPart,
    });
  }, [
    targetId,
    maxChapter,
    abilities,
    fromChapter,
    startGilda,
    variant,
    gildaMax,
    itemSets,
    recruitLate,
    customStart,
    endStats,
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
    if (!ancestorsOf(id).has(start.weaponId)) setStart(freshState(getWeapon(defaultStart(id))));
    setMaxChapter(gildaMax ? Math.max(maxChapter, earliestFinish(id)) : defaultChapter(id));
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

  /** When the plan is: its chapters. */
  const chapterParts = [
    ...(startIn > 1 ? [t("planner.fromChapterShort", { n: startIn })] : []),
    ...(startGilda > 0 && !gildaMax ? [t("planner.startGildaShort", { n: num(startGilda) })] : []),
    t("planner.finishByShort", { n: chapter }),
  ];
  const goalLabel = STAT_KEYS.every((k) => endStats[k] >= target.maxStats[k])
    ? t("planner.goal.max")
    : isZero(endStats)
      ? t("planner.goal.reach")
      : t("planner.customGoal");

  const generate = async () => {
    setRunning(true);
    setError(null);
    setResult(null);
    setSaved(false);
    setProgress(null);
    const spBonus = support ? 1 : 0;
    const items = sameSets(itemSets, defaultItems(variant)) ? {} : { items: itemSets };
    const options: Omit<PlanWeaponOptions, "onProgress"> = {
      target: targetId,
      ...items,
      // "Optimal" takes the longest build-up line to the target, or from a later chapter the start
      // weapon to buy that makes the cheapest plan (`startChains`); a custom start is used as given.
      ...(customStart
        ? {
            start: {
              weapon: start.weaponId,
              level: start.level,
              // The SP the weapon holds, as the form shows it: with a level and no SP, the
              // planner would take it as spent.
              sp: start.sp,
              stats: start.stats,
              abilities: start.abilities,
            },
          }
        : {}),
      abilities,
      endStats,
      spBonus,
      // The variant's rules, as the built-in plans: Gilda max in chapter 8, every route tried;
      // Balanced following the story.
      ...(gildaMax ? { variant } : {}),
      // Donny's coins are sold to chapter 4 at the latest: Gilda max, in chapter 8, never buys them.
      ...(recruitLate && !gildaMax ? { recruitLate } : {}),
      ...(startGilda > 0 && !gildaMax ? { startGilda } : {}),
      fromChapter: Math.max(2, startIn),
      toChapter: chapter,
    };
    const kind = t(gildaMax ? "planner.mode.gildaMax" : "planner.mode.story");
    try {
      setResult(
        await runPlanner(
          {
            options,
            guide: {
              title: `${target.name} — ${kind}`,
              kind: "custom",
              label: kind,
              spBonus,
              description: [kind, goalLabel, ...chapterParts].join(" · "),
            },
          },
          setProgress,
        ),
      );
    } catch (e) {
      if (String(e).includes("cancelled")) return;
      const message = String(e instanceof Error ? e.message : e);
      setError(message === WORKER_FAILED ? t("planner.workerFailed") : message);
    } finally {
      setRunning(false);
    }
  };

  /** The generated build as a guide: only one finished in time and without simulator errors. */
  const draft = result?.finished !== undefined && !result.errors ? result.guide : null;

  const summary = [
    target.name,
    t(gildaMax ? "planner.mode.gildaMax" : "planner.mode.story"),
    goalLabel,
    customStart ? t("planner.startPoint.customShort") : t("planner.startPoint.optimalShort"),
    ...chapterParts,
  ].join(" · ");
  const chapterSelect = (label: string) => (
    <Label className="flex flex-col items-start gap-1">
      {label}
      <NativeSelect value={chapter} onChange={(e) => setMaxChapter(Number(e.target.value))}>
        {CHAPTERS.filter((n) => n >= 2).map((n) => (
          <option key={n} value={n} disabled={n < minChapter}>
            {n < minChapter
              ? t("planner.chapterTooEarly", { n, weapon: target.name })
              : t("planner.chapterOption", { n })}
          </option>
        ))}
      </NativeSelect>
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
            <NativeSelect value={targetId} onChange={(e) => selectTarget(e.target.value)}>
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
            </NativeSelect>
            <span className="text-muted-foreground text-xs font-normal">
              {t("planner.spTier", { n: target.spPerLevel })}
            </span>
          </Label>
          <div className="grid gap-x-8 gap-y-4 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <TargetSpecs weaponId={targetId} stats={endStats} onStats={setEndStats} />
            <div className="flex min-w-0 flex-col gap-4">
              <AbilityPicker abilities={abilities} onChange={setAbilities} />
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
            <div className="flex flex-col gap-1.5">
              <Segmented
                label={t("planner.mode")}
                value={variant}
                options={[
                  { value: "balanced", label: t("planner.mode.story") },
                  { value: "gilda-max", label: t("planner.mode.gildaMax") },
                ]}
                onChange={chooseVariant}
              />
              <span className="text-muted-foreground text-xs">
                {t(gildaMax ? "planner.mode.gildaMaxHint" : "planner.mode.storyHint")}
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="grid grid-cols-2 gap-3">
                <Label className="flex flex-col items-start gap-1">
                  {t("planner.fromChapter")}
                  <NativeSelect
                    value={startIn}
                    onChange={(e) => setFromChapter(Number(e.target.value))}
                  >
                    {CHAPTERS.filter((n) => n <= chapter).map((n) => (
                      <option key={n} value={n}>
                        {n === 1
                          ? t("planner.fromChapter.start")
                          : t("planner.chapterOption", { n })}
                      </option>
                    ))}
                  </NativeSelect>
                </Label>
                {chapterSelect(t("planner.finishBy"))}
              </div>
              <span className="text-muted-foreground text-xs">{t("planner.chaptersHint")}</span>
            </div>
            {!gildaMax && (
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-end gap-2">
                  <Label className="flex flex-col items-start gap-1">
                    {t("planner.startGilda")}
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1}
                      className="w-40"
                      value={startGilda}
                      onChange={(e) =>
                        setStartGilda(Math.max(0, Math.floor(Number(e.target.value) || 0)))
                      }
                    />
                  </Label>
                  {startIn > 2 &&
                    BUDGET_SHARES.map((share) => {
                      const n = storyBudget(startIn, share);
                      return (
                        <Button
                          key={share}
                          type="button"
                          variant={n === startGilda ? "default" : "outline"}
                          size="sm"
                          aria-label={t("planner.startGilda.set", { n: num(n) })}
                          aria-pressed={n === startGilda}
                          onClick={() => setStartGilda(n)}
                        >
                          ¤ {num(n)}
                        </Button>
                      );
                    })}
                </div>
                <span className="text-muted-foreground text-xs">{t("planner.startGildaHint")}</span>
              </div>
            )}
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
            </fieldset>
            {!gildaMax && (
              <Label className="flex items-start gap-2 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={recruitLate}
                  onCheckedChange={(on) => setRecruitLate(on === true)}
                />
                <span className="flex flex-col gap-0.5">
                  {t("planner.recruitLate")}
                  <span className="text-muted-foreground text-xs font-normal">
                    {t("planner.recruitLateHint")}
                  </span>
                </span>
              </Label>
            )}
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
                {t("planner.progress", {
                  done: Math.min((progress?.done ?? 0) + 1, progress?.total ?? 1),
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
                    width: `${progress ? Math.round((progress.done / Math.max(1, progress.total)) * 100) : 5}%`,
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
      {result && !draft && <p className="text-sm">{t("planner.infeasible")}</p>}

      {draft && (
        <section aria-label={t("planner.result")} className="flex flex-col gap-4">
          <h2 className="font-heading text-xl font-extrabold tracking-tight">
            {t("planner.result")}
          </h2>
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
                location.href = withBase(`${CREATE_PLAN_PATH}?draft`);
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
                    planId: draft.id,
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
