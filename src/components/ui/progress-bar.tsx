import { cn } from "cn";

/** How much of something is done, as a filled bar. Its height and border come from `className`. */
export function ProgressBar({
  label,
  percent,
  className,
  fillClassName,
}: {
  /** What the bar counts, for screen readers. */
  label: string;
  /** 0 to 100. */
  percent: number;
  className?: string;
  fillClassName?: string;
}) {
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("bg-muted block overflow-hidden rounded-full", className)}
    >
      <span
        className={cn("bg-primary block h-full", fillClassName)}
        style={{ width: `${percent}%` }}
      />
    </span>
  );
}
