// A map's shapes and labels in the page's colours, for an <svg> whose view box is the map's. Pins are
// drawn by whoever knows what they are.
import type { MapLabel, MapShape, ShapeKind } from "@/lib/maps/shapes";
import { shapePath, shapeTransform } from "@/lib/maps/shapes";

export const SHAPE_FILL: Record<ShapeKind, string> = {
  ground: "fill-muted stroke-border",
  water: "fill-chart-2/55 stroke-chart-2",
  building: "fill-card stroke-border",
  thing: "fill-accent/70 stroke-border",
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

/**
 * A door's mark, drawn round (0, 0) at the size of a map 820 wide: a door with an arrow out of it,
 * dashed when it leads nowhere yet.
 */
export function DoorMark({ leads = true }: { leads?: boolean }) {
  return (
    <g>
      <rect
        x={-10}
        y={-10}
        width={20}
        height={20}
        rx={5}
        strokeWidth={2.5}
        strokeDasharray={leads ? undefined : "4 3"}
        className="fill-background stroke-primary"
      />
      <path
        d="M-5 6V-6h7v12M2 0h6m-2.5-2.5L8 0l-2.5 2.5"
        fill="none"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-primary"
      />
    </g>
  );
}
