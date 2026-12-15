// A small picture of a map: its shapes and stamps, every level at once, without labels or pins.
import { cn } from "cn";
import { ALL_LEVELS, inDrawingOrder } from "@/lib/maps/levels";
import type { MapDrawing } from "@/lib/maps/shapes";
import { MapShapes, MapStampDrawing } from "@/components/maps/MapLayers";

export function MapPreview({ map, className }: { map: MapDrawing; className?: string }) {
  const pad = Math.max(map.width, map.height) * 0.04;
  return (
    <svg
      viewBox={`${-pad} ${-pad} ${map.width + 2 * pad} ${map.height + 2 * pad}`}
      preserveAspectRatio="xMidYMid meet"
      className={cn("block", className)}
      aria-hidden
    >
      <MapShapes
        shapes={inDrawingOrder(map.shapes, ALL_LEVELS, undefined, map.levels ?? []).map(
          (x) => x.thing,
        )}
      />
      {(map.stamps ?? []).map((s, i) => (
        <MapStampDrawing key={i} stamp={s} />
      ))}
    </svg>
  );
}
