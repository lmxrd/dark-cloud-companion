import { cn } from "cn";
import { MAIN_GUIDE_ID, type Guide } from "@/lib/guide/types";

/**
 * Colours for the guides that are on, so a line on the timeline can say whose it is with a dot:
 * the same colour beside the guide in the guides panel. Picked to tell apart on the light and the
 * dark theme alike; the main walkthrough has none.
 */
const PALETTE = [
  "#4f9de0",
  "#e8a33d",
  "#45b07c",
  "#b27ee0",
  "#e0708f",
  "#3fb5b0",
  "#d9874a",
  "#8f9be0",
] as const;

/** Each guide's colour, by its place among the guides that are on (the walkthrough left out). */
export function planColors(guides: Guide[]): Map<string, string> {
  return new Map(
    guides
      .filter((g) => g.id !== MAIN_GUIDE_ID)
      .map((g, i) => [g.id, PALETTE[i % PALETTE.length]] as const),
  );
}

/** A guide's dot; it names the guide for screen readers and on hover. */
export function PlanDot({
  color,
  title,
  className,
}: {
  color: string | undefined;
  title: string;
  className?: string;
}) {
  if (!color) return null;
  return (
    <span
      role="img"
      aria-label={title}
      title={title}
      className={cn("border-border inline-block size-2.5 shrink-0 rounded-full border", className)}
      style={{ backgroundColor: color }}
    />
  );
}
