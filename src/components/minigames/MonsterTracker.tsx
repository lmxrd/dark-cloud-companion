import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { CheckIcon, LockIcon, Undo2Icon } from "lucide-react";
import { cn } from "cn";
import { useChecks, useProfile } from "@/lib/state/use-app-store";
import { useTranslations } from "@/i18n";
import { names, type MonsterForm } from "@/lib/gamedata";
import { monsters } from "@/lib/gamedata/monsters";
import { tick } from "@/lib/gamedata/checklist/ticks";
import { addShoppingGoal, setBadgeProgress, setChecked } from "@/lib/state/store";
import { openGroup, TrackerLayout, type TrackerGroup } from "./TrackerLayout";
import { Ref } from "@/components/db/kit";
import { dbHref, monsterFormHref } from "@/lib/db/routes";
import { fillSlots, joined, SLOTS } from "@/components/sentence";
import { AddToListButton } from "@/components/shopping/AddToListButton";
import { Button } from "@/components/ui/button";
import { num } from "@/lib/app/format";
import {
  badgeState,
  badgeTitle,
  gemstonesOf,
  levelRewards,
  MAX_MONSTER_LEVEL,
  monsterClasses,
  monsterForm,
  rewardLevels,
  type BadgeState,
} from "@/lib/minigames/monsters";

/** Notes on forms whose names mislead: one guide's other name, a name used twice. */
const FORM_NOTES: Record<string, "monsters.note.hunterFox" | "monsters.note.secondSpiderLady"> = {
  "rifle-wolf": "monsters.note.hunterFox",
  "spider-lady-2": "monsters.note.secondSpiderLady",
};

/** Every form of a class by how many evolutions it is from the first (0: the first form). */
function formsByStage(first: MonsterForm): MonsterForm[][] {
  const stages: MonsterForm[][] = [[first]];
  for (;;) {
    const next = [
      ...new Set(stages.at(-1)!.flatMap((f) => f.evolvesInto.map((e) => e.toId))),
    ].flatMap((id) => monsterForm(id) ?? []);
    if (!next.length) return stages;
    stages.push(next);
  }
}

/** Forms reachable from `form` (itself included). */
function reachable(form: MonsterForm, into = new Set<string>()): Set<string> {
  into.add(form.id);
  for (const e of form.evolvesInto) {
    const f = monsterForm(e.toId);
    if (f && !into.has(f.id)) reachable(f, into);
  }
  return into;
}

type FormStatus = "taken" | "current" | "option" | "later" | "closed";

const itemName = (id: string) => names.items[id] ?? id;

export function MonsterTracker() {
  const t = useTranslations();
  const checks = useChecks();
  const saved = useProfile().monsters;

  const rows = monsterClasses.map((c) => {
    const state = badgeState(c.id, saved?.[c.id])!;
    const owned = !!checks[tick.badge(c.id)];
    const mastered = state.mastered || !!checks[tick.mastered(c.id)];
    return { c, state, owned, mastered };
  });

  const gemstones = rows
    .filter((r) => r.mastered)
    .flatMap((r) => gemstonesOf(r.c.id))
    .reduce((n, g) => n + g.quantity, 0);
  const closest = rows
    .filter((r) => r.owned && !r.mastered && r.state.absToNext !== undefined)
    .sort((a, b) => a.state.absToNext! - b.state.absToNext!)
    .slice(0, 3);

  const groups: TrackerGroup[] = rows.map(({ c, state, owned, mastered }) => ({
    id: c.id,
    label: c.name,
    title: c.name,
    subtitle: !owned
      ? t("monsters.notOwned")
      : mastered
        ? t("monsters.masteredAs", { form: state.form.name })
        : t("monsters.levelForm", { level: state.level, form: state.form.name }),
    count: {
      done: [tick.badge(c.id), tick.mastered(c.id)].filter((id) => checks[id]).length,
      total: 2,
    },
    defaultOpen: !mastered,
    children: owned ? (
      <OwnedBadge classId={c.id} state={state} masteredTick={!!checks[tick.mastered(c.id)]} />
    ) : (
      <BadgeToGet classId={c.id} />
    ),
  }));

  return (
    <TrackerLayout
      totals={[
        {
          label: t("monsters.badges"),
          done: rows.filter((r) => r.owned).length,
          total: rows.length,
        },
        {
          label: t("monsters.masteredTotal"),
          done: rows.filter((r) => r.mastered).length,
          total: rows.length,
        },
      ]}
      before={
        <section
          aria-labelledby="monsters-next"
          className="bg-card flex flex-col gap-3 rounded-xl border-2 p-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="monsters-next" className="font-heading text-lg font-extrabold">
              {t("monsters.closest")}
            </h2>
            <span className="text-muted-foreground text-sm">
              {t("monsters.gemstones", { n: gemstones })}
            </span>
          </div>
          {closest.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t("monsters.closestNone")}</p>
          ) : (
            <ol className="flex flex-col gap-1.5">
              {closest.map(({ c, state }) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => openGroup(c.id)}
                    className="hover:bg-muted flex w-full flex-wrap items-baseline gap-x-2 rounded-md border-2 px-3 py-2 text-left text-sm"
                  >
                    <span className="font-semibold">{c.name}</span>
                    <span className="text-muted-foreground">
                      {t("monsters.levelForm", { level: state.level, form: state.form.name })}
                    </span>
                    <span className="ml-auto tabular-nums">
                      {state.absToNext === 0
                        ? t("monsters.ready", {
                            forms: state.next.map((n) => n.form.name).join(" / "),
                          })
                        : t("monsters.toGo", {
                            abs: num(state.absToNext!),
                            level: state.nextLevel!,
                          })}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          <p className="text-muted-foreground text-xs">{t("monsters.curve")}</p>
        </section>
      }
      groups={groups}
    />
  );
}

/** A badge not yet owned: how to get it, with its items for the shopping list. */
function BadgeToGet({ classId }: { classId: string }) {
  const t = useTranslations();
  const unlocks = monsters.unlocks.filter((u) => u.classId === classId);
  const capsule = "gift-capsule";
  return (
    <div className="flex flex-col gap-3 p-2">
      <h3 className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
        {t("monsters.howToGet")}
      </h3>
      <ul className="flex flex-col gap-2">
        {unlocks.map((u) => {
          const [item, enemy] = SLOTS;
          const links = [
            <Ref href={dbHref("item", u.itemId)}>{itemName(u.itemId)}</Ref>,
            u.enemyId ? (
              <Ref href={dbHref("enemy", u.enemyId)}>{names.enemies[u.enemyId]}</Ref>
            ) : (
              ""
            ),
          ];
          const text = fillSlots(
            u.method === "buy"
              ? t("monsters.unlock.buy", { item })
              : u.method === "gift"
                ? t("monsters.unlock.giftCapsule", { n: u.quantity ?? 1, item, enemy })
                : t("monsters.unlock.kill-with", { item, enemy }),
            links,
          );
          const qty = u.method === "gift" ? (u.quantity ?? 1) : 1;
          return (
            <li key={u.id} className="flex items-start gap-2 text-sm">
              <span className="flex-1">{text}</span>
              <AddToListButton
                name={u.method === "gift" ? `${qty}× ${itemName(u.itemId)}` : itemName(u.itemId)}
                onAdd={() => {
                  if (u.method === "gift")
                    addShoppingGoal({ kind: "item", name: itemName(capsule), qty: 1 });
                  addShoppingGoal({ kind: "item", name: itemName(u.itemId), qty });
                }}
              />
            </li>
          );
        })}
      </ul>
      <Button
        type="button"
        variant="outline"
        className="w-fit"
        onClick={() => setChecked(tick.badge(classId), true)}
      >
        {t("monsters.gotIt")}
      </Button>
      <FormsPreview classId={classId} />
    </div>
  );
}

/** The forms a class can take, for a badge not owned yet. */
function FormsPreview({ classId }: { classId: string }) {
  const state = badgeState(classId, undefined)!;
  return <EvolutionPath classId={classId} state={state} preview />;
}

/** An owned badge: its level, the evolution path with the choices left, and its rewards. */
function OwnedBadge({
  classId,
  state,
  masteredTick,
}: {
  classId: string;
  state: BadgeState;
  masteredTick: boolean;
}) {
  const t = useTranslations();
  const forms = state.path.slice(1).map((f) => f.id);
  const minLevel = levelOfLast(state);
  const setLevel = (level: number) =>
    setBadgeProgress(classId, {
      level: Math.min(MAX_MONSTER_LEVEL, Math.max(minLevel, level || minLevel)),
      forms,
    });
  const undo = () =>
    setBadgeProgress(
      classId,
      { level: state.level, forms: forms.slice(0, -1) },
      state.mastered ? { [tick.mastered(classId)]: false } : {},
    );
  return (
    <div className="flex flex-col gap-4 p-2">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-semibold">{t("monsters.level")}</span>
          <Input
            type="number"
            min={minLevel}
            max={MAX_MONSTER_LEVEL}
            value={state.level}
            onChange={(e) => setLevel(Number.parseInt(e.target.value, 10))}
            className="w-24"
          />
        </label>
        <p className="text-sm" aria-live="polite">
          {badgeTitle(classId, state.level) && (
            <span className="font-semibold">“{badgeTitle(classId, state.level)}” · </span>
          )}
          {state.mastered
            ? t("monsters.isMastered")
            : state.absToNext === 0
              ? t("monsters.readyChoose")
              : t("monsters.toGo", { abs: num(state.absToNext!), level: state.nextLevel! })}
        </p>
        <span className="ml-auto flex flex-wrap gap-2">
          {forms.length > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={undo}>
              <Undo2Icon data-icon="inline-start" />
              {t("monsters.undo")}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setChecked(tick.badge(classId), false)}
          >
            {t("monsters.notOwnedYet")}
          </Button>
        </span>
      </div>
      {masteredTick && !state.mastered && (
        <p className="bg-muted flex flex-wrap items-center gap-2 rounded-md px-3 py-2 text-xs">
          {t("monsters.markedMastered")}
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => setChecked(tick.mastered(classId), false)}
          >
            {t("monsters.notMastered")}
          </Button>
        </p>
      )}
      <EvolutionPath classId={classId} state={state} />
    </div>
  );
}

const levelOfLast = (state: BadgeState) => {
  const prev = state.path.at(-2);
  return prev?.evolvesInto.find((e) => e.toId === state.form.id)?.level ?? 1;
};

/** The class's forms as columns by evolution level, the badge's path through them, and the rewards. */
function EvolutionPath({
  classId,
  state,
  preview = false,
}: {
  classId: string;
  state: BadgeState;
  preview?: boolean;
}) {
  const t = useTranslations();
  const first = state.path[0]!;
  const stages = formsByStage(first);
  const levels = [1, ...rewardLevels(classId)];
  const taken = new Set(state.path.map((f) => f.id));
  const optionIds = new Set(state.next.map((n) => n.form.id));
  const later = new Set(state.next.flatMap((n) => [...reachable(n.form)]));
  later.forEach((id) => optionIds.has(id) && later.delete(id));
  const status = (f: MonsterForm): FormStatus =>
    preview
      ? f.id === first.id
        ? "current"
        : "later"
      : f.id === state.form.id
        ? "current"
        : taken.has(f.id)
          ? "taken"
          : optionIds.has(f.id)
            ? "option"
            : later.has(f.id)
              ? "later"
              : "closed";
  const evolve = (to: MonsterForm, level: number) => {
    const forms = [...state.path.slice(1).map((f) => f.id), to.id];
    const after = badgeState(classId, { level: Math.max(state.level, level), forms })!;
    setBadgeProgress(
      classId,
      { level: after.level, forms },
      {
        [tick.badge(classId)]: true,
        ...(after.mastered ? { [tick.mastered(classId)]: true } : {}),
      },
    );
  };

  return (
    <ol aria-label={t("monsters.forms")} className="grid gap-3 sm:grid-cols-4">
      {stages.map((forms, i) => {
        const level = levels[i] ?? 1;
        const received = !preview && state.path.length > i;
        const rewards = i > 0 ? levelRewards(classId, level) : [];
        return (
          <li key={level} className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-[11px] font-bold tracking-wider uppercase">
              {i === 0 ? t("monsters.start") : t("monsters.atLevel", { level })}
            </h3>
            <ul className="flex flex-col gap-2">
              {forms.map((f) => {
                const s = status(f);
                const evo = state.next.find((n) => n.form.id === f.id);
                return (
                  <li key={f.id}>
                    <FormCard form={f} status={s}>
                      {s === "option" && evo && (
                        <>
                          {evo.itemId && (
                            <span className="flex items-center gap-1 text-xs">
                              {fillSlots(
                                t("monsters.needs", { n: evo.quantity ?? 1, item: SLOTS[0] }),
                                [
                                  <Ref href={dbHref("item", evo.itemId)}>
                                    {itemName(evo.itemId)}
                                  </Ref>,
                                ],
                              )}
                              <AddToListButton
                                name={`${evo.quantity ?? 1}× ${itemName(evo.itemId)}`}
                                goal={{
                                  kind: "item",
                                  name: itemName(evo.itemId),
                                  qty: evo.quantity ?? 1,
                                }}
                              />
                            </span>
                          )}
                          <Button
                            type="button"
                            size="xs"
                            disabled={state.level < evo.level}
                            onClick={() => evolve(f, evo.level)}
                          >
                            {state.level < evo.level
                              ? t("monsters.evolveAt", { level: evo.level })
                              : t("monsters.evolve", { form: f.name })}
                          </Button>
                        </>
                      )}
                    </FormCard>
                  </li>
                );
              })}
            </ul>
            {rewards.length > 0 && (
              <p
                className={cn(
                  "flex items-start gap-1 text-xs",
                  received ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {received && <CheckIcon className="mt-px size-3.5 shrink-0" aria-hidden />}
                <span>
                  {received ? t("monsters.received") : t("monsters.gives")}{" "}
                  {joined(
                    rewards.map((r) => (
                      <Ref href={dbHref("item", r.itemId)}>
                        {r.quantity > 1 ? `${r.quantity}× ` : ""}
                        {itemName(r.itemId)}
                      </Ref>
                    )),
                    ", ",
                  )}
                </span>
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** One form: its name, stats and where it stands on the badge's path. */
function FormCard({
  form,
  status,
  children,
}: {
  form: MonsterForm;
  status: FormStatus;
  children?: ReactNode;
}) {
  const t = useTranslations();
  const note = FORM_NOTES[form.id];
  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-md border-2 px-2 py-1.5",
        status === "current" && "border-primary bg-primary/10",
        status === "taken" && "bg-muted/50",
        status === "option" && "border-dashed",
        status === "later" && "border-border/40 text-muted-foreground",
        status === "closed" && "border-border/30 text-muted-foreground line-through opacity-60",
      )}
    >
      <span className="flex items-center gap-1.5 text-sm font-semibold">
        {status === "taken" && <CheckIcon className="size-3.5 shrink-0" aria-hidden />}
        {status === "closed" && <LockIcon className="size-3.5 shrink-0" aria-hidden />}
        <Ref href={monsterFormHref(form.classId, form.id)}>{form.name}</Ref>
        <span className="sr-only">: {t(`monsters.status.${status}` as const)}</span>
      </span>
      <span className="text-muted-foreground font-mono text-[11px]">
        {t("monsters.stats", { atk: form.attack, def: form.defense })}
      </span>
      {note && <span className="text-muted-foreground text-[11px]">{t(note)}</span>}
      {children}
    </div>
  );
}
