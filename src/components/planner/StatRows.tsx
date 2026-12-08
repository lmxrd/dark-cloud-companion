import { STAT_KEYS, type StatKey, type Stats } from "@/lib/schemas";
import { useTranslations } from "@/i18n";

const whole = (v: string) => Math.max(0, Math.floor(Number(v) || 0));

/**
 * One number as a compact row: its name, a small field and its maximum, with a thin bar against the
 * maximum underneath when there is one. The target's and the start weapon's stats, level,
 * durability and SP.
 */
export function NumberRow({
  label,
  value,
  max,
  cap = max,
  ariaLabel,
  onChange,
}: {
  label: string;
  value: number;
  /** Shown as "/max" with a bar. */
  max?: number;
  /** The highest value the field takes (default `max`). */
  cap?: number;
  ariaLabel?: string;
  onChange: (n: number) => void;
}) {
  const pct = max ? Math.round((Math.min(value, max) / max) * 100) : 0;
  return (
    <label className="grid grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-x-2 gap-y-1 py-1 text-sm @md:grid-cols-[minmax(0,1fr)_4rem_2.5rem]">
      <span className="truncate font-semibold">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={cap}
        value={Number.isFinite(value) ? value : 0}
        aria-label={ariaLabel ?? label}
        onChange={(e) =>
          onChange(cap === undefined ? whole(e.target.value) : Math.min(cap, whole(e.target.value)))
        }
        className="bg-card focus-visible:ring-ring w-full rounded-md border-2 px-1.5 py-0.5 text-right font-bold tabular-nums outline-none focus-visible:ring-2"
      />
      {/* The maximum is in the field's own limit and the bar; written out where there is room. */}
      <span className="text-muted-foreground hidden text-xs tabular-nums @md:inline">
        {max !== undefined && `/${max}`}
      </span>
      {max !== undefined && (
        <span aria-hidden className="bg-muted col-span-full h-0.5 overflow-hidden rounded-full">
          <span className="bg-primary block h-full" style={{ width: `${pct}%` }} />
        </span>
      )}
    </label>
  );
}

/**
 * The stats in two columns as the game's weapon screen shows them, row by row: Attack and
 * Durability, Flame and Chill, Lightning and Cyclone, Smash and Exorcism, Beast and Scale. `durability`
 * is the Durability row; the rows in `before` (level, SP) go on top, side by side.
 */
export function StatGrid({
  stats,
  max,
  onChange,
  ariaLabel,
  durability,
  before,
}: {
  stats: Stats;
  max: Stats;
  onChange: (s: Stats) => void;
  /** The input's accessible name (default: the stat's name). */
  ariaLabel?: (k: StatKey, label: string) => string;
  durability: React.ReactNode;
  before?: React.ReactNode;
}) {
  const t = useTranslations();
  const row = (k: StatKey) => {
    const label = t(`stat.${k}` as const);
    return (
      <NumberRow
        key={k}
        label={label}
        value={stats[k]}
        max={max[k]}
        ariaLabel={ariaLabel?.(k, label)}
        onChange={(n) => onChange({ ...stats, [k]: n })}
      />
    );
  };
  const [at, ...rest] = STAT_KEYS;
  return (
    <div className="@container grid grid-cols-2 gap-x-3 @md:gap-x-5">
      {before && <div className="col-span-2 grid grid-cols-subgrid">{before}</div>}
      {row(at)}
      {durability}
      {rest.map(row)}
    </div>
  );
}
