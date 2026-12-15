// A town's pickups, numbered (the numbers its map will pin) and ticked as on Tracking.
import { useState } from "react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { useChecks } from "@/lib/state/use-app-store";
import { setChecked } from "@/lib/state/store";
import type { TownPickup } from "@/lib/db/places";
import { Checkbox } from "@/components/ui/checkbox";
import { Gate } from "@/components/Gate";
import { Chip, Ref } from "../kit";

export function TownPickups({ pickups }: { pickups: TownPickup[] }) {
  const t = useTranslations();
  const checks = useChecks();
  const [hide, setHide] = useState(false);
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
      <ol className="bg-card flex flex-col divide-y-2 overflow-hidden rounded-lg border-2">
        {pickups.map((p, i) => {
          const on = !!checks[p.tick];
          if (hide && on) return null;
          return (
            <li key={p.tick} className={cn("flex items-start gap-3 px-3 py-2", on && "opacity-60")}>
              <Checkbox
                className="mt-0.5"
                checked={on}
                onCheckedChange={(v) => setChecked(p.tick, !!v)}
                aria-label={p.item.name}
              />
              <span
                aria-hidden
                className="bg-muted grid size-5 shrink-0 place-items-center rounded-full border-2 text-[10px] font-bold tabular-nums"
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
