import { useId, useMemo } from "react";
import { Gate } from "@/components/Gate";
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
import { clock, num } from "@/lib/app/format";
import { dbHref } from "@/lib/db/routes";
import { chapterById, chapterLabel, chapters } from "@/lib/gamedata/checklist/data";
import { firstIncompleteChapter } from "@/lib/guide/view/dashboard";
import { getWeapon, weaponById } from "@/lib/planner/inputs/sources";
import { setQuery, useQueryChoice, useQueryParam } from "@/lib/app/url";
import { parseStats, statsParam } from "@/lib/weapons/grind-link";
import { comboHits, hasCombo, weaponDamageKind } from "@/lib/weapons/goals";
import {
  bestFloors,
  SECONDS_PER_COMBO_HIT,
  SECONDS_PER_SHOT,
  type FloorScore,
  type GrindData,
  type Reward,
} from "@/lib/weapons/grind";
import { COMBOS, MOST_HITS } from "@/lib/weapons/hits";

const COMBO_CHOICES = ["1", "2", "3", "4", "5"] as const;
/** The hits allowed for a weapon without combos (guns, armbands), which fire single shots. */
const HIT_CHOICES = ["5", "10", "15", "20", "25", "30"] as const;
/** 5 to 10 hits with a sidearm is about as long as 2 to 3 combos (asked 2026-12-20). */
const DEFAULT_HITS = "10";
const DEFAULT_WEAPON = "battle-wrench";

/**
 * Where to grind: a weapon, its stats and the furthest floor reached, and the (up to) three open
 * floors where it earns the most ABS or gilda for its combos (`bestFloors`). The floors and their
 * enemies come from the page, worked out at build time (`lib/db/grind.ts`); what is set is in the
 * address (`lib/weapons/grind-link.ts`).
 */
export function GrindFinder({ data }: { data: GrindData }) {
  const t = useTranslations();
  const { profile, checks, guides } = useActiveGuides();
  // Everything set here is in the address (`grindHref`), so that a weapon's stats anywhere in the
  // app can open the tool set to them.
  const w = useQueryParam("w");
  const weaponId = weaponById.has(w) ? w : DEFAULT_WEAPON;
  const weapon = getWeapon(weaponId);
  const stats = parseStats(useQueryParam("s"), weapon.maxStats) ?? weapon.startStats;
  const floorId = useQueryParam("floor");
  const [reward, setReward] = useQueryChoice<Reward>("for", ["abs", "gilda"], "abs");
  const [combosText, setCombos] = useQueryChoice("combos", COMBO_CHOICES, String(COMBOS));
  const [hitsText, setHits] = useQueryChoice("hits", HIT_CHOICES, DEFAULT_HITS);
  // Guns and armbands have no combo: they are scored per hit, the limit a number of hits.
  const combo = hasCombo(weaponId);
  const perCombo = combo ? comboHits(weaponId) : 1;
  const combos = combo ? Number(combosText) : Number(hitsText);

  const current = chapterById.get(
    profile.dashboard.currentChapter ?? firstIncompleteChapter(guides, checks),
  );
  const groups = useMemo(() => progressGroups(data, t), [data, t]);
  // The furthest floor reached, as set; else the last floor of the profile's current chapter (as
  // Tracking picks it), or of the last chapter before it with floors.
  const spots = groups.flatMap((g) => g.items);
  const spot =
    spots.find((x) => x.value === floorId) ??
    spots.findLast((x) => x.chapter <= (current?.number ?? 1)) ??
    spots[0]!;
  const { chapter, position: reached } = spot;

  const best = useMemo(
    () =>
      bestFloors(data, {
        kind: weaponDamageKind(weaponId),
        comboHits: perCombo,
        stats,
        chapter,
        reached,
        combos,
        reward,
        secondsPerHit: combo ? SECONDS_PER_COMBO_HIT : SECONDS_PER_SHOT,
      }),
    [data, weaponId, combo, perCombo, stats, chapter, reached, combos, reward],
  );

  return (
    <Gate on={["url", "state"]} className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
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
            onChange={(id) => setQuery({ w: id === DEFAULT_WEAPON ? null : id, s: null })}
          />
        </Label>
        <StatGrid
          stats={stats}
          max={weapon.maxStats}
          onChange={(next) =>
            setQuery(
              { w: weaponId === DEFAULT_WEAPON ? null : weaponId, s: statsParam(next) },
              { replace: true },
            )
          }
          ariaLabel={(_, label) => t("grind.statOf", { stat: label })}
        />
        <ProgressPicker
          groups={groups}
          value={spot}
          onChange={(x) => setQuery({ floor: x.value }, { replace: true })}
        />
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
          {combo ? (
            <NativeSelect
              className="w-full"
              value={combosText}
              onChange={(e) => setCombos(e.target.value as (typeof COMBO_CHOICES)[number])}
            >
              {COMBO_CHOICES.map((n) => (
                <option key={n} value={n}>
                  {t("grind.combosN", { n })}
                </option>
              ))}
            </NativeSelect>
          ) : (
            <NativeSelect
              className="w-full"
              value={hitsText}
              onChange={(e) => setHits(e.target.value as (typeof HIT_CHOICES)[number])}
            >
              {HIT_CHOICES.map((n) => (
                <option key={n} value={n}>
                  {t("grind.hitsN", { n })}
                </option>
              ))}
            </NativeSelect>
          )}
        </Label>
      </section>

      <section className="flex flex-col gap-3" aria-label={t("grind.results")}>
        <h2 className="font-heading font-extrabold tracking-tight">{t("grind.results")}</h2>
        {best.length ? (
          <ol className="flex flex-col gap-3">
            {best.map((s, i) => (
              <FloorCard key={s.floor.id} rank={i + 1} score={s} reward={reward} combo={combo} />
            ))}
          </ol>
        ) : (
          <p className="text-muted-foreground bg-card rounded-lg border-2 p-4 text-sm">
            {combo ? t("grind.none", { n: combos }) : t("grind.noneHits", { n: combos })}
          </p>
        )}
        <p className="text-muted-foreground text-xs">{t("grind.how")}</p>
      </section>
    </Gate>
  );
}

function FloorCard({
  rank,
  score,
  reward,
  combo,
}: {
  rank: number;
  score: FloorScore;
  reward: Reward;
  /** Whether the weapon strikes in combos: without, the Combos column is left out. */
  combo: boolean;
}) {
  const t = useTranslations();
  const { floor } = score;
  const unit = reward === "abs" ? t("grind.abs") : t("grind.gilda");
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
            {floor.title}
          </a>
          <span className="text-muted-foreground text-xs">{floor.dungeon}</span>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <Fact label={t("grind.perVisit", { unit })} value={num(score.kept)} />
        <Fact label={t("grind.perMinute", { unit })} value={num(Math.round(score.perMinute))} />
        <Fact
          label={t("grind.visitTime")}
          value={t("grind.minutes", { n: Math.round(score.minutes ?? 0) })}
          hint={
            floor.medalSeconds &&
            t("grind.medalTime", {
              time: clock(floor.medalSeconds),
              hits: clock(Math.round(score.hitSeconds)),
            })
          }
        />
        <Fact
          label={t("grind.kept", { unit })}
          value={`${Math.round(score.total ? (score.kept / score.total) * 100 : 0)}%`}
        />
      </dl>
      <table className="w-full text-sm tabular-nums">
        <thead className="text-muted-foreground text-xs">
          <tr>
            <th className="text-left font-medium">{t("grind.enemy")}</th>
            <th className="text-right font-medium">{t("grind.hits")}</th>
            {combo && <th className="text-right font-medium">{t("grind.combosCol")}</th>}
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
              {combo && <td className="py-1 text-right">{e.hits >= MOST_HITS ? "—" : e.combos}</td>}
              <td className="py-1 text-right">{num(e.reward)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </li>
  );
}

/** A floor to pick as the furthest reached. */
interface Spot {
  value: string;
  label: string;
  chapter: number;
  /** The floor's play order in its chapter. */
  position: number;
}

/** Every floor, grouped by chapter (chapters with none left out): for searching by its name. */
function progressGroups(data: GrindData, t: Translate): { value: string; items: Spot[] }[] {
  return chapters
    .map((c) => {
      const floors = data.floors
        .filter((f) => f.chapter === c.number)
        .sort((a, b) => a.position - b.position);
      // A chapter's dungeon goes without saying, unless it has floors in several (chapter 6).
      const several = new Set(floors.map((f) => f.dungeon)).size > 1;
      return {
        value: chapterLabel(c),
        items: floors.map((f) => {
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
      };
    })
    .filter((g) => g.items.length);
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
function Fact({ label, value, hint }: { label: string; value: string; hint?: string | 0 }) {
  return (
    <div className="flex flex-col">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="font-heading text-lg font-extrabold tabular-nums">{value}</dd>
      {hint ? <dd className="text-muted-foreground text-xs">{hint}</dd> : null}
    </div>
  );
}
