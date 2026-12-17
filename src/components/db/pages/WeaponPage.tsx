import { guidePath } from "@/lib/app/base";
import { num } from "@/lib/app/format";
import type { ReactNode } from "react";
import { useTranslations } from "@/i18n";
import { STAT_KEYS } from "@/lib/weapons/schemas";
import type { Weapon } from "@/lib/gamedata/types";
import { names, trophiesFor, weapons, withChests } from "@/lib/db/data";
import { dbHref } from "@/lib/db/routes";
import { weaponById, weaponData } from "@/lib/planner/inputs/sources";
import { finalWeaponIds } from "@/lib/planner/inputs/graph";
import { weaponGuides } from "@/lib/plans/builtin";
import { familyOf } from "@/lib/weapons/map";
import { BuildUpMap } from "@/components/weapons/BuildUpMap";
import { cn } from "cn";
import {
  Chip,
  Chips,
  DetailBlock,
  DetailPage,
  DetailSection,
  Detail,
  Hero,
  Ref,
  Row,
} from "../kit";
import { SectionRef, sourceRows } from "../sources";

/** A weapon: stats, its build-up line, what to kill first, where to get it and who uses it. */
export function WeaponPage({
  weapon: w,
  actions,
  absRange,
}: {
  weapon: Weapon;
  actions?: ReactNode;
  /** The ABS calculator (an island). */
  absRange?: ReactNode;
}) {
  const t = useTranslations();
  const pw = weaponById.get(w.id)!;
  const isFinal = finalWeaponIds.includes(w.id);
  // Each stat's base and maximum, Durability after Attack, as the weapon comes when bought or found.
  const statRows = STAT_KEYS.map((k) => ({
    key: k,
    label: t(`stat.${k}` as const),
    base: pw.startStats[k],
    max: pw.maxStats[k],
  }));
  const scale = Math.max(1, ...statRows.map((r) => r.max));
  // Everything this weapon is built from or into, on one map.
  const mapWeapons = weaponData.weapons.map((x) => ({
    id: x.id,
    tier: x.tier ?? 1,
    buildsInto: x.buildsUpTo,
  }));
  const related = familyOf(w.id, mapWeapons);
  const family = weaponData.weapons.filter((x) => related.has(x.id));
  const guides = weaponGuides.filter((g) =>
    g.steps.some((s) => s.build?.weaponId === w.id || s.buildUp?.weaponId === w.id),
  );
  const trophies = trophiesFor.weapon.get(w.id) ?? [];

  return (
    <DetailPage>
      <Hero
        kinds={[
          <span
            className={cn(
              "-mx-2 rounded-full px-2",
              w.character === "max"
                ? "bg-primary text-primary-foreground"
                : "bg-secondary text-secondary-foreground",
            )}
          >
            {t(`weapons.${w.character}` as const)}
          </span>,
          t(`weapon.type.${w.type}` as const),
          isFinal && `★ ${t("weapons.final")}`,
        ].filter(Boolean)}
        gameId={w.gameId}
        title={w.name}
        nameJa={w.nameJa}
        description={w.description}
        facts={[
          { label: t("db.tier"), value: w.tier },
          { label: t("weapons.baseAbs"), value: w.baseAbs },
          { label: t("weapons.spPerLevel"), value: w.synthPointsPerLevel },
          w.combo && { label: t("weapons.combo"), value: w.combo },
          { label: t("weapons.durability"), value: `≤ ${w.maxDurability}` },
          w.baseWhp != null && { label: t("db.whp"), value: w.baseWhp },
          w.sellPrice != null && {
            label: t("db.sellsFor"),
            value: t("items.gilda", { n: num(w.sellPrice) }),
          },
        ]}
        actions={actions}
      >
        <Chips>
          {w.abilities.length ? (
            w.abilities.map((a) => (
              <Chip key={a} tone="accent">
                <Ref href={dbHref("ability", a)}>{names.abilities[a]}</Ref>
              </Chip>
            ))
          ) : (
            <Detail>{t("db.noAbilities")}</Detail>
          )}
          {pw.gunType && (
            <Chip tone="dashed">
              {t("weapons.gunType")}: {pw.gunType}
            </Chip>
          )}
        </Chips>
        {w.attackByTime?.map((r) => (
          <Detail key={r.fromHour}>
            {t("weapons.attackByTime", {
              from: r.fromHour,
              to: r.toHour,
              percent: r.percent,
              at: Math.floor((pw.startStats.at * r.percent) / 100),
              max: Math.floor((pw.maxStats.at * r.percent) / 100),
            })}
          </Detail>
        ))}
      </Hero>

      <DetailBlock title={t("weapons.statsTitle")}>
        <ul className="bg-card flex flex-col gap-2 rounded-lg border-2 p-3">
          {statRows.map((r) => (
            <li
              key={r.key}
              className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-2 text-sm"
            >
              <span className="text-muted-foreground truncate text-xs font-semibold">
                {r.label}
              </span>
              <span className="bg-muted relative h-3 rounded-full" aria-hidden>
                <span
                  className="border-border absolute inset-y-0 left-0 rounded-full border-2 border-dashed"
                  style={{ width: `${(100 * r.max) / scale}%` }}
                />
                <span
                  className="bg-primary absolute inset-y-0 left-0 rounded-full"
                  style={{ width: `${(100 * r.base) / scale}%` }}
                />
              </span>
              <span className="text-right text-xs tabular-nums">
                <b>{r.base}</b> / {r.max}
              </span>
            </li>
          ))}
        </ul>
      </DetailBlock>

      <DetailBlock title={t("db.buildUpMap")} meta={t("db.buildUpMapMeta")}>
        <BuildUpMap weapons={family} current={w.id} label={t("db.buildUpMap")} />
      </DetailBlock>

      <DetailSection
        title={t("db.killFirst")}
        rows={w.killRequirements.map((id) => (
          <Row
            key={id}
            title={<Ref href={dbHref("enemy", id)}>{names.enemies[id]}</Ref>}
            aside={t("reference.chapterShort", { n: weapons.killEnemyChapters[id] ?? "?" })}
          >
            {weapons.killEnemySections[id] && (
              <Detail>
                {t("db.firstOn")} <SectionRef id={weapons.killEnemySections[id]} />
              </Detail>
            )}
          </Row>
        ))}
      />

      <DetailSection
        title={t("db.whereToGet")}
        rows={sourceRows(t, { ...withChests("weapon", w.id, w.sources), buildUpFrom: undefined })}
      />

      {absRange && <DetailBlock title={t("db.absTitle")}>{absRange}</DetailBlock>}

      <DetailSection
        title={t("db.inGuides")}
        rows={guides.map((g) => (
          <Row key={g.id} title={<Ref href={guidePath(g)}>{g.title}</Ref>} />
        ))}
      />

      <DetailSection
        title={t("db.trophies")}
        rows={trophies.map((x) => (
          <Row key={x.id} title={x.name} aside={<Chip>{t(`trophy.${x.tier}` as const)}</Chip>}>
            <Detail>{x.description}</Detail>
          </Row>
        ))}
      />
    </DetailPage>
  );
}
