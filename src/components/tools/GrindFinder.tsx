import { useId, useMemo, useState } from "react";
import { cn } from "cn";
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Segmented } from "@/components/planner/Segmented";
import { StatGrid } from "@/components/planner/StatRows";
import { WeaponSelect } from "@/components/planner/WeaponSelect";
import { useActiveGuides } from "@/components/tracking/useActiveGuides";
import { useTranslations, type Translate } from "@/i18n";
import { withBase } from "@/lib/app/base";
import { num } from "@/lib/app/format";
import { dbHref } from "@/lib/db/routes";
import { chapterById, chapterLabel, chapters } from "@/lib/gamedata/checklist/data";
import { firstIncompleteChapter } from "@/lib/guide/view/dashboard";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { comboHits, weaponDamageKind } from "@/lib/weapons/goals";
import {
  bestFloors,
  type FloorScore,
  type GrindData,
  type GrindFloor,
  type Reward,
} from "@/lib/weapons/grind";
import { COMBOS, MOST_HITS } from "@/lib/weapons/hits";
import type { Stats } from "@/lib/weapons/schemas";

const COMBO_CHOICES = [1, 2, 3, 4, 5] as const;

/**
 * Where to grind: a weapon, its stats and how far the player is (a chapter, or the furthest floor
 * of it reached), and the (up to) three open
 * floors where it earns the most ABS or gilda for its combos (`bestFloors`). The floors and their
 * enemies come from the page, worked out at build time (`lib/db/grind.ts`).
 */
export function GrindFinder({ data }: { data: GrindData }) {
  const t = useTranslations();
  const { profile, checks, guides } = useActiveGuides();
  const [weaponId, setWeaponId] = useState("battle-wrench");
  const [stats, setStats] = useState<Stats>(() => getWeapon("battle-wrench").baseStats);
  /** How far the player is, picked here; until then the profile's current chapter, as Tracking picks it. */
  const [picked, setPicked] = useState<Spot | null>(null);
  const [reward, setReward] = useState<Reward>("abs");
  const [combos, setCombos] = useState<number>(COMBOS);

  const current = chapterById.get(
    profile.dashboard.currentChapter ?? firstIncompleteChapter(guides, checks),
  );
  const groups = useMemo(() => progressGroups(data, t), [data, t]);
  const spot =
    picked ?? groups.flatMap((g) => g.items).find((x) => x.chapter === (current?.number ?? 1))!;
  const { chapter, position: reached } = spot;
  const weapon = getWeapon(weaponId);

  const best = useMemo(
    () =>
      bestFloors(data, {
        kind: weaponDamageKind(weaponId),
        comboHits: comboHits(weaponId),
        stats,
        chapter,
        reached,
        combos,
        reward,
      }),
    [data, weaponId, stats, chapter, reached, combos, reward],
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <section
        className="bg-card flex flex-col gap-3 rounded-lg border-2 p-4"
        aria-label={t("grind.inputs")}
      >
        <h2 className="font-heading font-extrabold tracking-tight">{t("grind.inputs")}</h2>
        <Label className="flex flex-col items-start gap-1">
          {t("grind.weapon")}
          <WeaponSelect
            className="w-full"
            value={weaponId}
            onChange={(id) => {
              setWeaponId(id);
              setStats(getWeapon(id).baseStats);
            }}
          />
        </Label>
        <StatGrid
          stats={stats}
          max={weapon.maxStats}
          onChange={setStats}
          ariaLabel={(_, label) => t("grind.statOf", { stat: label })}
        />
        <ProgressPicker groups={groups} value={spot} onChange={setPicked} />
        <Segmented
          label={t("grind.reward")}
          value={reward}
          options={[
            { value: "abs", label: t("grind.abs") },
            { value: "gilda", label: t("grind.gilda") },
          ]}
          onChange={setReward}
        />
        <Label className="flex flex-col items-start gap-1">
          {t("grind.combos")}
          <NativeSelect
            className="w-full"
            value={String(combos)}
            onChange={(e) => setCombos(Number(e.target.value))}
          >
            {COMBO_CHOICES.map((n) => (
              <option key={n} value={n}>
                {t("grind.combosN", { n })}
              </option>
            ))}
          </NativeSelect>
        </Label>
      </section>

      <section className="flex flex-col gap-3" aria-label={t("grind.results")}>
        <h2 className="font-heading font-extrabold tracking-tight">{t("grind.results")}</h2>
        {best.length ? (
          <ol className="flex flex-col gap-3">
            {best.map((s, i) => (
              <FloorCard key={s.floor.id} rank={i + 1} score={s} reward={reward} />
            ))}
          </ol>
        ) : (
          <p className="text-muted-foreground bg-card rounded-lg border-2 p-4 text-sm">
            {t("grind.none", { n: combos })}
          </p>
        )}
        <p className="text-muted-foreground text-xs">{t("grind.how")}</p>
      </section>
    </div>
  );
}

function FloorCard({ rank, score, reward }: { rank: number; score: FloorScore; reward: Reward }) {
  const t = useTranslations();
  const { floor } = score;
  const unit = reward === "abs" ? t("grind.abs") : t("grind.gilda");
  const ch = chapters.find((c) => c.number === floor.chapter);
  return (
    <li className="bg-card shadow-sticker flex flex-col gap-3 rounded-lg border-2 p-4">
      <div className="flex items-baseline gap-3">
        <span className="font-heading text-muted-foreground text-2xl font-extrabold tabular-nums">
          {rank}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <a
            href={withBase(dbHref("floor", floor.id))}
            className="font-heading truncate text-lg font-extrabold tracking-tight underline-offset-2 hover:underline"
          >
            {floorName(t, floor)}
          </a>
          <span className="text-muted-foreground text-xs">
            {floor.floorNumber ? `${floor.title} · ` : ""}
            {ch ? chapterLabel(ch) : ""}
          </span>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <Fact label={t("grind.perVisit", { unit })} value={num(score.kept)} />
        <Fact label={t("grind.perCombo", { unit })} value={num(Math.round(score.perCombo))} />
        <Fact
          label={t("grind.kept", { unit })}
          value={`${Math.round(score.total ? (score.kept / score.total) * 100 : 0)}%`}
        />
        <Fact label={t("grind.avgCombos")} value={score.combos.toFixed(1)} />
      </dl>
      <table className="w-full text-sm tabular-nums">
        <thead className="text-muted-foreground text-xs">
          <tr>
            <th className="text-left font-medium">{t("grind.enemy")}</th>
            <th className="text-right font-medium">{t("grind.hits")}</th>
            <th className="text-right font-medium">{unit}</th>
          </tr>
        </thead>
        <tbody>
          {score.enemies.map((e) => (
            <tr key={e.name} className={cn("border-t", !e.beaten && "text-muted-foreground")}>
              <td className="py-1">
                {e.count}× {e.name}
                {!e.beaten && (
                  <span className="text-destructive ml-2 text-xs">{t("grind.notBeaten")}</span>
                )}
              </td>
              <td className="py-1 text-right">{e.hits >= MOST_HITS ? "—" : e.hits}</td>
              <td className="py-1 text-right">{num(e.reward)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </li>
  );
}

/** A point of the story to pick: the whole of a chapter, or the furthest floor of it reached. */
interface Spot {
  value: string;
  label: string;
  chapter: number;
  /** The floor's play order; none for the whole chapter. */
  position?: number;
}

/**
 * Every floor, grouped by chapter, each group led by the whole chapter: for searching by a floor's
 * name.
 */
function progressGroups(data: GrindData, t: Translate): { value: string; items: Spot[] }[] {
  return chapters.map((c) => {
    const floors = data.floors
      .filter((f) => f.chapter === c.number)
      .sort((a, b) => a.position - b.position);
    // A chapter's dungeon goes without saying, unless it has floors in several (chapter 6).
    const several = new Set(floors.map((f) => f.dungeon)).size > 1;
    return {
      value: chapterLabel(c),
      items: [
        {
          value: `chapter:${c.number}`,
          label: t("grind.wholeChapter", { chapter: chapterLabel(c) }),
          chapter: c.number,
        },
        ...floors.map((f) => {
          const name = f.floorNumber
            ? t("grind.floorInChapter", { n: f.floorNumber, title: f.title })
            : f.title;
          return {
            value: f.id,
            label: several ? t("grind.floorInDungeon", { floor: name, dungeon: f.dungeon }) : name,
            chapter: c.number,
            position: f.position,
          };
        }),
      ],
    };
  });
}

/** How far the player is: one field to search every floor by name, grouped by chapter. */
function ProgressPicker({
  groups,
  value,
  onChange,
}: {
  groups: { value: string; items: Spot[] }[];
  value: Spot;
  onChange: (spot: Spot) => void;
}) {
  const t = useTranslations();
  const id = useId();
  return (
    <div className="flex flex-col items-start gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {t("grind.reached")}
      </label>
      <Combobox
        items={groups}
        value={value}
        onValueChange={(v) => v && onChange(v)}
        itemToStringLabel={(x) => x.label}
        isItemEqualToValue={(a, b) => a.value === b.value}
      >
        <ComboboxInput id={id} placeholder={t("grind.searchFloor")} />
        <ComboboxContent>
          <ComboboxEmpty>{t("grind.noFloor")}</ComboboxEmpty>
          <ComboboxList>
            {(group: { value: string; items: Spot[] }) => (
              <ComboboxGroup key={group.value} items={group.items}>
                <ComboboxGroupLabel>{group.value}</ComboboxGroupLabel>
                <ComboboxCollection>
                  {(x: Spot) => (
                    <ComboboxItem key={x.value} value={x}>
                      {x.label}
                    </ComboboxItem>
                  )}
                </ComboboxCollection>
              </ComboboxGroup>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}

/** A floor as the game numbers it in its dungeon ("Starlight Canyon 7"), or its title. */
const floorName = (t: Translate, f: GrindFloor) =>
  f.floorNumber ? t("grind.floorName", { dungeon: f.dungeon, n: f.floorNumber }) : f.title;

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="font-heading text-lg font-extrabold tabular-nums">{value}</dd>
    </div>
  );
}
