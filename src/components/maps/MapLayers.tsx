// A map's shapes and labels in the page's colours, for an <svg> whose view box is the map's. Pins are
// drawn by whoever knows what they are.
import type { MapLabel, MapShape, ShapeKind } from "@/lib/maps/shapes";
import { shapePath, shapeTransform } from "@/lib/maps/shapes";
import { STAMPS, stampTransform, type MapStamp } from "@/lib/maps/stamps";

export const SHAPE_FILL: Record<ShapeKind, string> = {
  floor: "fill-muted stroke-border",
  walkway: "fill-muted/70 stroke-border/70",
  building: "fill-card stroke-border",
  landmark: "fill-accent/70 stroke-border",
  water: "fill-chart-2/55 stroke-chart-2",
  planting: "fill-emerald-600/55 stroke-emerald-600",
};

/**
 * A shape or label on a level behind the one in front: a light fill and a dashed outline, so that it
 * still reads over a floor of its own colour.
 */
export const FADED_SHAPE = "opacity-80 [fill-opacity:0.18] [stroke-dasharray:5_4]";
export const FADED_LABEL = "opacity-40";

/** Pins and labels are drawn at one size on every map: in units of a map 820 wide. */
export const mapUnit = (width: number) => width / 820;

export function MapShapes({ shapes }: { shapes: MapShape[] }) {
  return shapes.map((s, i) => (
    <path
      key={i}
      d={shapePath(s)}
      transform={shapeTransform(s)}
      fillRule="evenodd"
      strokeWidth={1.5}
      vectorEffect="non-scaling-stroke"
      className={SHAPE_FILL[s.kind]}
    />
  ));
}

/** A stamp's drawing where it is placed. */
export function MapStampDrawing({ stamp }: { stamp: MapStamp }) {
  return (
    <g transform={stampTransform(stamp)}>
      <MapShapes shapes={(STAMPS[stamp.stamp] ?? STAMPS.marker).shapes} />
    </g>
  );
}

export function MapLabelText({ label: l, unit }: { label: MapLabel; unit: number }) {
  return (
    <text
      x={l.x}
      y={l.y}
      textAnchor={l.anchor ?? "middle"}
      dominantBaseline="middle"
      fontSize={15 * unit}
      strokeWidth={4 * unit}
      paintOrder="stroke"
      strokeLinejoin="round"
      className="fill-muted-foreground stroke-card font-semibold"
    >
      {l.text}
    </text>
  );
}

export function MapLabels({ labels, unit }: { labels: MapLabel[]; unit: number }) {
  return labels.map((l, i) => <MapLabelText key={i} label={l} unit={unit} />);
}
