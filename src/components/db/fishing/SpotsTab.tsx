import { useTranslations } from "@/i18n";
import { useQueryChoice } from "@/lib/app/url";
import { fishing } from "@/lib/gamedata/fishing";
import { baitMatches, fishOf, spots } from "@/lib/minigames/fishing";
import { NativeSelect } from "@/components/ui/native-select";
import { Chip, Detail, Empty, matches, nameOf, Row, Section } from "../kit";
import { FishRef, Hours, ItemRef, MatchLine, Refs, SpotRef, spotName } from "./parts";

const FISH_IDS = fishing.fish.map((f) => f.id);
const CHAPTERS = ["1", "2", "3", "4", "5", "6", "7", "8"] as const;

/** The bait matcher (a fish's spots and baits, the fewest others first), then every spot. */
export function SpotsTab({ needle }: { needle: string }) {
  const t = useTranslations();
  const [fishId, setFish] = useQueryChoice("fish", FISH_IDS, "nonky");
  const [upTo, setUpTo] = useQueryChoice("ch", CHAPTERS, "8");
  const found = baitMatches(fishId, Number(upTo));
  const shown = spots.filter((s) =>
    matches(needle, spotName(s), ...s.fish.map((x) => nameOf("fish", x.fishId))),
  );
  return (
    <>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-base font-extrabold tracking-tight">
            {t("fishing.matcher")}
          </h2>
          <span className="flex items-center gap-2">
            <NativeSelect
              className="w-40"
              aria-label={t("fishing.matcher.fish")}
              value={fishId}
              onChange={(e) => setFish(e.target.value)}
            >
              {[...fishing.fish]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
            </NativeSelect>
            <NativeSelect
              className="w-44"
              aria-label={t("fishing.matcher.chapter")}
              value={upTo}
              onChange={(e) => setUpTo(e.target.value as (typeof CHAPTERS)[number])}
            >
              {CHAPTERS.map((c) => (
                <option key={c} value={c}>
                  {t("fishing.matcher.upTo", { n: c })}
                </option>
              ))}
            </NativeSelect>
          </span>
        </div>
        <p className="text-muted-foreground text-xs">{t("fishing.matcher.note")}</p>
        <ul className="bg-card flex flex-col divide-y-2 overflow-hidden rounded-lg border-2">
          {found.length ? (
            found.map((m, i) => (
              <Row
                key={`${m.spot.key}-${i}`}
                title={<SpotRef spot={m.spot} />}
                aside={
                  <Chip tone={m.biters.length === 1 ? "accent" : "plain"}>
                    {t("fishing.matcher.canBite", { n: m.biters.length })}
                  </Chip>
                }
              >
                <MatchLine match={m} />
              </Row>
            ))
          ) : (
            <li className="px-3 py-2">
              <Empty>{t("fishing.matcher.none", { fish: nameOf("fish", fishId), n: upTo })}</Empty>
            </li>
          )}
        </ul>
      </div>
      {shown.length ? (
        <Section title={t("fishing.tab.spots")} meta={t("reference.count", { n: shown.length })}>
          {shown.map((s) => (
            <Row
              key={s.key}
              title={<SpotRef spot={s} />}
              aside={<Chip>{t("reference.chapterShort", { n: s.chapter })}</Chip>}
            >
              <ul className="flex flex-col gap-1">
                {s.fish.map((x) => {
                  const f = fishOf(x.fishId)!;
                  return (
                    <li key={x.fishId} className="flex flex-wrap items-center gap-x-2 text-xs">
                      <span className="font-semibold">
                        <FishRef id={x.fishId} />
                      </span>
                      <Hours spot={s} fishId={x.fishId} />
                      <Detail>
                        {f.rejectIn ? (
                          t("fishing.anyBait")
                        ) : (
                          <Refs ids={f.tackle} of={(id) => <ItemRef id={id} />} />
                        )}
                      </Detail>
                    </li>
                  );
                })}
              </ul>
            </Row>
          ))}
        </Section>
      ) : (
        <Empty>{t("reference.noMatch")}</Empty>
      )}
    </>
  );
}
