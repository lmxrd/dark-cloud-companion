// A Georama town in full: how far it is restored, its goals in the order they open (the ones that
// can be worked on open, with their conditions to tick), its residents' wishes, the parts the goals
// need and where they come from, and what the goals open in the town's future.
import { useState, type ReactNode } from "react";
import { CircleCheckIcon, CircleDashedIcon, ClockIcon, LockIcon } from "lucide-react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { useChecks } from "@/lib/state/use-app-store";
import { setChecked } from "@/lib/state/store";
import type { GeoramaTown, TownTask } from "@/lib/db/places";
import { Checkbox } from "@/components/ui/checkbox";
import { Gate } from "@/components/Gate";
import { Chip, Ref } from "../kit";

type State = "done" | "open" | "locked";

export function GeoramaTownView({ town }: { town: GeoramaTown }) {
  const t = useTranslations();
  const checks = useChecks();
  const [hide, setHide] = useState(false);
  const isDone = (x: TownTask) => x.ticks.every((id) => checks[id]);
  const done = new Set(town.tasks.filter(isDone).map((x) => x.id));
  const stateOf = (x: TownTask): State =>
    done.has(x.id) ? "done" : x.needs.every((id) => done.has(id)) ? "open" : "locked";
  const nameOf = (id: number) => town.tasks.find((x) => x.id === id)?.name ?? "";
  const restored = town.tasks.filter((x) => done.has(x.id)).reduce((n, x) => n + x.percent, 0);
  const housed = town.residents.filter((r) => r.goal);
  const movedIn = housed.filter((r) => checks[r.goal!.tick]).length;

  return (
    <Gate on={["state"]} className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={t("town.restored")}>
          <span className="text-xl font-extrabold tabular-nums">{restored}%</span>
          <span aria-hidden className="bg-muted mt-1 block h-1.5 overflow-hidden rounded-full">
            <span className="bg-secondary block h-full" style={{ width: `${restored}%` }} />
          </span>
        </Stat>
        <Stat label={t("town.goals")}>
          <span className="text-xl font-extrabold tabular-nums">
            {done.size} / {town.tasks.length}
          </span>
        </Stat>
        {housed.length > 0 && (
          <Stat label={t("town.residents")}>
            <span className="text-xl font-extrabold tabular-nums">
              {movedIn} / {housed.length}
            </span>
          </Stat>
        )}
        {town.rewards.length > 0 && (
          <Stat label={t("town.atFull")}>
            {town.rewards.map((r) => (
              <span key={r.href} className="text-sm font-semibold">
                <Ref href={r.href}>{r.name}</Ref>
              </span>
            ))}
          </Stat>
        )}
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="font-heading flex flex-wrap items-baseline justify-between gap-2 text-base font-extrabold tracking-tight">
          <span>
            {t("town.goals")}{" "}
            <span className="text-muted-foreground text-xs font-normal">{t("town.goalsHint")}</span>
          </span>
          <label className="flex items-center gap-1.5 text-xs font-normal">
            <Checkbox checked={hide} onCheckedChange={(v) => setHide(!!v)} />
            {t("town.hideDone")}
          </label>
        </h2>
        <ol className="flex flex-col gap-2">
          {town.tasks.map((x) => {
            const state = stateOf(x);
            if (hide && state === "done") return null;
            return (
              <TaskCard
                key={x.id}
                task={x}
                state={state}
                waitsFor={x.needs.filter((id) => !done.has(id)).map(nameOf)}
                future={town.future?.name}
                checks={checks}
                taskDone={(id) => done.has(id)}
                nameOf={nameOf}
              />
            );
          })}
        </ol>
      </section>

      {town.residents.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-base font-extrabold tracking-tight">
            {t("town.residents")}
          </h2>
          <ul className="bg-card flex flex-col divide-y-2 overflow-hidden rounded-lg border-2">
            {town.residents.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                <span className="text-sm font-semibold">
                  <Ref href={r.href}>{r.name}</Ref>
                </span>
                <span className="text-muted-foreground min-w-0 flex-1 text-xs">
                  {r.wishes.length
                    ? r.wishes
                        .map((w) => t(`town.wish.${w.type}` as const, { v: w.value }))
                        .join(", ")
                    : t("town.noWishes")}
                </span>
                {r.goal &&
                  (checks[r.goal.tick] ? (
                    <Chip tone="good">{t("town.movedIn")}</Chip>
                  ) : (
                    <Chip>{r.goal.name}</Chip>
                  ))}
              </li>
            ))}
          </ul>
        </section>
      )}

      {town.parts.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-heading flex items-baseline justify-between gap-2 text-base font-extrabold tracking-tight">
            <span>{t("town.parts")}</span>
            <span className="text-muted-foreground text-xs font-normal">
              {t("town.partsHint", { n: town.allParts })}
            </span>
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {town.parts.map((p) => (
              <li
                key={p.href}
                className="bg-card flex flex-wrap items-baseline gap-x-2 rounded-lg border-2 px-3 py-2"
              >
                <span className="text-sm font-semibold">
                  <Ref href={p.href}>{p.name}</Ref>
                </span>
                <span className="text-muted-foreground text-xs tabular-nums">×{p.quantity}</span>
                {p.from.length > 0 && (
                  <span className="text-muted-foreground w-full text-xs">
                    {t("town.from")}{" "}
                    {p.from.map((f, i) => (
                      <span key={f.href}>
                        {i > 0 && ", "}
                        <Ref href={f.href}>{f.name}</Ref>
                      </span>
                    ))}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {town.future && (
        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-base font-extrabold tracking-tight">
            {t("town.future")}
          </h2>
          <div className="bg-card flex items-start gap-3 rounded-lg border-2 px-3 py-2">
            <ClockIcon aria-hidden className="text-muted-foreground mt-0.5 size-4 shrink-0" />
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-semibold">
                <Ref href={town.future.href}>{town.future.name}</Ref>
              </span>
              <span className="text-muted-foreground text-xs">
                {town.future.open === town.future.total
                  ? t("town.futureAll", { total: town.future.total })
                  : t("town.futureOpen", { open: town.future.open, total: town.future.total })}
              </span>
            </div>
          </div>
        </section>
      )}
    </Gate>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bg-muted/60 flex flex-col rounded-lg border-2 px-3 py-2">
      <span className="text-muted-foreground text-xs">{label}</span>
      {children}
    </div>
  );
}

function TaskCard({
  task: x,
  state,
  waitsFor,
  future,
  checks,
  taskDone,
  nameOf,
}: {
  task: TownTask;
  state: State;
  waitsFor: string[];
  future?: string;
  checks: Record<string, true>;
  taskDone: (id: number) => boolean;
  nameOf: (id: number) => string;
}) {
  const t = useTranslations();
  const Icon = { done: CircleCheckIcon, open: CircleDashedIcon, locked: LockIcon }[state];
  const own = x.goals.length === 0;
  const sub = (
    <span className="text-muted-foreground text-xs">
      {[
        state === "locked" && t("town.waitsFor", { list: waitsFor.join(", ") }),
        x.opens > 0 && future && t("town.opens", { n: x.opens, town: future }),
      ]
        .filter(Boolean)
        .join(" · ")}
      {x.told && (
        <>
          {(state === "locked" || (x.opens > 0 && future)) && " · "}
          {t("town.toldAfter")} <Ref href={x.told.href}>{x.told.name}</Ref>
        </>
      )}
    </span>
  );
  // A task with no goals of its own (Moon Flower Palace's) is ticked itself, on its own line.
  if (own) {
    const on = !!checks[x.ticks[0]];
    return (
      <li
        className={cn(
          "bg-card flex items-start gap-2 rounded-lg border-2 px-3 py-2",
          state === "locked" && "opacity-75",
        )}
      >
        <Checkbox
          className="mt-0.5"
          checked={on}
          onCheckedChange={(v) => setChecked(x.ticks[0], !!v)}
          aria-label={x.name}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={cn("text-sm font-semibold", on && "line-through")}>{x.name}</span>
          {sub}
        </div>
        <Chip>{x.percent}%</Chip>
      </li>
    );
  }
  return (
    <li>
      <details
        open={state === "open"}
        className={cn(
          "bg-card group overflow-hidden rounded-lg border-2",
          state === "open" && "shadow-sticker-sm",
          state === "locked" && "opacity-75",
        )}
      >
        <summary className="flex cursor-pointer list-none items-start gap-2 px-3 py-2">
          <Icon
            aria-hidden
            className={cn("mt-0.5 size-4 shrink-0", state !== "open" && "text-muted-foreground")}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className={cn("text-sm font-semibold", state === "done" && "line-through")}>
              {x.name}
            </span>
            {sub}
          </div>
          <Chip>{x.percent}%</Chip>
        </summary>
        <ul className="flex flex-col divide-y-2 border-t-2">
          {x.goals.map((g) =>
            g.task != null ? (
              <li
                key={g.tick}
                className="text-muted-foreground flex items-center gap-2 px-3 py-1.5 text-sm"
              >
                {taskDone(g.task) ? (
                  <CircleCheckIcon aria-hidden className="size-4" />
                ) : (
                  <LockIcon aria-hidden className="size-4" />
                )}
                {nameOf(g.task)}
              </li>
            ) : (
              <Goal
                key={g.tick}
                tick={g.tick}
                on={!!checks[g.tick]}
                label={g.name}
                extra={
                  g.part ? (
                    <Chip>
                      <Ref href={g.part.href}>{g.part.name}</Ref>
                      {g.part.polyns != null && ` · ${t("town.polyns", { n: g.part.polyns })}`}
                    </Chip>
                  ) : g.npc ? (
                    <Chip>
                      <Ref href={g.npc.href}>{g.npc.name}</Ref>
                    </Chip>
                  ) : undefined
                }
              />
            ),
          )}
        </ul>
      </details>
    </li>
  );
}

function Goal({
  tick,
  on,
  label,
  extra,
}: {
  tick: string;
  on: boolean;
  label: string;
  extra?: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-sm">
      <label className="flex min-w-0 flex-1 items-center gap-2">
        <Checkbox checked={on} onCheckedChange={(v) => setChecked(tick, !!v)} />
        <span className={cn(on && "text-muted-foreground line-through")}>{label}</span>
      </label>
      {extra}
    </li>
  );
}
