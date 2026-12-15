// A town's map, drawn in the page's colours, with a numbered pin for each pickup (ticked ones fade,
// the one picked in the list stands out), or a mark on the spots of one thing.
import { cn } from "cn";
import type { ShapeKind, TownMap } from "@/lib/db/maps/shapes";

const FILL: Record<ShapeKind, string> = {
  floor: "fill-muted stroke-border",
  walkway: "fill-muted/70 stroke-border/70",
  building: "fill-card stroke-border",
  landmark: "fill-accent/70 stroke-border",
};

/** A pin: numbered, or with no number a mark on the spot. */
export type MapPin = { n?: number; x: number; y: number; done?: boolean };

export function TownMapView({
  map,
  pins,
  active,
  onPin,
  label,
}: {
  map: TownMap;
  pins: MapPin[];
  active?: number;
  onPin?: (n: number) => void;
  label: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${map.width} ${map.height}`}
      role="img"
      aria-label={label}
      className="bg-card w-full rounded-lg border-2"
    >
      {map.shapes.map((s, i) => (
        <path key={i} d={s.d} fillRule="evenodd" strokeWidth={2} className={FILL[s.kind]} />
      ))}
      {map.labels.map((l) => (
        <text
          key={l.text}
          x={l.x}
          y={l.y}
          textAnchor={l.anchor ?? "middle"}
          dominantBaseline="middle"
          className="fill-muted-foreground text-[15px] font-semibold"
        >
          {l.text}
        </text>
      ))}
      {pins.map((p, i) =>
        p.n === undefined ? (
          <g key={i} transform={`translate(${p.x} ${p.y})`}>
            <circle r={24} className="fill-primary/25" />
            <circle r={11} strokeWidth={3} className="fill-primary stroke-background" />
          </g>
        ) : (
          <g
            key={p.n}
            transform={`translate(${p.x} ${p.y})`}
            onClick={() => onPin?.(p.n!)}
            className={cn("cursor-pointer", p.done && p.n !== active && "opacity-40")}
          >
            <circle
              r={p.n === active ? 15 : 12}
              strokeWidth={2}
              className={cn(
                "stroke-border",
                p.n === active ? "fill-primary" : p.done ? "fill-secondary" : "fill-accent",
              )}
            />
            <text
              textAnchor="middle"
              dominantBaseline="central"
              className={cn(
                "text-[12px] font-bold tabular-nums",
                p.n === active ? "fill-primary-foreground" : "fill-accent-foreground",
              )}
            >
              {p.n}
            </text>
          </g>
        ),
      )}
    </svg>
  );
}
