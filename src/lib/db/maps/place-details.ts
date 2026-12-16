// What a town's map shows of each thing pinned on it (a photo, a person, a fishing spot, a shop) when
// it is pressed, worked out when the page is built (it reads the whole game data, so islands must not
// import it), keyed as the map's pins are (`<kind>:<id>`).
import type { MapDetail } from "@/components/db/places/detail-card";
import { useTranslations } from "@/i18n";
import type { PlacePin } from "@/lib/db/places";
import { collectables, fishInTown, misc, names, shops } from "@/lib/db/data";
import { dbHref, dbListHref } from "@/lib/db/routes";

/** The details of each of a town's pins. */
export function placeDetails(townId: string, pins: PlacePin[]): Record<string, MapDetail> {
  const t = useTranslations();
  const town = names.towns[townId] ?? townId;
  const detail = (p: PlacePin): MapDetail | undefined => {
    switch (p.kind) {
      case "photo": {
        const ph = collectables.photos.find((x) => x.id === p.id);
        if (!ph) return undefined;
        return {
          title: ph.name,
          href: p.href,
          kinds: [
            t(`db.photoType.${ph.type}` as const),
            ph.chapterNumber ? t("reference.chapterShort", { n: ph.chapterNumber }) : undefined,
            ph.missable ? t("db.missable") : undefined,
            ph.onlyChance ? t("db.onlyChance") : undefined,
          ].filter((x): x is string => !!x),
          facts: [
            { label: t("db.points"), value: String(ph.points) },
            ...(ph.fromHour != null && ph.toHour != null
              ? [
                  {
                    label: t("db.hours"),
                    value: t("fishing.hours", { from: ph.fromHour, to: ph.toHour }),
                  },
                ]
              : []),
          ],
          chips: ph.ghost ? [t("db.ghost")] : [],
          ...(ph.type === "scoop" && ph.notes?.length
            ? { list: { title: t("db.whereAndHow"), rows: ph.notes.map((n) => ({ name: n })) } }
            : {}),
        };
      }
      case "person": {
        const n = misc.npcs.find((x) => x.id === p.id);
        return {
          title: p.name,
          href: p.href,
          kinds: [t("db.kind.npc"), town],
          facts: [],
          chips: [],
          ...(n?.skills.length
            ? { list: { title: t("db.skills"), rows: n.skills.map((s) => ({ name: s.name })) } }
            : {}),
        };
      }
      case "fishing": {
        const fish = (fishInTown.get(townId) ?? []).filter((f) =>
          f.habitats.some((h) => h.townId === townId && (h.spot ?? "") === p.id),
        );
        return {
          title: String(p.id || town),
          href: dbListHref("fishing"),
          kinds: [t("fishing.title"), town],
          facts: [],
          chips: [],
          list: {
            title: t("fishing.tab.fish"),
            rows: fish.map((f) => ({ name: f.name, href: dbHref("fish", f.id) })),
          },
        };
      }
      case "shop": {
        const s = shops.shops.find((x) => x.id === p.id);
        if (!s) return undefined;
        return {
          title: s.name,
          href: p.href,
          kinds: [t("db.kind.shop"), town],
          facts: [
            ...(s.npcId ? [{ label: t("db.keeper"), value: names.npcs[s.npcId] ?? s.npcId }] : []),
            { label: t("db.paysIn"), value: t(`db.currency.${s.currency}` as const) },
            { label: t("db.things"), value: String(s.stock.length) },
          ],
          chips: [],
        };
      }
    }
  };
  return Object.fromEntries(
    pins.flatMap((p) => {
      const d = detail(p);
      return d ? [[`${p.kind}:${p.id}`, d]] : [];
    }),
  );
}
