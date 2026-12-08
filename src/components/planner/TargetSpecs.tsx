import { cn } from "cn";
import { STAT_KEYS, type Stats } from "@/lib/schemas";
import { useTranslations } from "@/i18n";
import { getWeapon } from "@/lib/planner/sources";
import { StatTiles } from "./StatTiles";

/**
 * Required specs for the finished weapon: a Min / Max / Custom preset control over a 3×3 grid of
 * stat tiles (value plus a bar against the weapon's maximum), and the level.
 */
export function TargetSpecs({
  weaponId,
  stats,
  level,
  onStats,
  onLevel,
}: {
  weaponId: string;
  stats: Stats;
  level: number;
  onStats: (s: Stats) => void;
  onLevel: (n: number) => void;
}) {
  const t = useTranslations();
  const weapon = getWeapon(weaponId);
  const max = weapon.maxStats;
  const equals = (s: Stats) => STAT_KEYS.every((k) => stats[k] === s[k]);
  const preset = equals(weapon.maxStats) ? "max" : equals(weapon.baseStats) ? "min" : "custom";
  const segment = (active: boolean) =>
    cn(
      "flex-1 rounded-[5px] border-2 px-3 py-1 text-xs font-semibold",
      active ? "bg-card shadow-sticker-sm" : "text-muted-foreground border-transparent",
    );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold">{t("planner.targetStats")}</span>
        <div
          role="group"
          aria-label={t("planner.specsPreset")}
          className="bg-muted/60 flex rounded-lg border-2 p-0.5"
        >
          <button
            type="button"
            title={t("planner.specs.minHint")}
            aria-pressed={preset === "min"}
            onClick={() => onStats({ ...weapon.baseStats })}
            className={segment(preset === "min")}
          >
            {t("planner.specs.min")}
          </button>
          <button
            type="button"
            title={t("planner.specs.maxHint")}
            aria-pressed={preset === "max"}
            onClick={() => onStats({ ...weapon.maxStats })}
            className={segment(preset === "max")}
          >
            {t("planner.specs.max")}
          </button>
          <span aria-hidden className={segment(preset === "custom")}>
            {t("planner.specs.custom")}
          </span>
        </div>
      </div>
      <StatTiles
        stats={stats}
        max={max}
        onChange={onStats}
        ariaLabel={(k, label) => `${label} ≤ ${max[k]}`}
      />
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>{t("planner.targetLevel")}</span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={99}
          value={level}
          onChange={(e) =>
            onLevel(Math.min(99, Math.max(0, Math.floor(Number(e.target.value) || 0))))
          }
          className="bg-card w-20 rounded-md border-2 px-2 py-1 text-right tabular-nums"
        />
      </label>
      <p className="text-muted-foreground text-xs">{t("planner.targetSpecsHint")}</p>
    </div>
  );
}
