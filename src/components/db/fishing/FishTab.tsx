import { useTranslations } from "@/i18n";
import { fishing } from "@/lib/gamedata/fishing";
import { misc } from "@/lib/gamedata/misc";
import { bestPerSpot, fishChapter, goalsForFish, pairsFor } from "@/lib/minigames/fishing";
import { Chip, Chips, Detail, directed, Empty, matches, nameOf, Ref, Row, Section } from "../kit";
import type { SortDir } from "../kit";
import { dbHref } from "@/lib/db/routes";
import { MatchLine, SpotRef, spotName } from "./parts";
import { spotOf, spotKey } from "@/lib/minigames/fishing";

const trophyOf = new Map(misc.trophies.filter((x) => x.fishId).map((x) => [x.fishId!, x]));

/** Every fish: where it bites with the best bait there, what asks for it, how it's bred. */
export function FishTab({
  needle,
  sort,
  dir,
}: {
  needle: string;
  sort: "chapter" | "name";
  dir: SortDir;
}) {
  const t = useTranslations();
  const shown = fishing.fish
    .filter((f) =>
      matches(
        needle,
        f.name,
        ...f.habitats.map((h) => spotName(spotOf(spotKey(h))!)),
        ...f.tackle.map((id) => nameOf("items", id)),
      ),
    )
    .sort(
      directed(
        (a, b) =>
          (sort === "chapter" ? fishChapter(a) - fishChapter(b) : 0) ||
          a.name.localeCompare(b.name),
        dir,
      ),
    );
  if (!shown.length) return <Empty>{t("reference.noMatch")}</Empty>;
  return (
    <Section title={t("fishing.tab.fish")} meta={t("reference.count", { n: shown.length })}>
      {shown.map((f) => {
        const trophy = trophyOf.get(f.id);
        const best = bestPerSpot(f.id);
        const goals = goalsForFish(f.id);
        const medals = goals.filter((g) => g.kind === "medal").length;
        const pairs = pairsFor(f.id).length;
        return (
          <Row
            key={f.id}
            title={
              <span className="flex flex-wrap items-center gap-1.5">
                <Ref href={dbHref("fish", f.id)}>{f.name}</Ref>
                <Chip>{t("reference.chapterShort", { n: fishChapter(f) })}</Chip>
                {trophy && <Chip tone="accent">{t(`trophy.${trophy.tier}` as const)}</Chip>}
                {f.fpPerCentimeter !== undefined && (
                  <span title={t("fishing.fpPerCmTip")}>
                    <Chip>{t("fishing.fpPerCm", { n: f.fpPerCentimeter.toFixed(1) })}</Chip>
                  </span>
                )}
              </span>
            }
          >
            {f.rejectIn && (
              <Detail>
                {t("fishing.rejects", { water: t(`fishing.water.${f.rejectIn}` as const) })}
              </Detail>
            )}
            <ul className="flex flex-col gap-1.5">
              {best.map((m) => (
                <li key={m.spot.key} className="flex flex-col gap-0.5">
                  <span className="text-xs font-semibold">
                    <SpotRef spot={m.spot} />
                  </span>
                  <MatchLine match={m} />
                </li>
              ))}
            </ul>
            {(goals.length > 0 || pairs > 0) && (
              <Chips>
                {goals.map(
                  (g, i) =>
                    g.kind === "recruit" && (
                      <Chip key={i} tone="accent">
                        {g.centimeters
                          ? t("fishing.wantedBy", {
                              who: nameOf("npcs", g.npcId),
                              cm: g.centimeters,
                            })
                          : nameOf("npcs", g.npcId)}
                      </Chip>
                    ),
                )}
                {trophy && <Chip>{t("fishing.trophy", { name: trophy.name })}</Chip>}
                {medals > 0 && <Chip>{t("fishing.medalsHere", { n: medals })}</Chip>}
                {pairs > 0 && <Chip tone="dashed">{t("fishing.bredFromPairs", { n: pairs })}</Chip>}
              </Chips>
            )}
          </Row>
        );
      })}
    </Section>
  );
}
