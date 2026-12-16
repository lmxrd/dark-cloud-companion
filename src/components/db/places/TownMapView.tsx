// A town's map, drawn in the page's colours, with a numbered pin for each pickup (ticked ones fade,
// the one picked in the list stands out), or a mark on the spots of one thing, and the town's other
// things (people, photos, fishing spots, shops) as icons that name them and link to their pages.
// A map of several floors shows one at a time, chosen on the card at its bottom left (the editor's,
// the top floor highest), or all of them in their real places, the front one solid and the others
// faded. Once in the browser it can be moved and zoomed (`usePanZoom`).
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/app/base";
import type { TownMap } from "@/lib/db/maps/shapes";
import { shapeNameLabels, type MapRef } from "@/lib/maps/shapes";
import type { Link, PlacePin } from "@/lib/db/places";
import {
  ALL_LEVELS,
  groundLevel,
  hasLevels,
  inDrawingOrder,
  levelLook,
  levelMark,
  levelNumber,
  type LevelView,
} from "@/lib/maps/levels";
import {
  FADED_LABEL,
  DoorMark,
  FADED_SHAPE,
  MapLabelText,
  MapShapes,
  mapUnit,
} from "@/components/maps/MapLayers";
import { LevelPicker } from "@/components/maps/editor-levels";
import { usePanZoom, ZoomButtons } from "@/components/maps/pan-zoom";
import { DetailCard, type MapDetail } from "./detail-card";
import { PickupMark, ThingMark } from "./pin-marks";

/** A pin: numbered (with a warning when it can be missed), or with no number a mark on the spot. */
export type MapPin = {
  n?: number;
  x: number;
  y: number;
  /** The floor it is on, on a map of floors. */
  level?: string;
  done?: boolean;
  missable?: boolean;
  /** Its name, shown when it is pointed at. */
  name?: string;
};

/** Which floor is shown and which is in front when all are: kept by the map or by its page. */
export type FloorState = {
  view: LevelView;
  front?: string;
  show: (view: LevelView) => void;
  /** A floor brought to the front while all are shown. */
  toFront: (id: string) => void;
};

/** The floor shown on a map: one, or all of them with the last one chosen in front. */
export function useFloors(
  map: Pick<TownMap, "levels" | "ground">,
  initial?: LevelView,
): FloorState {
  const first = groundLevel(map);
  const [view, setView] = useState<LevelView>(initial ?? first ?? ALL_LEVELS);
  const [front, setFront] = useState(initial && initial !== ALL_LEVELS ? initial : first);
  return {
    view,
    front,
    show: (v) => {
      setView(v);
      if (v !== ALL_LEVELS) setFront(v);
    },
    toFront: setFront,
  };
}

export function TownMapView({
  map,
  pins,
  places = [],
  active,
  onPin,
  label,
  className,
  floors: given,
  initialFloor,
  selector = true,
  shapeLinks = {},
  mapLinks,
  details = {},
  absolute = false,
}: {
  map: Omit<TownMap, "pins">;
  pins: MapPin[];
  places?: PlacePin[];
  active?: number;
  onPin?: (n: number) => void;
  label: string;
  className?: string;
  /** The floor shown, when the page keeps it; else the map keeps its own. */
  floors?: FloorState;
  initialFloor?: LevelView;
  /** Whether the floors can be chosen on the map (not where it is never hydrated). */
  selector?: boolean;
  /** What the linked shapes stand for, by `kind:id`: named and linked to their pages. */
  shapeLinks?: Record<string, Link>;
  /**
   * The pages of the maps a door or a shape may lead to, by map id (the app's maps marked `atlas:`
   * where the map is a player's); one that isn't there leads nowhere.
   */
  mapLinks?: Record<string, string>;
  /**
   * Details of the linked shapes and the pins, by `kind:id` (a dungeon's floors, a town's photos,
   * people, fishing spots and shops): once in the browser, pressing one opens a card of them, with its
   * page a button on it, rather than going to its page.
   */
  details?: Record<string, MapDetail>;
  /** The map links are whole addresses, with the deployment's base (else paths from the game's home). */
  absolute?: boolean;
}) {
  const t = useTranslations();
  const mapHref = (r: MapRef) => {
    const page = mapLinks?.[`${r.atlas ? "atlas:" : ""}${r.map}`];
    return page && page + (r.door ? `#door-${r.door}` : "");
  };
  const own = useFloors(map, initialFloor);
  const { view, front, show, toFront } = given ?? own;
  // Moved and zoomed once in the browser; marks and names keep their size on the screen.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const moves = mounted && selector;
  const pan = usePanZoom(map.width, map.height, moves);
  const box = useRef<HTMLDivElement>(null);
  const [card, setCard] = useState<{ key: string; x: number; y: number; width: number }>();
  const closeCard = useCallback(() => setCard(undefined), []);
  /** The card of a linked shape or a pin, opened under what was pressed. */
  const openCard = (key: string, e: React.MouseEvent<Element>) => {
    if (!moves || !details[key] || !box.current) return;
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    const b = box.current.getBoundingClientRect();
    setCard({ key, x: r.left + r.width / 2 - b.left, y: r.bottom - b.top - 8, width: b.width });
  };
  const u = mapUnit(map.width) / pan.zoom;
  const levelled = hasLevels(map);
  const look = (level?: string) => (levelled ? levelLook(level, view, front) : "solid");
  const shapes = levelled
    ? inDrawingOrder(map.shapes, view, front, map.levels ?? [])
    : map.shapes.map((thing, index) => ({ thing, index, look: "solid" as const }));
  // The labels, and the names written on shapes.
  const allLabels = [...map.labels, ...shapeNameLabels(map.shapes)];
  const labels = levelled
    ? inDrawingOrder(allLabels, view, front, map.levels ?? [])
    : allLabels.map((thing, index) => ({ thing, index, look: "solid" as const }));
  // Pins on a faded floor first, so that those in front are drawn over them.
  const order = (l?: string) => (look(l) === "faded" ? 0 : 1);
  const shownPins = pins
    .filter((p) => look(p.level) !== "hidden")
    .sort((a, b) => order(a.level) - order(b.level));
  const shownPlaces = places
    .filter((p) => look(p.level) !== "hidden")
    .sort((a, b) => order(a.level) - order(b.level));

  const svg = (
    <svg
      ref={pan.ref}
      viewBox={`${pan.view.x} ${pan.view.y} ${pan.view.w} ${pan.view.h}`}
      role="img"
      aria-label={label}
      className={cn(
        "bg-card w-full rounded-lg border-2 select-none",
        moves && (pan.zoom > 1 ? "touch-none" : "touch-pan-y"),
        className,
      )}
      {...(moves ? pan.handlers : {})}
    >
      {shapes.map(({ thing, index, look: l }) => {
        // A shape that leads to a map goes there; one that stands for a thing with a page links to it.
        const thingLink = thing.link && shapeLinks[`${thing.link.kind}:${thing.link.id}`];
        const to = thing.to && mapHref(thing.to);
        const link = to ? { name: thingLink?.name ?? thing.name ?? "", href: to } : thingLink;
        const drawing = <MapShapes shapes={[thing]} />;
        const key = thing.link && `${thing.link.kind}:${thing.link.id}`;
        return link ? (
          <a
            key={index}
            href={to && absolute ? link.href : withBase(link.href)}
            onClick={(e) => !to && key && openCard(key, e)}
            aria-label={link.name}
            className={cn(
              "hover:opacity-80 focus-visible:opacity-80",
              l === "faded" && FADED_SHAPE,
            )}
          >
            <title>{link.name}</title>
            {drawing}
          </a>
        ) : (
          <g key={index} className={cn(l === "faded" && FADED_SHAPE)}>
            {drawing}
          </g>
        );
      })}
      {(map.doors ?? [])
        .filter((d) => look(d.level) !== "hidden")
        .map((d) => {
          const href = d.to && mapHref(d.to);
          const mark = (
            <g transform={`translate(${d.at[0]} ${d.at[1]}) scale(${u})`}>
              {/* The door arrived at, by the address's #door-<id>. */}
              <circle r={22} className="fill-primary/30 hidden [:target_&]:block" />
              <DoorMark leads={!!href} />
            </g>
          );
          const faded = look(d.level) === "faded" && "opacity-50";
          return href ? (
            <a
              key={d.id}
              id={`door-${d.id}`}
              href={absolute ? href : withBase(href)}
              aria-label={d.name ?? d.id}
              className={cn("hover:opacity-80 focus-visible:opacity-80", faded)}
            >
              <title>{d.name ?? d.id}</title>
              {mark}
            </a>
          ) : (
            <g key={d.id} id={`door-${d.id}`} className={cn(faded)}>
              {d.name && <title>{d.name}</title>}
              {mark}
            </g>
          );
        })}
      {labels.map(({ thing, index, look: l }) => (
        // Names let a press through to the shape under them.
        <g key={index} className={cn("pointer-events-none", l === "faded" && FADED_LABEL)}>
          <MapLabelText label={thing} unit={u} />
        </g>
      ))}
      {shownPlaces.map((p, i) => (
        <a
          key={`${p.kind}-${i}`}
          href={withBase(p.href)}
          onClick={(e) => openCard(`${p.kind}:${p.id}`, e)}
          aria-label={p.name}
          className={cn(
            "focus-visible:outline-none [&:focus-visible>g]:opacity-80",
            look(p.level) === "faded" && "opacity-50",
          )}
        >
          <title>{p.name}</title>
          <g transform={`translate(${p.at[0]} ${p.at[1]}) scale(${u})`}>
            <ThingMark kind={p.kind} />
          </g>
        </a>
      ))}
      {shownPins.map((p, i) =>
        p.n === undefined ? (
          <g
            key={i}
            transform={`translate(${p.x} ${p.y}) scale(${u})`}
            className={cn(look(p.level) === "faded" && "opacity-60")}
          >
            <circle r={24} className="fill-primary/25" />
            <circle r={11} strokeWidth={3} className="fill-primary stroke-background" />
          </g>
        ) : (
          <g
            key={p.n}
            transform={`translate(${p.x} ${p.y}) scale(${u})`}
            onClick={() => {
              if (p.level && look(p.level) === "faded") show(p.level);
              onPin?.(p.n!);
            }}
            className={cn(
              "cursor-pointer",
              ((p.done && p.n !== active) || look(p.level) === "faded") && "opacity-40",
            )}
          >
            {p.name && <title>{p.name}</title>}
            <PickupMark n={p.n} active={p.n === active} done={p.done} missable={p.missable} />
          </g>
        ),
      )}
    </svg>
  );
  const zoom = moves && (
    <>
      <ZoomButtons pan={pan} />
      {card && details[card.key] && (
        <DetailCard detail={details[card.key]!} at={card} onClose={closeCard} />
      )}
    </>
  );
  if (!levelled)
    return (
      <div ref={box} className="relative">
        {svg}
        {zoom}
      </div>
    );
  const levelName = map.levels!.find((l) => l.id === view)?.name ?? t("town.allFloors");
  return selector ? (
    <div ref={box} className="relative">
      {svg}
      <LevelPicker
        levels={map.levels!}
        view={view}
        front={front ?? ""}
        ground={groundLevel(map)}
        mark={(id) => levelMark(levelNumber(map, id))}
        onShow={show}
        onFront={toFront}
      />
      {zoom}
    </div>
  ) : (
    <div className="flex flex-col gap-1.5">
      <p className="text-muted-foreground px-1 text-xs font-semibold">{levelName}</p>
      {svg}
    </div>
  );
}
