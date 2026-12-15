// The marks of a town map's pins, drawn round the pin's spot (0, 0) at the size of a map 820 wide: a
// pickup's number (with a warning when it can be missed), an icon for every other kind of thing.
import { CameraIcon, FishIcon, StoreIcon, UserRoundIcon, type LucideIcon } from "lucide-react";
import { cn } from "cn";
import type { PinKind } from "@/lib/db/maps/shapes";

export const PIN_ICONS: Record<Exclude<PinKind, "pickup">, LucideIcon> = {
  person: UserRoundIcon,
  photo: CameraIcon,
  fishing: FishIcon,
  shop: StoreIcon,
};

export function PickupMark({
  n,
  active,
  done,
  missable,
}: {
  n?: number;
  active?: boolean;
  done?: boolean;
  missable?: boolean;
}) {
  return (
    <>
      <circle
        r={active ? 15 : 12}
        strokeWidth={2}
        className={cn(
          "stroke-border",
          active ? "fill-primary" : done ? "fill-secondary" : "fill-accent",
        )}
      />
      <text
        textAnchor="middle"
        dominantBaseline="central"
        className={cn(
          "text-[12px] font-bold tabular-nums",
          active ? "fill-primary-foreground" : "fill-accent-foreground",
        )}
      >
        {n ?? "?"}
      </text>
      {missable && (
        <g transform="translate(12 -12)">
          <circle r={8.5} strokeWidth={1.5} className="fill-destructive stroke-background" />
          <text
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-background text-[12px] font-extrabold"
          >
            !
          </text>
        </g>
      )}
    </>
  );
}

/** A thing's mark: its kind's icon on a rounded square, so that it reads apart from a pickup. */
export function ThingMark({
  kind,
  active,
}: {
  kind: Exclude<PinKind, "pickup">;
  active?: boolean;
}) {
  const Icon = PIN_ICONS[kind];
  const r = active ? 14 : 12;
  return (
    <>
      <rect
        x={-r}
        y={-r}
        width={2 * r}
        height={2 * r}
        rx={6}
        strokeWidth={2}
        className={cn("stroke-border", active ? "fill-primary" : "fill-card")}
      />
      <Icon
        x={-8}
        y={-8}
        width={16}
        height={16}
        strokeWidth={2.25}
        className={active ? "text-primary-foreground" : "text-foreground"}
        aria-hidden
      />
    </>
  );
}

/** A pin's mark, whatever its kind. */
export function PinMark({
  kind,
  n,
  active,
  missable,
}: {
  kind: PinKind;
  n?: number;
  active?: boolean;
  missable?: boolean;
}) {
  return kind === "pickup" ? (
    <PickupMark n={n} active={active} missable={missable} />
  ) : (
    <ThingMark kind={kind} active={active} />
  );
}
