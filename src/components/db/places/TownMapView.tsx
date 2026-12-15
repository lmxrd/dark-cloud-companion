// A town's map, drawn in the page's colours, with a numbered pin for each pickup (ticked ones fade,
// the one picked in the list stands out), or a mark on the spots of one thing, and the town's other
// things (people, photos, fishing spots, shops) as icons that name them and link to their pages.
import { cn } from "cn";
import { withBase } from "@/lib/app/base";
import type { TownMap } from "@/lib/db/maps/shapes";
import type { PlacePin } from "@/lib/db/places";
import { MapLabels, MapShapes, mapUnit } from "@/components/maps/MapLayers";
import { PickupMark, ThingMark } from "./pin-marks";

/** A pin: numbered (with a warning when it can be missed), or with no number a mark on the spot. */
export type MapPin = {
  n?: number;
  x: number;
  y: number;
  done?: boolean;
  missable?: boolean;
  /** Its name, shown when it is pointed at. */
  name?: string;
};

export function TownMapView({
  map,
  pins,
  places = [],
  active,
  onPin,
  label,
  className,
}: {
  map: Omit<TownMap, "pins">;
  pins: MapPin[];
  places?: PlacePin[];
  active?: number;
  onPin?: (n: number) => void;
  label: string;
  className?: string;
}) {
  const u = mapUnit(map.width);
  return (
    <svg
      viewBox={`0 0 ${map.width} ${map.height}`}
      role="img"
      aria-label={label}
      className={cn("bg-card w-full rounded-lg border-2", className)}
    >
      <MapShapes shapes={map.shapes} />
      <MapLabels labels={map.labels} unit={u} />
      {places.map((p, i) => (
        <a
          key={`${p.kind}-${i}`}
          href={withBase(p.href)}
          aria-label={p.name}
          className="focus-visible:outline-none [&:focus-visible>g]:opacity-80"
        >
          <title>{p.name}</title>
          <g transform={`translate(${p.at[0]} ${p.at[1]}) scale(${u})`}>
            <ThingMark kind={p.kind} />
          </g>
        </a>
      ))}
      {pins.map((p, i) =>
        p.n === undefined ? (
          <g key={i} transform={`translate(${p.x} ${p.y}) scale(${u})`}>
            <circle r={24} className="fill-primary/25" />
            <circle r={11} strokeWidth={3} className="fill-primary stroke-background" />
          </g>
        ) : (
          <g
            key={p.n}
            transform={`translate(${p.x} ${p.y}) scale(${u})`}
            onClick={() => onPin?.(p.n!)}
            className={cn("cursor-pointer", p.done && p.n !== active && "opacity-40")}
          >
            {p.name && <title>{p.name}</title>}
            <PickupMark n={p.n} active={p.n === active} done={p.done} missable={p.missable} />
          </g>
        ),
      )}
    </svg>
  );
}
