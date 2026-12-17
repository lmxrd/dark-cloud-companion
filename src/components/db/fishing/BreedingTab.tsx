import { useMemo } from "react";
import { useTranslations } from "@/i18n";
import { useQueryChoice } from "@/lib/app/url";
import { fishing } from "@/lib/gamedata/fishing";
import {
  baitsForStat,
  breedingOutcomes,
  RACING_STATS,
  type RacingStat,
} from "@/lib/minigames/fishing";
import { NativeSelect } from "@/components/ui/native-select";
import { Chip, Chips, Detail, Empty, matches, nameOf, Row, Section } from "../kit";
import { FishRef, ItemRef, raceText } from "./parts";

const FISH_IDS = fishing.fish.map((f) => f.id);
const fishById = new Map(fishing.fish.map((f) => [f.id, f]));
const byName = [...fishing.fish].sort((a, b) => a.name.localeCompare(b.name));

function FishSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <NativeSelect
      className="w-40"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {byName.map((f) => (
        <option key={f.id} value={f.id}>
          {f.name}
        </option>
      ))}
    </NativeSelect>
  );
}

/** A breeding calculator, the baits that train a fish for racing, and every pair by its outcome. */
export function BreedingTab({ needle }: { needle: string }) {
  const t = useTranslations();
  const [a, setA] = useQueryChoice("a", FISH_IDS, "baku-baku");
  const [b, setB] = useQueryChoice("b", FISH_IDS, "niler");
  const [stat, setStat] = useQueryChoice<RacingStat>("stat", RACING_STATS, "boost");
  const outcomes = breedingOutcomes(a, b);
  // By the fish that comes out: every pair that can produce it.
  const byChild = useMemo(() => {
    const m = new Map<string, [string, string][]>();
    for (const x of fishing.breeding)
      m.set(x.childId, [...(m.get(x.childId) ?? []), [x.parentAId, x.parentBId]]);
    return [...m].sort((p, q) => nameOf("fish", p[0]).localeCompare(nameOf("fish", q[0])));
  }, []);
  const shown = byChild
    .map(
      ([child, pairs]) =>
        [
          child,
          matches(needle, nameOf("fish", child))
            ? pairs
            : pairs.filter(([x, y]) => matches(needle, nameOf("fish", x), nameOf("fish", y))),
        ] as const,
    )
    .filter(([, pairs]) => pairs.length > 0);
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <Section title={t("fishing.breed.calculator")}>
          <li className="flex flex-col gap-2 px-3 py-2">
            <span className="flex flex-wrap items-center gap-2 text-sm">
              <FishSelect label={t("fishing.breed.first")} value={a} onChange={setA} />×
              <FishSelect label={t("fishing.breed.second")} value={b} onChange={setB} />
            </span>
            {outcomes.length ? (
              <>
                <span className="text-sm">
                  {t("fishing.breed.gives")}{" "}
                  <Chips>
                    {outcomes.map((id) => (
                      <Chip key={id} tone="accent">
                        <FishRef id={id} />
                      </Chip>
                    ))}
                  </Chips>
                </span>
                {outcomes.map((id) => (
                  <Detail key={id}>{raceText(t, fishById.get(id)!)}</Detail>
                ))}
              </>
            ) : (
              <Detail>{t("fishing.breed.nothing")}</Detail>
            )}
            <Detail>{t("fishing.breed.stats")}</Detail>
          </li>
        </Section>
        <Section title={t("fishing.race.trainer")}>
          <li className="flex flex-col gap-2 px-3 py-2">
            <NativeSelect
              className="w-40"
              aria-label={t("fishing.race.stat")}
              value={stat}
              onChange={(e) => setStat(e.target.value as RacingStat)}
            >
              {RACING_STATS.map((s) => (
                <option key={s} value={s}>
                  {s === "gender" ? t("fishing.race.gender") : t(`fishing.stat.${s}` as const)}
                </option>
              ))}
            </NativeSelect>
            <ul className="flex flex-col gap-1 text-sm">
              {baitsForStat(stat).map((x) => (
                <li key={x.itemId} className="flex flex-wrap items-center gap-2">
                  <ItemRef id={x.itemId} />
                  <Chip tone={x.change === "lower" ? "bad" : "good"}>
                    {t(`fishing.feed.${x.change}` as const, {
                      stat: t(`fishing.stat.${stat}` as const),
                    })}
                  </Chip>
                  {x.also.map((e) => (
                    <Chip key={e.stat} tone={e.change === "lower" ? "bad" : "good"}>
                      {t(`fishing.feed.${e.change}` as const, {
                        stat: t(`fishing.stat.${e.stat}` as const),
                      })}
                    </Chip>
                  ))}
                </li>
              ))}
            </ul>
            <Detail>{t("fishing.feedNote")}</Detail>
          </li>
        </Section>
      </div>
      {shown.length ? (
        <Section title={t("fishing.breed.all")} meta={t("fishing.breedingIntro")}>
          {shown.map(([child, pairs]) => (
            <Row
              key={child}
              title={<FishRef id={child} />}
              aside={t("fishing.pairs", { n: pairs.length })}
            >
              <Detail>
                {pairs.map(([x, y], i) => (
                  <span key={i}>
                    {i > 0 && " · "}
                    <FishRef id={x} /> × <FishRef id={y} />
                  </span>
                ))}
              </Detail>
            </Row>
          ))}
        </Section>
      ) : (
        <Empty>{t("reference.noMatch")}</Empty>
      )}
    </>
  );
}
