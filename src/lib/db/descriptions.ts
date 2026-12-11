/**
 * Search-result descriptions for the pages of single things, from each thing's own facts ("Chronicle 2
 * in Dark Cloud 2 (Dark Chronicle): Monica's sword, Attack 150 to 300, built up from Chronicle Sword…"),
 * so that no two pages read alike. Build time only: reads the whole database (`./data`).
 */
import { useTranslations } from "@/i18n";
import { num } from "@/lib/site/format";
import type { Enemy, Item, Section, Shop, Sources, Weapon } from "@/lib/game/data/types";
import type { Dungeon, Npc } from "@/lib/game/data/types";
import { byId, floorDetail, inventionsUsingItem, names, sectionsOfDungeon } from "./data";

const t = useTranslations();

/** "A", "A and B", "A, B and C", "A, B, C and more". */
function list(xs: (string | undefined)[], max = 3): string {
  const all = [...new Set(xs.filter((x): x is string => !!x))];
  const shown = all.slice(0, max);
  if (all.length > max) return `${shown.join(", ")} ${t("seo.d.andMore")}`;
  if (shown.length <= 1) return shown.join("");
  return `${shown.slice(0, -1).join(", ")} ${t("seo.d.and")} ${shown.at(-1)}`;
}

const sentence = (name: string, facts: string[]) =>
  facts.length ? t("seo.d.sentence", { name, facts: facts.join("; ") }) : t("seo.d.bare", { name });

/** How a thing is had, most telling first: shops, drops, dungeons, rewards. */
function sourceFacts(s: Sources): string[] {
  const out: string[] = [];
  const shop = s.shops?.[0];
  if (shop) {
    const name = byId.shop.get(shop.shopId)?.name ?? names.shops[shop.shopId];
    const currency = byId.shop.get(shop.shopId)?.currency ?? "gilda";
    out.push(
      shop.price != null
        ? t("seo.d.soldFor", {
            shop: name,
            price: num(shop.price),
            currency: t(`seo.d.currency.${currency}` as const),
          })
        : t("seo.d.sold", { shop: name }),
    );
  }
  if (s.drops?.length)
    out.push(t("seo.d.droppedBy", { list: list(s.drops.map((d) => names.enemies[d.enemyId])) }));
  if (s.dungeons?.length)
    out.push(t("seo.d.foundIn", { list: list(s.dungeons.map((d) => names.dungeons[d])) }));
  if (s.sectionRewards?.length)
    out.push(
      t("seo.d.rewardOn", { list: list(s.sectionRewards.map((r) => names.sections[r.sectionId])) }),
    );
  if (s.inventions?.length) out.push(t("seo.d.invented"));
  if (s.startingEquipment?.length) out.push(t("seo.d.starting"));
  return out.slice(0, 2);
}

export function weaponDescription(w: Weapon): string {
  const facts = [
    t("seo.d.weaponKind", {
      owner: t(`seo.character.${w.character}` as const),
      type: t(`seo.d.type.${w.type}` as const),
      tier: w.tier ?? "",
      base: num(w.baseAttack),
      max: num(w.maxAttack),
    }),
  ];
  const from = w.sources.buildUpFrom ?? [];
  if (from.length)
    facts.push(t("seo.d.builtFrom", { list: list(from.map((id) => names.weapons[id])) }));
  facts.push(
    w.buildsInto.length
      ? t("seo.d.buildsInto", { list: list(w.buildsInto.map((id) => names.weapons[id])) })
      : t("seo.d.final"),
  );
  if (w.abilities.length)
    facts.push(t("seo.d.abilities", { list: list(w.abilities.map((id) => names.abilities[id])) }));
  if (!from.length) facts.push(...sourceFacts(w.sources).slice(0, 1));
  return sentence(w.name, facts);
}

export function itemDescription(i: Item): string {
  const facts = sourceFacts(i.sources);
  const inventions = inventionsUsingItem.get(i.id) ?? [];
  if (inventions.length)
    facts.push(t("seo.d.usedIn", { list: list(inventions.map((x) => x.name)) }));
  return sentence(i.name, facts);
}

/** The attributes and weapon kinds an enemy takes most damage from (150% or more). */
const WEAKNESS = {
  effectivenessFlame: "stat.fl",
  effectivenessChill: "stat.ch",
  effectivenessLightning: "stat.li",
  effectivenessCyclone: "stat.cy",
  effectivenessSmash: "stat.sm",
  effectivenessExorcism: "stat.ex",
  effectivenessBeast: "stat.be",
  effectivenessScale: "stat.sc",
  effectivenessWrench: "seo.d.type.wrench",
  effectivenessSword: "seo.d.type.sword",
  effectivenessGun: "seo.d.type.gun",
  effectivenessBeam: "seo.d.beam",
  effectivenessGrenade: "seo.d.grenade",
  effectivenessMagic: "seo.d.magic",
} as const;

export function enemyDescription(e: Enemy): string {
  const facts: string[] = [];
  if (e.hp != null)
    facts.push(
      t("seo.d.enemyStats", { hp: num(e.hp), abs: num(e.abs ?? 0), gilda: num(e.gilda ?? 0) }),
    );
  const weak = Object.entries(WEAKNESS)
    .map(([field, key]) => ({ key, value: (e as Record<string, unknown>)[field] }))
    .filter(
      (x): x is { key: (typeof WEAKNESS)[keyof typeof WEAKNESS]; value: number } =>
        typeof x.value === "number" && x.value >= 150,
    )
    .sort((a, b) => b.value - a.value);
  if (weak.length) facts.push(t("seo.d.weakTo", { list: list(weak.map((w) => t(w.key))) }));
  if (e.drops.length)
    facts.push(t("seo.d.drops", { list: list(e.drops.map((d) => names.items[d.itemId])) }));
  if (e.sections.length)
    facts.push(
      t("seo.d.on", {
        list: list(
          e.sections.map((s) => names.sections[s.sectionId]),
          2,
        ),
      }),
    );
  return sentence(e.name, facts);
}

export function floorDescription(s: Section): string {
  const facts: string[] = [];
  const dungeon = s.dungeonId ? names.dungeons[s.dungeonId] : undefined;
  facts.push(
    dungeon
      ? t("seo.d.floorOf", { dungeon, chapter: s.chapterNumber })
      : t("seo.d.chapter", { chapter: s.chapterNumber }),
  );
  const detail = floorDetail[s.id];
  if (detail?.enemies.length)
    facts.push(
      t("seo.d.enemies", {
        list: list(
          detail.enemies.map((e) => names.enemies[e.enemyId]),
          4,
        ),
      }),
    );
  if (s.medalTimeAttackSeconds != null) {
    const m = Math.floor(s.medalTimeAttackSeconds / 60);
    const sec = String(s.medalTimeAttackSeconds % 60).padStart(2, "0");
    facts.push(t("seo.d.timeMedal", { time: `${m}:${sec}` }));
  }
  if (s.medalClearGoal) facts.push(t("seo.d.goal", { goal: s.medalClearGoal }));
  return sentence(s.title, facts);
}

export function dungeonDescription(d: Dungeon): string {
  const sections = sectionsOfDungeon.get(d.id) ?? [];
  const floors = sections.filter((s) => s.type === "dungeon").length;
  const bosses = sections.filter((s) => s.type === "boss").map((s) => s.title);
  const facts = [t("seo.d.dungeonFloors", { chapter: d.chapterNumber, floors })];
  if (bosses.length) facts.push(t("seo.d.bosses", { list: list(bosses) }));
  return sentence(d.name, facts);
}

export function personDescription(n: Npc): string {
  const facts: string[] = [];
  const town = n.homeTownId ? names.towns[n.homeTownId] : undefined;
  if (town) facts.push(t("seo.d.livesIn", { town }));
  const recruit = byId.recruit.get(n.id);
  if (recruit) facts.push(t("seo.d.joins", { chapter: recruit.chapterNumber }));
  if (n.skills.length) facts.push(t("seo.d.skills", { list: list(n.skills.map((s) => s.name)) }));
  return sentence(n.name, facts);
}

export function shopDescription(s: Shop): string {
  const facts: string[] = [];
  if (s.townId) facts.push(t("seo.d.inTown", { town: names.towns[s.townId] }));
  const wares = s.stock.map((x) =>
    x.itemId ? names.items[x.itemId] : x.weaponId ? names.weapons[x.weaponId] : undefined,
  );
  if (wares.length) facts.push(t("seo.d.sells", { list: list(wares, 4) }));
  return sentence(s.name, facts);
}
