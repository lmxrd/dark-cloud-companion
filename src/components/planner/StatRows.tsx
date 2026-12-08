import { Children } from "react";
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
    <label className="grid grid-cols-[minmax(0,1fr)_4rem_2.5rem] items-center gap-x-2 gap-y-1 py-1 text-sm">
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
      <span className="text-muted-foreground text-xs tabular-nums">
        {max !== undefined && `/${max}`}
      </span>
      {max !== undefined && (
        <span aria-hidden className="bg-muted col-span-3 h-0.5 overflow-hidden rounded-full">
          <span className="bg-primary block h-full" style={{ width: `${pct}%` }} />
        </span>
      )}
    </label>
  );
}

/**
 * Rows in two columns where there is room, filled down the first column, then the second; one
 * column in a narrow space (a phone).
 */
export function TwoColumns({ children }: { children: React.ReactNode }) {
  const rows = Math.ceil(Children.count(children) / 2);
  return (
    <div className="@container">
      <div
        className="grid gap-x-5 @md:grid-flow-col @md:grid-cols-2"
        style={{ gridTemplateRows: `repeat(${rows}, auto)` }}
      >
        {children}
      </div>
    </div>
  );
}

/** The nine stats as rows, each against the weapon's maximum. */
export function statRows({
  stats,
  max,
  onChange,
  ariaLabel,
  t,
}: {
  stats: Stats;
  max: Stats;
  onChange: (s: Stats) => void;
  /** The input's accessible name (default: the stat's name). */
  ariaLabel?: (k: StatKey, label: string) => string;
  t: ReturnType<typeof useTranslations>;
}) {
  return STAT_KEYS.map((k) => {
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
  });
}
