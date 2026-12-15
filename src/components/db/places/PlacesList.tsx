// The Places list in story order: a rail of chapters, each with the places it opens and how far
// the player is with each; the player's chapter open, the ones before folded, the ones after dimmed.
import { Building2Icon, CheckIcon, ClockIcon, HammerIcon, SwordsIcon } from "lucide-react";
import { cn } from "cn";
import { useTranslations } from "@/i18n";
import { useQueryChoice, useQueryText } from "@/lib/app/url";
import { useChecks, useProfile } from "@/lib/state/use-app-store";
import type { PlaceItem, PlacesChapter } from "@/lib/db/places";
import { Gate } from "@/components/Gate";
import { Empty, FilterChips, Ref, StickyBar, matches } from "../kit";

const SHOWS = ["all", "towns", "future", "dungeons"] as const;
type Show = (typeof SHOWS)[number];

const ICONS = { town: Building2Icon, georama: HammerIcon, future: ClockIcon, dungeon: SwordsIcon };

/** Done and total of a place's groups: a group is done when all its ticks are. */
export function progressOf(groups: string[][], checks: Record<string, true>) {
  return { done: groups.filter((g) => g.every((id) => checks[id])).length, total: groups.length };
}

export function PlacesList({ chapters }: { chapters: PlacesChapter[] }) {
  const t = useTranslations();
  const checks = useChecks();
  const profile = useProfile();
  const [q, setQ] = useQueryText("q");
  const [show, setShow] = useQueryChoice<Show>("show", SHOWS, "all");
  const needle = q.trim().toLowerCase();

  const left = (c: PlacesChapter) =>
    c.places.reduce((n, p) => {
      const { done, total } = progressOf(p.groups, checks);
      return n + total - done;
    }, 0);
  // The chapter the player says they are in, or else the first with something left.
  const current =
    chapters.find((c) => c.id === profile.dashboard.currentChapter)?.number ??
    chapters.find((c) => left(c) > 0)?.number ??
    chapters[0]?.number;

  const kept = (p: PlaceItem) =>
    (show === "all" ||
      (show === "towns" && (p.kind === "town" || p.kind === "georama")) ||
      (show === "future" && p.kind === "future") ||
      (show === "dungeons" && p.kind === "dungeon")) &&
    (matches(needle, p.name) || (p.floors ?? []).some((f) => matches(needle, f.name)));
  const shown = chapters
    .map((c) => ({ ...c, places: c.places.filter(kept) }))
    .filter((c) => c.places.length > 0);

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
        {shown.map((c, i) => {
          const rest = left(chapters.find((x) => x.id === c.id)!);
          const past = c.number < current;
          const future = c.number > current;
          const last = i === shown.length - 1;
          return (
            <li key={c.id} className="flex gap-3">
              <div className="flex flex-col items-center">
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-full border-2 text-xs font-bold tabular-nums",
                    c.number === current && "bg-primary text-primary-foreground shadow-sticker-sm",
                    past && rest === 0 && "bg-secondary",
                    future && "text-muted-foreground border-border/60",
                  )}
                >
                  {past && rest === 0 ? (
                    <CheckIcon className="size-3.5" strokeWidth={3} />
                  ) : (
                    c.number
                  )}
                </span>
                {!last && <span aria-hidden className="bg-border/60 w-0.5 flex-1" />}
              </div>
              <details
                open={c.number === current || !!needle || show !== "all"}
                className={cn("group mb-4 min-w-0 flex-1", future && "opacity-70")}
              >
                <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 pt-0.5">
                  <span className="font-heading text-base font-extrabold tracking-tight">
                    {c.number}. {c.title}
                    {c.number === current && (
                      <span className="bg-accent text-accent-foreground ml-2 rounded-full border-2 px-2 py-0.5 align-middle text-[11px] font-semibold">
                        {t("places.here")}
                      </span>
                    )}
                  </span>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {future
                      ? t("places.notYet")
                      : rest === 0
                        ? t("places.allDone")
                        : t("places.left", { n: rest })}
                  </span>
                  <span className="text-muted-foreground w-full text-xs group-open:hidden">
                    {c.places.map((p) => p.name).join(" · ")}
                  </span>
                </summary>
                <ul className="mt-2 flex flex-col gap-2">
                  {c.places.map((p) => (
                    <PlaceRow key={p.id} place={p} checks={checks} needle={needle} />
                  ))}
                </ul>
              </details>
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
    p.kind === "future" && p.of && t("places.futureOf", { name: p.of }),
    p.kind === "dungeon" && p.of && t("places.backIn", { name: p.of }),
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
