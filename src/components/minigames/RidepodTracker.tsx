import type { ReactNode } from "react";
import { CheckIcon } from "lucide-react";
import { cn } from "cn";
import { useChecks } from "@/lib/useAppStore";
import { TrackerLayout, type TrackerGroup } from "./TrackerLayout";
import { collectables, names, type Invention, type RidepodPart } from "@/lib/gamedata";
import { ridepod } from "@/lib/gamedata/ridepod";
import { tick } from "@/lib/gamedata/ticks";
import { useTranslations } from "@/i18n";
import { Ref } from "@/components/db/kit";
import { STAT_BY_NAME, STAT_NAMES } from "@/components/db/stats";
import { dbHref } from "@/lib/db/routes";
import { joined } from "@/components/sentence";
import { setQuery, useQueryParam } from "@/lib/url";
import { num } from "@/lib/format";
import { ProgressBar } from "@/components/ui/progress-bar";
import { selectClass } from "@/components/planner/WeaponSelect";
import { AddToListButton } from "@/components/shopping/AddToListButton";
import {
  cores,
  maxShieldKits,
  ridepodBuild,
  ridepodPart,
  SHIELD_KIT_ARMOR,
  slotOf,
  SLOTS,
  startingParts,
  xpPrice,
  type Slot,
} from "@/lib/ridepod";
import type { MaterialCost } from "@/lib/ridepod-materials";

const categories = ["short", "long", "armor", "legs", "pack"] as const;
type Category = (typeof categories)[number];

/** Close-range arm families; the others are long-range (schema: RIDEPOD_WEAPON_SUB_TYPES). */
const SHORT_RANGE = new Set([
  "cannonball-arm",
  "clown-hand",
  "samurai-arm",
  "hammer-arm",
  "drill-arm",
]);

const categoryOf = (p: RidepodPart): Category =>
  p.weapon
    ? SHORT_RANGE.has(p.weapon.subType)
      ? "short"
      : "long"
    : p.type === "body"
      ? "armor"
      : p.type === "legs"
        ? "legs"
        : "pack";

const inventionOf = new Map<string, Invention>(
  collectables.inventions.filter((i) => i.ridepodPartId).map((i) => [i.ridepodPartId!, i]),
);

const ready = (inv: Invention | undefined, checks: Record<string, true>) =>
  !!inv && inv.recipes.some((r) => r.every((photo) => checks[tick.photo(photo)]));

/** A recipe's photos by name, each a link to its page. */
const recipeLinks = (recipe: string[]) =>
  joined(
    recipe.map((id) => <Ref href={dbHref("photo", id)}>{names.photos[id] ?? id}</Ref>),
    " + ",
  );

/** Leg kinds in the order shown: feet, wheels, then the ones that fly. */
const LEG_KINDS = ["legs", "wheels", "airborne"] as const;

/** Legs by kind, then lowest tier first, then by capacity. */
const byTier = (a: RidepodPart, b: RidepodPart) =>
  LEG_KINDS.indexOf(a.legs?.subType ?? "legs") - LEG_KINDS.indexOf(b.legs?.subType ?? "legs") ||
  (a.weapon?.tier ?? 0) - (b.weapon?.tier ?? 0) ||
  a.capacity - b.capacity;

/** The query parameter of each slot. */
const SLOT_PARAM: Record<Slot, string> = { arm: "arm", body: "body", legs: "legs", pack: "pack" };

const badgeClass = "rounded-full border-2 px-2 py-0.5 text-[11px] font-bold";

/** The build: a part per slot, the Shield Kits and the core Steve has, all in the URL. */
function useBuild() {
  const raw = {
    arm: useQueryParam(SLOT_PARAM.arm),
    body: useQueryParam(SLOT_PARAM.body),
    legs: useQueryParam(SLOT_PARAM.legs),
    pack: useQueryParam(SLOT_PARAM.pack),
  };
  const chosen = Object.fromEntries(
    SLOTS.map((s) => {
      const p = ridepodPart(raw[s]);
      return [s, p && slotOf(p) === s ? p.id : startingParts[s]];
    }),
  ) as Record<Slot, string>;
  const kitsRaw = Number.parseInt(useQueryParam("kits"), 10);
  const kits = Number.isFinite(kitsRaw) ? Math.min(Math.max(kitsRaw, 0), maxShieldKits) : 0;
  const haveRaw = useQueryParam("core");
  const have = cores.some((c) => c.id === haveRaw) ? haveRaw : cores[0]!.id;
  // Defaults stay out of the URL.
  const choose = (p: RidepodPart) => {
    const s = slotOf(p);
    setQuery({ [SLOT_PARAM[s]]: p.id === startingParts[s] ? null : p.id }, { replace: true });
  };
  const setKits = (n: number) => setQuery({ kits: n > 0 ? String(n) : null }, { replace: true });
  const setHave = (id: string) =>
    setQuery({ core: id === cores[0]!.id ? null : id }, { replace: true });
  return { chosen, kits, have, choose, setKits, setHave };
}

export function RidepodTracker({
  materialCosts,
}: {
  /** What each inventable part's materials cost, worked out at build time. */
  materialCosts: Record<string, MaterialCost>;
}) {
  const t = useTranslations();
  const checks = useChecks();
  const { chosen, kits, have, choose, setKits, setHave } = useBuild();
  const build = ridepodBuild(
    SLOTS.map((s) => chosen[s]),
    { kits, have },
  );
  const chosenIds = new Set(Object.values(chosen));
  const readyCount = ridepod.parts.filter(
    (p) => !checks[tick.ridepodPart(p.id)] && ready(inventionOf.get(p.id), checks),
  ).length;

  const partRow = (p: RidepodPart) => {
    const owned = !!checks[tick.ridepodPart(p.id)];
    const inv = inventionOf.get(p.id);
    const numbers = [
      t("ridepod.capacity", { n: p.capacity }),
      p.weapon ? t("ridepod.whp", { n: p.weapon.weaponHp }) : undefined,
      p.body ? t("ridepod.armorValue", { n: p.body.armor }) : undefined,
      p.energyPack ? t("ridepod.energyValue", { n: p.energyPack.energy }) : undefined,
    ].filter((x) => x !== undefined);
    const cost = xpPrice(p.sources);
    const extra = [
      p.legs ? t("ridepod.speedValue", { n: p.legs.speed }) : undefined,
      ...STAT_NAMES.flatMap((k) =>
        p.weapon?.[k] ? [`${p.weapon[k]} ${t(`stat.${STAT_BY_NAME[k]}` as const)}`] : [],
      ),
      cost !== undefined ? t("ridepod.buy", { xp: num(cost) }) : undefined,
    ].filter(Boolean);
    return (
      <SelectRow
        key={p.id}
        selected={chosenIds.has(p.id)}
        onSelect={() => choose(p)}
        selectLabel={t("ridepod.use", { name: p.name })}
        action={
          inv && <AddToListButton name={p.name} goal={{ kind: "invention", name: inv.name }} />
        }
        label={<Ref href={dbHref("ridepodPart", p.id)}>{p.name}</Ref>}
        badges={
          <>
            {owned && (
              <span className={cn(badgeClass, "text-muted-foreground")}>{t("db.owned")}</span>
            )}
            {!owned && ready(inv, checks) && (
              <span className={cn(badgeClass, "bg-accent text-accent-foreground")}>
                {t("ridepod.ready")}
              </span>
            )}
          </>
        }
        aside={numbers.map((n) => (
          <span key={n} className="block whitespace-nowrap">
            {n}
          </span>
        ))}
        detail={
          <>
            {extra.length > 0 && <span className="block">{extra.join(" · ")}</span>}
            {inv && (
              <span className="block">
                {t("ridepod.recipe")}: {recipeLinks(inv.recipes[0] ?? [])}
                {inv.recipes[1] && (
                  <>
                    {" · "}
                    {t("ridepod.alternate")}: {recipeLinks(inv.recipes[1])}
                  </>
                )}
              </span>
            )}
            {inv && inv.items.length > 0 && (
              <span className="block">
                {t("ridepod.resources")}:{" "}
                {joined(
                  inv.items.map((r) => (
                    <>
                      {r.quantity}×{" "}
                      <Ref href={dbHref("item", r.itemId)}>{names.items[r.itemId]}</Ref>
                    </>
                  )),
                  ", ",
                )}
              </span>
            )}
            {inv && materialCosts[p.id] && <MaterialsLine cost={materialCosts[p.id]!} />}
          </>
        }
      />
    );
  };

  const groups: TrackerGroup[] = [
    ...categories.map((cat): TrackerGroup => {
      const parts = ridepod.parts.filter((p) => categoryOf(p) === cat).sort(byTier);
      const inUse = parts.find((p) => chosenIds.has(p.id));
      // A heading for each arm series (Cannonball Arm to Cannonball Arm IV) and each kind of legs.
      const series = Map.groupBy(parts, (p) => p.weapon?.subType ?? p.legs?.subType ?? "");
      const heading = (sub: string) =>
        (LEG_KINDS as readonly string[]).includes(sub) && cat === "legs"
          ? t(`ridepod.legKind.${sub as (typeof LEG_KINDS)[number]}` as const)
          : (names.ridepodParts[sub] ?? sub);
      return {
        id: cat,
        label: t(`ridepod.cat.${cat}` as const),
        title: t(`ridepod.cat.${cat}` as const),
        subtitle: inUse ? t("ridepod.inUse", { name: inUse.name }) : undefined,
        defaultOpen: cat === "short",
        children: [...series].map(([sub, members]) =>
          sub ? (
            <div key={sub} role="group" aria-label={heading(sub)}>
              <h3 className="text-muted-foreground px-2 pt-2 pb-0.5 text-[11px] font-bold tracking-wider uppercase">
                {heading(sub)}
              </h3>
              {members.map(partRow)}
            </div>
          ) : (
            members.map(partRow)
          ),
        ),
      };
    }),
    {
      id: "cores",
      label: t("ridepod.cores"),
      title: t("ridepod.cores"),
      subtitle: build.core ? t("ridepod.inUse", { name: build.core.name }) : undefined,
      children: cores.map((c) => {
        const cost = xpPrice(c.sources);
        return (
          <div key={c.id} className="flex min-h-11 items-start gap-3 rounded-md px-2 py-2">
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <Ref href={dbHref("ridepodCore", c.id)}>{c.name}</Ref>
                {c.id === have && (
                  <span className={cn(badgeClass, "text-muted-foreground")}>
                    {t("ridepod.yours")}
                  </span>
                )}
                {c.id === build.core?.id && c.id !== have && (
                  <span className={cn(badgeClass, "bg-accent text-accent-foreground")}>
                    {t("ridepod.needed")}
                  </span>
                )}
              </span>
              {cost !== undefined && (
                <span className="text-muted-foreground text-xs">
                  {t("ridepod.coreExp", { xp: num(cost) })}
                </span>
              )}
            </span>
            <span className="shrink-0 text-right text-xs tabular-nums">
              <span className="block whitespace-nowrap">
                {t("ridepod.capacity", { n: c.capacity })}
              </span>
              <span className="block whitespace-nowrap">
                {t("ridepod.coreArmor", { n: c.armorCapacity })}
              </span>
            </span>
          </div>
        );
      }),
    },
  ];

  const jumpTo = (cat: Category) => {
    const el = document.getElementById(`group-${cat}`);
    const trigger = el?.querySelector<HTMLButtonElement>("button[aria-expanded]");
    if (trigger?.getAttribute("aria-expanded") === "false") trigger.click();
    history.replaceState(history.state, "", `#${cat}`);
    requestAnimationFrame(() => el?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const totalXp = build.coresXp + build.kitsXp;
  const room = build.core ?? cores.at(-1)!;

  return (
    <TrackerLayout
      intro={t("ridepod.intro")}
      before={
        <>
          <section
            aria-labelledby="ridepod-build"
            className="bg-card shadow-sticker flex flex-col gap-4 rounded-xl border-2 p-4"
          >
            <h2 id="ridepod-build" className="font-heading text-lg font-extrabold">
              {t("ridepod.build")}
            </h2>
            <ul className="grid gap-2 sm:grid-cols-2">
              {SLOTS.map((s) => {
                const p = ridepodPart(chosen[s])!;
                return (
                  <li key={s} className="flex items-center gap-2 rounded-md border-2 px-3 py-2">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
                        {t(`ridepod.slot.${s}` as const)}
                      </span>
                      <span className="truncate text-sm font-semibold">{p.name}</span>
                    </span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {t("ridepod.capacity", { n: p.capacity })}
                    </span>
                    <button
                      type="button"
                      onClick={() => jumpTo(categoryOf(p))}
                      className="hover:bg-muted rounded-md border-2 px-2 py-1 text-xs font-semibold"
                      aria-label={t("ridepod.changeSlot", {
                        slot: t(`ridepod.slot.${s}` as const),
                      })}
                    >
                      {t("ridepod.change")}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-semibold">{t("ridepod.kits")}</span>
                <input
                  type="number"
                  min={0}
                  max={maxShieldKits}
                  value={kits}
                  onChange={(e) => setKits(Number.parseInt(e.target.value, 10) || 0)}
                  className={selectClass}
                />
                <span className="text-muted-foreground text-xs">
                  {t("ridepod.kitsHelp", { n: SHIELD_KIT_ARMOR, max: maxShieldKits })}
                </span>
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-semibold">{t("ridepod.haveCore")}</span>
                <select
                  value={have}
                  onChange={(e) => setHave(e.target.value)}
                  className={selectClass}
                >
                  {cores.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <dl className="grid gap-3 border-t-2 pt-4 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <dt className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
                  {t("ridepod.coreNeeded")}
                </dt>
                <dd className="font-heading text-xl font-extrabold">
                  {build.core ? (
                    <Ref href={dbHref("ridepodCore", build.core.id)}>{build.core.name}</Ref>
                  ) : (
                    <span className="text-destructive">{t("ridepod.noCore")}</span>
                  )}
                </dd>
              </div>
              <div className="flex flex-col gap-1.5">
                <dt className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
                  {t("ridepod.used")}
                </dt>
                <dd className="flex flex-col gap-1.5">
                  <span className="font-heading text-xl font-extrabold tabular-nums">
                    {build.capacity}{" "}
                    <span className="text-muted-foreground text-base">/ {room.capacity}</span>
                  </span>
                  <ProgressBar
                    label={t("ridepod.used")}
                    percent={Math.min(100, Math.round((build.capacity / room.capacity) * 100))}
                    className="h-2.5 border-2"
                  />
                </dd>
              </div>
              <div className="flex flex-col gap-1.5">
                <dt className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
                  {t("ridepod.xpNeeded")}
                </dt>
                <dd className="flex flex-col gap-0.5">
                  <span className="font-heading text-xl font-extrabold tabular-nums">
                    {t("ridepod.xp", { n: num(totalXp) })}
                  </span>
                  {build.coresXp > 0 && (
                    <span className="text-muted-foreground text-xs">
                      {t("ridepod.xpCores", { n: num(build.coresXp) })}
                    </span>
                  )}
                  {build.kitsXp > 0 && (
                    <span className="text-muted-foreground text-xs">
                      {t("ridepod.xpKits", { n: num(build.kitsXp) })}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
            <ul className="text-muted-foreground flex flex-col gap-1 text-xs">
              <li>
                {t("ridepod.defense", {
                  armor: build.armor,
                  kits: build.kitArmor,
                  cap: room.armorCapacity,
                })}
              </li>
              {build.partsXp > 0 && <li>{t("ridepod.xpParts", { n: num(build.partsXp) })}</li>}
              <li>{t("ridepod.xpNote")}</li>
            </ul>
          </section>
          {readyCount > 0 && (
            <p className="bg-accent text-accent-foreground w-fit rounded-md border-2 px-3 py-1.5 text-sm font-semibold">
              {t("ridepod.readyCount", { n: readyCount })}
            </p>
          )}
        </>
      }
      groups={groups}
    />
  );
}

/** A part to choose for its slot: a round toggle, the part's name and its facts. */
function SelectRow({
  selected,
  onSelect,
  selectLabel,
  label,
  badges,
  detail,
  aside,
  action,
}: {
  selected: boolean;
  onSelect: () => void;
  selectLabel: string;
  label: ReactNode;
  badges?: ReactNode;
  detail?: ReactNode;
  aside?: ReactNode;
  /** A button at the end of the row (add to the shopping list). */
  action?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex min-h-11 items-start gap-3 rounded-md px-2 py-2",
        selected ? "bg-primary/10 ring-primary ring-2 ring-inset" : "hover:bg-muted/50",
      )}
    >
      <button
        type="button"
        aria-pressed={selected}
        aria-label={selectLabel}
        onClick={onSelect}
        className={cn(
          "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2",
          selected && "bg-primary text-primary-foreground border-primary",
        )}
      >
        {selected && <CheckIcon className="size-3.5" strokeWidth={3} aria-hidden />}
      </button>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {label}
          {badges}
        </span>
        {detail ? <span className="text-muted-foreground text-xs">{detail}</span> : null}
      </span>
      {aside ? <span className="shrink-0 text-right text-xs tabular-nums">{aside}</span> : null}
      {action ? <span className="shrink-0">{action}</span> : null}
    </div>
  );
}

/** What the materials cost to buy, and which ones no shop sells. */
function MaterialsLine({ cost }: { cost: MaterialCost }) {
  const t = useTranslations();
  const notSold = joined(
    cost.notSold.map((id) => <Ref href={dbHref("item", id)}>{names.items[id] ?? id}</Ref>),
    ", ",
  );
  return (
    <span className="block">
      {cost.notSold.length === 0 ? (
        t("ridepod.materialsCost", { gilda: num(cost.gilda) })
      ) : cost.gilda > 0 ? (
        <>
          {t("ridepod.materialsCostSome", { gilda: num(cost.gilda) })} {notSold}
        </>
      ) : (
        <>
          {t("ridepod.materialsNotSold")} {notSold}
        </>
      )}
    </span>
  );
}
