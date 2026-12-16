// A town's pickups, numbered and ticked as on Tracking, and the town's map with a pin for each:
// a row picks its pin, a pin its row.
import { useState } from "react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { useChecks } from "@/lib/state/use-app-store";
import { setChecked } from "@/lib/state/store";
import type { Link, PlacePin, TownPickup } from "@/lib/db/places";
import type { TownMap } from "@/lib/db/maps/shapes";
import { TownMapView, useFloors } from "./TownMapView";
import type { MapDetail } from "./detail-card";
import { Checkbox } from "@/components/ui/checkbox";
import { Gate } from "@/components/Gate";
import { Chip, Ref } from "../kit";

export function TownPickups({
  pickups,
  map,
  places,
  shapeLinks,
  details,
  town,
}: {
  pickups: TownPickup[];
  map?: Omit<TownMap, "pins">;
  /** The map's other pins: people, photos, fishing spots, shops. */
  places?: PlacePin[];
  shapeLinks?: Record<string, Link>;
  /** The cards its pins open, by `kind:id`. */
  details?: Record<string, MapDetail>;
  town: string;
}) {
  const t = useTranslations();
  const checks = useChecks();
  const [hide, setHide] = useState(false);
  const [active, setActive] = useState<number>();
  const floors = useFloors(map ?? {});
  /** A pickup picked by its row or its pin: its floor shown, its row in view. */
  const pick = (n: number) => {
    setActive(n);
    const level = pickups[n - 1]?.level;
    if (level && floors.view !== level) floors.show(level);
    document
      .getElementById(`pickup-${n}`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const done = pickups.filter((p) => checks[p.tick]).length;
  return (
    <Gate on={["state"]} className="flex flex-col gap-2">
      <h2 className="font-heading flex flex-wrap items-baseline justify-between gap-2 text-base font-extrabold tracking-tight">
        <span>{t("town.pickups")}</span>
        <span className="flex items-center gap-3 text-xs font-normal">
          <span className="text-muted-foreground tabular-nums">
            {t("places.count.pickups", { done, total: pickups.length })}
          </span>
          <label className="flex items-center gap-1.5">
            <Checkbox checked={hide} onCheckedChange={(v) => setHide(!!v)} />
            {t("town.hideTicked")}
          </label>
        </span>
      </h2>
      {map && (
        <TownMapView
          map={map}
          places={places}
          shapeLinks={shapeLinks}
          details={details}
          floors={floors}
          label={t("town.map", { town })}
          className="max-h-[75vh]"
          active={active}
          onPin={pick}
          pins={pickups.flatMap((p, i) =>
            p.pin
              ? [
                  {
                    n: i + 1,
                    x: p.pin[0],
                    y: p.pin[1],
                    level: p.level,
                    done: !!checks[p.tick],
                    missable: p.missable,
                    name: p.item.name,
                  },
                ]
              : [],
          )}
        />
      )}
      <ol className="bg-card flex flex-col divide-y-2 overflow-hidden rounded-lg border-2">
        {pickups.map((p, i) => {
          const on = !!checks[p.tick];
          if (hide && on) return null;
          return (
            <li
              key={p.tick}
              id={`pickup-${i + 1}`}
              onMouseEnter={() => setActive(i + 1)}
              onFocus={() => setActive(i + 1)}
              onClick={() => {
                if (p.level && floors.view !== p.level) floors.show(p.level);
              }}
              className={cn(
                "flex scroll-mt-24 items-start gap-3 px-3 py-2",
                on && "opacity-60",
                active === i + 1 && "bg-accent/30",
              )}
            >
              <Checkbox
                className="mt-0.5"
                checked={on}
                onCheckedChange={(v) => setChecked(p.tick, !!v)}
                aria-label={p.item.name}
              />
              <span
                aria-hidden
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full border-2 text-[10px] font-bold tabular-nums",
                  active === i + 1 ? "bg-primary text-primary-foreground" : "bg-muted",
                )}
              >
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={cn("text-sm font-semibold", on && "line-through")}>
                  {p.quantity > 1 && `${p.quantity}× `}
                  <Ref href={p.item.href}>{p.item.name}</Ref>
                </span>
                {(p.where || p.after) && (
                  <span className="text-muted-foreground text-xs">
                    {[p.where, p.after && t("town.once", { task: p.after })]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
              </div>
              <span className="flex shrink-0 items-center gap-1">
                {p.missable && <Chip tone="bad">{t("town.missable")}</Chip>}
                <Chip>{t("reference.chapterShort", { n: p.chapter })}</Chip>
              </span>
            </li>
          );
        })}
      </ol>
    </Gate>
  );
}
