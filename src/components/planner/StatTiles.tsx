import { STAT_KEYS, type StatKey, type Stats } from "@/lib/schemas";
import { useTranslations } from "@/i18n";

const whole = (v: string) => Math.max(0, Math.floor(Number(v) || 0));

/**
 * One number as a tile: a small label (and its maximum), the value large, and a bar against the
 * maximum when there is one. The target's and the start weapon's stats, level, ABS and SP.
 */
export function NumberTile({
  label,
  value,
  max,
  ariaLabel,
  onChange,
}: {
  label: string;
  value: number;
  max?: number;
  ariaLabel?: string;
  onChange: (n: number) => void;
}) {
  const pct = max ? Math.round((Math.min(value, max) / max) * 100) : 0;
  return (
    <label className="bg-card focus-within:ring-ring flex flex-col gap-1 rounded-md border-2 px-2 pt-1 pb-1.5 focus-within:ring-2">
      <span className="text-muted-foreground flex items-baseline justify-between gap-1 text-[11px] font-semibold">
        <span className="truncate">{label}</span>
        {max !== undefined && (
          <span className="shrink-0 whitespace-nowrap tabular-nums">/{max}</span>
        )}
      </span>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        value={Number.isFinite(value) ? value : 0}
        aria-label={ariaLabel ?? label}
        onChange={(e) =>
          onChange(max === undefined ? whole(e.target.value) : Math.min(max, whole(e.target.value)))
        }
        className="w-full bg-transparent text-lg font-extrabold tabular-nums outline-none"
      />
      {max !== undefined && (
        <span aria-hidden className="bg-muted h-1.5 overflow-hidden rounded-full">
          <span className="bg-primary block h-full" style={{ width: `${pct}%` }} />
        </span>
      )}
    </label>
  );
}

/** The nine stats as a 3×3 grid of tiles, each against the weapon's maximum. */
export function StatTiles({
  stats,
  max,
  onChange,
  ariaLabel,
}: {
  stats: Stats;
  max: Stats;
  onChange: (s: Stats) => void;
  /** The input's accessible name (default: the stat's name). */
  ariaLabel?: (k: StatKey, label: string) => string;
}) {
  const t = useTranslations();
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {STAT_KEYS.map((k) => {
        const label = t(`stat.${k}` as const);
        return (
          <NumberTile
            key={k}
            label={label}
            value={stats[k]}
            max={max[k]}
            ariaLabel={ariaLabel?.(k, label)}
            onChange={(n) => onChange({ ...stats, [k]: n })}
          />
        );
      })}
    </div>
  );
}
