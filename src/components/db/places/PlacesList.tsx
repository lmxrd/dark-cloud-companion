// The Places list by area: a rail of the towns of the present in the order the story reaches them,
// each with its dungeons and its future, and how far the player is with each place. A reference
// page: every area is shown in full; the one the player is in is marked.
import { Building2Icon, CheckIcon, ClockIcon, HammerIcon, SwordsIcon } from "lucide-react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { useQueryChoice, useQueryText } from "@/lib/app/url";
import { useChecks, useProfile } from "@/lib/state/use-app-store";
import type { PlaceItem, PlacesArea } from "@/lib/db/places";
import { Gate } from "@/components/Gate";
import { Empty, FilterChips, Ref, StickyBar, matches } from "../kit";

const SHOWS = ["all", "towns", "future", "dungeons"] as const;
type Show = (typeof SHOWS)[number];

const ICONS = { town: Building2Icon, georama: HammerIcon, future: ClockIcon, dungeon: SwordsIcon };

/** Done and total of a place's groups: a group is done when all its ticks are. */
export function progressOf(groups: string[][], checks: Record<string, true>) {
  return { done: groups.filter((g) => g.every((id) => checks[id])).length, total: groups.length };
}

const leftOf = (places: PlaceItem[], checks: Record<string, true>) =>
  places.reduce((n, p) => {
    const { done, total } = progressOf(p.groups, checks);
    return n + total - done;
  }, 0);

export function PlacesList({ areas }: { areas: PlacesArea[] }) {
  const t = useTranslations();
  const checks = useChecks();
  const profile = useProfile();
  const [q, setQ] = useQueryText("q");
  const [show, setShow] = useQueryChoice<Show>("show", SHOWS, "all");
  const needle = q.trim().toLowerCase();

  // The area of the chapter the player says they are in, or else the first with something left.
  const chapter = Number(profile.dashboard.currentChapter) || undefined;
  const here =
    (chapter &&
      [...areas].reverse().find((a) => a.places.some((p) => p.chapter === chapter))?.id) ||
    areas.find((a) => leftOf(a.places, checks) > 0)?.id;

  const kept = (p: PlaceItem) =>
    (show === "all" ||
      (show === "towns" && (p.kind === "town" || p.kind === "georama")) ||
      (show === "future" && p.kind === "future") ||
      (show === "dungeons" && p.kind === "dungeon")) &&
    (matches(needle, p.name) || (p.floors ?? []).some((f) => matches(needle, f.name)));
  const shown = areas
    .map((a) => ({ ...a, places: a.places.filter(kept) }))
    .filter((a) => a.places.length > 0);

  return (
    <Gate on={["url", "state"]} className="flex flex-col gap-5">
      <StickyBar label={t("places.search")} value={q} onChange={setQ}>
        <FilterChips
          label={t("places.show")}
          value={show}
          onChange={setShow}
          options={SHOWS.map((s) => ({ value: s, label: t(`places.show.${s}` as const) }))}
        />
      </StickyBar>
      {shown.length === 0 && <Empty>{t("reference.noMatch")}</Empty>}
      <ol className="flex flex-col">
        {shown.map((a, i) => {
          const rest = leftOf(areas.find((x) => x.id === a.id)!.places, checks);
          const total = areas
            .find((x) => x.id === a.id)!
            .places.reduce((n, p) => n + p.groups.length, 0);
          const last = i === shown.length - 1;
          return (
            <li key={a.id} className="flex gap-3">
              <div className="flex flex-col items-center">
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-full border-2 text-xs font-bold tabular-nums",
                    a.id === here && "bg-primary text-primary-foreground shadow-sticker-sm",
                    a.id !== here && rest === 0 && "bg-secondary",
                  )}
                >
                  {rest === 0 ? (
                    <CheckIcon className="size-3.5" strokeWidth={3} />
                  ) : (
                    areas.findIndex((x) => x.id === a.id) + 1
                  )}
                </span>
                {!last && <span aria-hidden className="bg-border/60 w-0.5 flex-1" />}
              </div>
              <section className="mb-5 flex min-w-0 flex-1 flex-col gap-2">
                <h2 className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 pt-0.5">
                  <span className="font-heading text-base font-extrabold tracking-tight">
                    {a.name}
                    {a.id === here && (
                      <span className="bg-accent text-accent-foreground ml-2 rounded-full border-2 px-2 py-0.5 align-middle text-[11px] font-semibold">
                        {t("places.here")}
                      </span>
                    )}
                  </span>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {rest === 0
                      ? t("places.allDone")
                      : rest < total
                        ? t("places.left", { n: rest })
                        : null}
                  </span>
                </h2>
                <ul className="flex flex-col gap-2">
                  {a.places.map((p) => (
                    <PlaceRow key={p.href} place={p} checks={checks} needle={needle} />
                  ))}
                </ul>
              </section>
            </li>
          );
        })}
      </ol>
    </Gate>
  );
}

function PlaceRow({
  place: p,
  checks,
  needle,
}: {
  place: PlaceItem;
  checks: Record<string, true>;
  needle: string;
}) {
  const t = useTranslations();
  const Icon = ICONS[p.kind];
  const { done, total } = progressOf(p.groups, checks);
  const sub = [
    t("reference.chapterShort", { n: p.chapter }),
    p.kind === "future" && t("db.era.future"),
    p.kind === "georama" && t("db.georama"),
    p.floors && t("db.floorsN", { n: p.floors.length }),
    !!p.shops && t("db.shopsN", { n: p.shops }),
  ].filter(Boolean);
  const head = (
    <div className="flex items-center gap-2.5 px-3 py-2">
      <Icon aria-hidden className="text-muted-foreground size-4 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-semibold">
          <Ref href={p.href}>{p.name}</Ref>
        </span>
        {sub.length > 0 && <span className="text-muted-foreground text-xs">{sub.join(" · ")}</span>}
      </div>
      {total > 0 && (
        <div className="flex w-28 shrink-0 flex-col items-end gap-1">
          <span className="text-muted-foreground text-xs tabular-nums">
            {t(`places.count.${p.unit}` as const, { done, total })}
          </span>
          <span aria-hidden className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
            <span
              className="bg-secondary block h-full rounded-full"
              style={{ width: `${(done / total) * 100}%` }}
            />
          </span>
        </div>
      )}
    </div>
  );
  const floors = (p.floors ?? []).filter((f) => !needle || matches(needle, p.name, f.name));
  return (
    <li className="bg-card overflow-hidden rounded-lg border-2">
      {p.floors?.length ? (
        <details open={!!needle && floors.length < p.floors.length} className="group/f">
          <summary className="cursor-pointer list-none">{head}</summary>
          <ul className="flex flex-col divide-y-2 border-t-2">
            {floors.map((f) => (
              <li key={f.href} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                <Ref href={f.href}>{f.name}</Ref>
                {f.boss && (
                  <span className="text-muted-foreground text-xs">{t("section.kind.boss")}</span>
                )}
              </li>
            ))}
          </ul>
        </details>
      ) : (
        head
      )}
    </li>
  );
}
