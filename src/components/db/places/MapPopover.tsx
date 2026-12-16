// A map button that opens a town's map with the spots of one thing marked: the browser's own popover,
// so it opens above lists that clip what overflows them and works on pages rendered on the server
// only (a press opens it there; where the page is hydrated, pointing at it does too).
import { useId, useRef } from "react";
import { MapPinIcon } from "lucide-react";
import type { TownMap } from "@/lib/db/maps/shapes";
import { viewFor } from "@/lib/maps/levels";
import { TownMapView } from "./TownMapView";

export function MapPopover({
  map,
  spots,
  label,
}: {
  map: Omit<TownMap, "pins">;
  /** The spots, each with the floor it is on (on a map of floors). */
  spots: { at: [number, number]; level?: string }[];
  /** The button's name and the map's ("Where in Starlight Temple"). */
  label: string;
}) {
  const id = `map${useId().replace(/[^\w-]/g, "")}`;
  const box = useRef<HTMLDivElement>(null);
  /** Opened by a press: pointing away leaves it open (a press elsewhere or Escape closes it). */
  const pressed = useRef(false);
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        popoverTargetAction="show"
        aria-label={label}
        title={label}
        onClick={(e) => {
          e.stopPropagation();
          pressed.current = true;
        }}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse" && !box.current?.matches(":popover-open"))
            box.current?.showPopover();
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse" && !pressed.current) box.current?.hidePopover();
        }}
        style={{ anchorName: `--${id}` } as React.CSSProperties}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-grid size-6 shrink-0 place-items-center rounded-md align-middle focus-visible:ring-2 focus-visible:outline-none"
      >
        <MapPinIcon className="size-4" aria-hidden />
      </button>
      <div
        ref={box}
        id={id}
        popover="auto"
        onToggle={(e) => {
          if ((e as unknown as ToggleEvent).newState === "closed") pressed.current = false;
        }}
        style={
          {
            positionAnchor: `--${id}`,
            positionArea: "bottom span-all",
            positionTryFallbacks: "flip-block",
          } as React.CSSProperties
        }
        className="bg-background text-foreground m-1 w-[min(26rem,calc(100vw-1rem))] rounded-xl border-2 p-1.5 shadow-lg"
      >
        <TownMapView
          map={map}
          className="max-h-[60vh]"
          label={label}
          pins={spots.map(({ at: [x, y], level }) => ({ x, y, level }))}
          initialFloor={viewFor(
            spots.map((s) => s.level),
            map,
          )}
          selector={false}
        />
      </div>
    </>
  );
}
