// What a dungeon's map shows of each floor when it is pressed, worked out when the page is built
// (it reads the whole game data, so islands must not import it): its ABS and gilda, medals, seal and
// enemies, keyed as the map's linked shapes are (`floor:<id>`).
import type { MapDetail } from "@/components/db/places/detail-card";
import { useTranslations } from "@/i18n";
import { num } from "@/lib/app/format";
import type { Section } from "@/lib/gamedata/types";
import { floorDetail, names } from "@/lib/db/data";
import { dbHref, sectionHref } from "@/lib/db/routes";

const time = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Each floor's details, numbered as the map numbers them, in play order. */
export function floorDetails(floors: Section[]): Record<string, MapDetail> {
  const t = useTranslations();
  return Object.fromEntries(
    floors.map((s, i): [string, MapDetail] => {
      const d = floorDetail[s.id];
      // An enemy once, however many areas of the floor it is in.
      const enemies = new Map<string, number>();
      for (const e of d?.enemies ?? [])
        enemies.set(e.enemyId, (enemies.get(e.enemyId) ?? 0) + e.count);
      return [
        `floor:${s.id}`,
        {
          title: `${i + 1}. ${s.title}`,
          href: sectionHref(s),
          kinds: [
            t("reference.chapterShort", { n: s.chapterNumber }),
            s.type === "boss" && t("section.kind.boss"),
            s.room,
          ].filter((x): x is string => !!x),
          facts: [
            d && d.totals.abs > 0 && { label: t("db.abs"), value: num(d.totals.abs) },
            d && d.totals.gilda > 0 && { label: t("db.gilda"), value: num(d.totals.gilda) },
            s.medalTimeAttackSeconds && {
              label: t("medal.time-attack"),
              value: time(s.medalTimeAttackSeconds),
            },
            s.medalFishingCentimeters && {
              label: t("medal.fishing"),
              value: `${s.medalFishingCentimeters} cm`,
            },
            s.timeLimitSeconds && { label: t("db.timeLimit"), value: time(s.timeLimitSeconds) },
          ].filter((x): x is { label: string; value: string } => !!x),
          chips: [
            s.medalClearGoal &&
              `${t("medal.clear-goal")}: ${t(`clearGoal.${s.medalClearGoal}` as const)}`,
            s.restriction && t(`db.seal.${s.restriction}` as const),
            s.hasGeostone && t("section.geostone"),
          ].filter((x): x is string => !!x),
          list: {
            title: t("section.enemies"),
            rows: [...enemies].map(([id, count]) => ({
              name: names.enemies[id] ?? id,
              href: dbHref("enemy", id),
              aside: `×${count}`,
            })),
          },
        },
      ];
    }),
  );
}
