import { useTranslations } from "@/i18n";
import { useQueryChoice, useQueryText } from "@/lib/app/url";
import { fishing } from "@/lib/gamedata/fishing";
import { fishOf, fishWeight, heaviestFish, lengthRange } from "@/lib/minigames/fishing";
import { Input } from "@/components/ui/input";
import { num } from "@/lib/app/format";
import { Detail, matches, Row, Section } from "../kit";
import { FishRef, FishSelect } from "./parts";

const FISH_IDS = fishing.fish.map((f) => f.id);
/** Grams as kilograms with one decimal, as the weigh-in totals them. */
const kg = (g: number) => `${(g / 1000).toFixed(1)} kg`;

/**
 * A catch's weight from its species and length, and every species by how heavy its big catches
 * are, for the Fishing Contest's weigh-in (the three heaviest of ten fish count).
 */
export function WeightCards({ needle }: { needle: string }) {
  const t = useTranslations();
  const [id, setId] = useQueryChoice("weigh", FISH_IDS, "kaji");
  const f = fishOf(id)!;
  const range = lengthRange(f);
  const [cmText, setCm] = useQueryText("cm");
  const cm = Number(cmText) > 0 ? Number(cmText) : range.median;
  const ranked = heaviestFish().filter((x) => matches(needle, x.name));
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Section title={t("fishing.weight.calculator")}>
        <li className="flex flex-col gap-2 px-3 py-2">
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <FishSelect label={t("fishing.weight.fish")} value={id} onChange={setId} />
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              className="w-24"
              aria-label={t("fishing.weight.length")}
              value={cmText}
              placeholder={String(range.median)}
              onChange={(e) => setCm(e.target.value)}
            />
            {t("fishing.weight.cm")}
          </span>
          <p className="font-heading text-2xl font-extrabold tabular-nums">
            {kg(fishWeight(f, cm))}
          </p>
          <Detail>
            {t("fishing.weight.perCm", { name: f.name, g: f.gramsPerCentimeter })}{" "}
            {t("fishing.weight.range", {
              min: range.min,
              median: range.median,
              max: range.max,
            })}
          </Detail>
        </li>
      </Section>
      <Section title={t("fishing.weight.heaviest")} meta={t("fishing.weight.heaviestMeta")}>
        {ranked.map((x) => {
          const r = lengthRange(x);
          return (
            <Row key={x.id} title={<FishRef id={x.id} />} aside={kg(fishWeight(x, r.typicalMax))}>
              <Detail>
                {t("fishing.weight.row", {
                  usual: kg(fishWeight(x, r.median)),
                  max: kg(fishWeight(x, r.max)),
                  g: num(x.gramsPerCentimeter),
                })}
              </Detail>
            </Row>
          );
        })}
      </Section>
    </div>
  );
}
