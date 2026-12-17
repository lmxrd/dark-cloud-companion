// "Where to get it": every way to get an item, weapon or Ridepod part, as linked rows. Server only.
import type { ReactNode } from "react";
import type { Sources } from "@/lib/gamedata/types";
import { useTranslations } from "@/i18n";
import { byId, chapterOf, collectables, floorBefore, names } from "@/lib/db/data";
import { chapterHref, dbHref, dbListHref, FLOOR_TYPES, sectionHref } from "@/lib/db/routes";
import { Detail, Ref, Row } from "./kit";
import { num } from "@/lib/app/format";
import { TOWN_MAPS } from "@/lib/db/maps/town-maps";
import { pickupPin, type TownMap } from "@/lib/db/maps/shapes";
import { MapPopover } from "./places/MapPopover";

/** A link to a section: its floor page, or its chapter. */
export function SectionRef({ id }: { id: string }) {
  const s = byId.section.get(id);
  return s ? <Ref href={sectionHref(s)}>{s.title}</Ref> : <>{id}</>;
}

/**
 * When something of a section can first be had, said by the game's own milestones and not by the
 * walkthrough's section names: on a dungeon floor, after the floor before it, or from the start of
 * its chapter. `more` are further conditions ("until chapter 5").
 */
export function WhenRow({ sectionId, more = [] }: { sectionId: string; more?: string[] }) {
  const t = useTranslations();
  const s = byId.section.get(sectionId);
  if (!s) return null;
  const chapter = t("dash.chapterNumber", { n: s.chapterNumber });
  const floor = (FLOOR_TYPES as readonly string[]).includes(s.type);
  const before = floor ? undefined : floorBefore(s);
  const title = floor ? (
    <SectionRef id={s.id} />
  ) : before ? (
    <>
      {t("db.after")} <SectionRef id={before.id} />
    </>
  ) : (
    <Ref href={chapterHref(s.chapterNumber)}>{t("db.chapterStart", { n: s.chapterNumber })}</Ref>
  );
  const detail = [
    (floor || before) && chapter,
    floor && s.dungeonId && names.dungeons[s.dungeonId],
    ...more,
  ].filter(Boolean);
  return <Row title={title}>{detail.length > 0 && <Detail>{detail.join(" · ")}</Detail>}</Row>;
}

/** Up to `max` links, then "+n more". */
export function LinkList({ links, max = 4 }: { links: ReactNode[]; max?: number }) {
  const t = useTranslations();
  return (
    <span className="flex flex-wrap items-baseline gap-x-1">
      {links.slice(0, max).map((l, i) => (
        <span key={i}>
          {l}
          {i < Math.min(max, links.length) - 1 ? "," : ""}
        </span>
      ))}
      {links.length > max && (
        <span className="text-muted-foreground text-xs font-normal">
          {t("db.andMore", { n: links.length - max })}
        </span>
      )}
    </span>
  );
}

type Pickup = (typeof collectables.pickups)[number];
type MapLink = {
  townId: string;
  map: TownMap;
  spots: { at: [number, number]; level?: string }[];
};

/**
 * The places to link for some pickups, each once: a town with a map with all their spots on it, else
 * the first pickup of each town, section or chapter.
 */
function pickupLinks(pickups: Pickup[]) {
  const out = new Map<string, Pickup | MapLink>();
  for (const p of pickups) {
    const key = p.townId ?? p.sectionId ?? `ch${p.chapterNumber}`;
    const map = p.townId ? TOWN_MAPS[p.townId] : undefined;
    const pin = map && pickupPin(map, p.id);
    const spot = pin && { at: pin.at, level: pin.level };
    const had = out.get(key);
    if (p.townId && map && spot) {
      if (had && "spots" in had) had.spots.push(spot);
      else out.set(key, { townId: p.townId, map, spots: [spot] });
    } else if (!had) out.set(key, p);
  }
  return [...out.values()];
}

const currency = (t: ReturnType<typeof useTranslations>, shopId: string, n: number) =>
  t(`shops.currency.${byId.shop.get(shopId)?.currency ?? "gilda"}` as const, {
    n: num(n),
  });

/** One row per way to get something. */
export function sourceRows(t: ReturnType<typeof useTranslations>, s: Sources): ReactNode[] {
  const rows: ReactNode[] = [];
  for (const l of s.shops ?? []) {
    const shop = byId.shop.get(l.shopId);
    rows.push(
      <Row
        key={`shop-${l.shopId}`}
        tag={t("db.src.shop")}
        title={<Ref href={dbHref("shop", l.shopId)}>{names.shops[l.shopId]}</Ref>}
        aside={l.price != null && <b>{currency(t, l.shopId, l.price)}</b>}
      >
        <Detail>
          {[
            shop?.townId ? names.towns[shop.townId] : t("shops.sellers"),
            (l.fromChapterNumber ?? shop?.fromChapterNumber) &&
              t("reference.fromChapter", { n: l.fromChapterNumber ?? shop!.fromChapterNumber! }),
            l.untilChapterNumber && t("db.untilChapter", { n: l.untilChapterNumber }),
            l.purchaseLimit && t("shops.limit", { n: l.purchaseLimit }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </Detail>
      </Row>,
    );
  }
  for (const id of s.inventions ?? []) {
    const inv = byId.invention.get(id);
    rows.push(
      <Row
        key={`inv-${id}`}
        tag={t("db.src.invention")}
        title={<Ref href={dbHref("invention", id)}>{names.inventions[id]}</Ref>}
        aside={inv?.chapterNumber && t("reference.chapterShort", { n: inv.chapterNumber })}
      />,
    );
  }
  if (s.drops?.length)
    rows.push(
      <Row
        key="drops"
        tag={t("db.src.drop")}
        title={
          <LinkList
            links={s.drops.map((d) => (
              <>
                <Ref href={dbHref("enemy", d.enemyId)}>{names.enemies[d.enemyId]}</Ref>
                {d.method && d.method !== "drop" && (
                  <span className="text-muted-foreground font-normal">
                    {" "}
                    ({t(`bestiary.drop.${d.method}` as const)})
                  </span>
                )}
              </>
            ))}
          />
        }
      >
        <Detail>{t("db.enemies", { n: s.drops.length })}</Detail>
      </Row>,
    );
  const pickups = (s.pickups ?? []).map((id) => byId.pickup.get(id)).filter((p) => !!p);
  if (pickups.length)
    rows.push(
      <Row
        key="pickups"
        tag={t("db.src.pickup")}
        title={
          <LinkList
            max={8}
            links={pickupLinks(pickups).map((p) =>
              "spots" in p ? (
                <span className="inline-flex items-baseline gap-0.5">
                  <Ref href={dbHref("town", p.townId)}>{names.towns[p.townId]}</Ref>
                  <MapPopover
                    map={p.map}
                    spots={p.spots}
                    label={t("town.whereIn", { town: names.towns[p.townId] ?? "" })}
                  />
                </span>
              ) : p.townId ? (
                <Ref href={dbHref("town", p.townId)}>{names.towns[p.townId]}</Ref>
              ) : p.sectionId ? (
                <SectionRef id={p.sectionId} />
              ) : (
                t("reference.chapterShort", { n: p.chapterNumber ?? "?" })
              ),
            )}
          />
        }
      >
        <Detail>
          {t("db.pickups", { n: pickups.length })}
          {pickups.some((p) => p.missable) ? ` · ${t("db.someMissable")}` : ""}
        </Detail>
      </Row>,
    );
  // Chests: a row per dungeon, its floors that hold it and the best chance per chest.
  const chestDungeons = new Map<string, NonNullable<Sources["chests"]>>();
  for (const c of s.chests ?? []) {
    const d = byId.section.get(c.sectionId)?.dungeonId ?? "";
    chestDungeons.set(d, [...(chestDungeons.get(d) ?? []), c]);
  }
  for (const [d, cs] of chestDungeons) {
    const best = Math.max(...cs.map((c) => c.percent));
    const qty = [...new Set(cs.map((c) => c.quantity))].sort((a, b) => a - b);
    rows.push(
      <Row
        key={`chests-${d}`}
        tag={t("db.src.chest")}
        title={<Ref href={dbHref("dungeon", d)}>{names.dungeons[d]}</Ref>}
        aside={qty.some((q) => q > 1) && `×${qty.join("/")}`}
      >
        <Detail>
          {t("db.chestFloors", { n: cs.length, best: best < 1 ? "<1" : Math.round(best) })}
          {": "}
          <LinkList
            links={cs.map((c) => (
              <SectionRef id={c.sectionId} />
            ))}
          />
        </Detail>
      </Row>,
    );
  }
  for (const d of (s.dungeons ?? []).filter((d) => !chestDungeons.has(d)))
    rows.push(
      <Row
        key={`dungeon-${d}`}
        tag={t("db.src.chest")}
        title={<Ref href={dbHref("dungeon", d)}>{names.dungeons[d]}</Ref>}
      >
        <Detail>{t("db.randomChests")}</Detail>
      </Row>,
    );
  if (s.sphedaPrizes?.length)
    rows.push(
      <Row
        key="spheda"
        tag={t("db.src.spheda")}
        title={
          <LinkList
            links={s.sphedaPrizes.map((p) => (
              <SectionRef id={p.sectionId} />
            ))}
          />
        }
      >
        <Detail>{t("db.sphedaFloors", { n: s.sphedaPrizes.length })}</Detail>
      </Row>,
    );
  for (const r of s.sectionRewards ?? [])
    rows.push(
      <Row
        key={`reward-${r.sectionId}-${r.character ?? ""}`}
        tag={t("db.src.reward")}
        title={<SectionRef id={r.sectionId} />}
        aside={r.quantity > 1 && `×${r.quantity}`}
      >
        <Detail>
          {[
            r.character && t("db.forCharacter", { who: t(`weapons.${r.character}` as const) }),
            t("reference.chapterShort", { n: chapterOf(r.sectionId) ?? "?" }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </Detail>
      </Row>,
    );
  for (const r of s.georamaRewards ?? [])
    rows.push(
      <Row
        key={`georama-${r.townId}`}
        tag={t("db.src.georama")}
        title={<Ref href={dbHref("town", r.townId)}>{names.towns[r.townId]}</Ref>}
      >
        <Detail>{t("db.georamaReward")}</Detail>
      </Row>,
    );
  for (const p of s.contestPrizes ?? []) {
    const c = byId.contest.get(p.contestId);
    const cls = c?.classes.find((x) => x.id === p.classId);
    rows.push(
      <Row
        key={`contest-${p.contestId}-${p.classId ?? 0}-${p.place}-${p.prizeSet}`}
        tag={t("db.src.contest")}
        title={<Ref href={`${dbListHref("fishing")}?tab=contests`}>{c?.name ?? p.contestId}</Ref>}
        aside={p.quantity > 1 && `×${p.quantity}`}
      >
        <Detail>
          {[
            cls?.name,
            p.position != null
              ? t("fishing.placePrize", { place: p.place, n: p.position })
              : `${t("fishing.place", { n: p.place })} ${
                  p.prizeSet === "first-win" ? t("fishing.firstWin") : t("fishing.pool")
                }`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Detail>
      </Row>,
    );
  }
  for (const r of s.monsterRewards ?? [])
    rows.push(
      <Row
        key={`monster-${r.classId}-${r.level}`}
        tag={t("db.src.monster")}
        title={
          <Ref href={dbHref("monsterClass", r.classId)}>{names.monsterClasses[r.classId]}</Ref>
        }
      >
        <Detail>{t("db.monsterLevel", { n: r.level })}</Detail>
      </Row>,
    );
  for (const l of s.photoLevels ?? []) {
    const level = collectables.photoLevels.find((x) => x.level === l);
    rows.push(
      <Row
        key={`photo-${l}`}
        tag={t("db.src.photo")}
        title={
          <Ref href={`${dbListHref("inventions")}?tab=photos`}>{t("db.photoLevel", { n: l })}</Ref>
        }
      >
        {level && <Detail>{t("db.photoPoints", { n: level.minimumPoints })}</Detail>}
      </Row>,
    );
  }
  for (const g of s.recruitGifts ?? [])
    rows.push(
      <Row
        key={`gift-${g.npcId}`}
        tag={t("db.src.recruit")}
        title={<Ref href={dbHref("npc", g.npcId)}>{names.npcs[g.npcId]}</Ref>}
        aside={g.quantity > 1 && `×${g.quantity}`}
      >
        <Detail>{t(`db.gift.${g.moment}` as const)}</Detail>
      </Row>,
    );
  if (s.startingEquipment?.length)
    rows.push(
      <Row key="start" tag={t("db.src.start")} title={t("db.startingEquipment")}>
        <Detail>{s.startingEquipment.map((o) => t(`db.owner.${o}` as const)).join(", ")}</Detail>
      </Row>,
    );
  for (const w of s.buildUpFrom ?? [])
    rows.push(
      <Row
        key={`build-${w}`}
        tag={t("db.src.build")}
        title={<Ref href={dbHref("weapon", w)}>{names.weapons[w]}</Ref>}
      >
        <Detail>{t("db.buildUp")}</Detail>
      </Row>,
    );
  return rows;
}
