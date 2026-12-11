import { useChecks } from "@/lib/state/use-app-store";
import { cn } from "cn";
import { withBase } from "@/lib/app/base";
import { CheckRow } from "@/components/chapter/CheckRow";
import { weapons } from "@/lib/gamedata/weapons";
import { tick } from "@/lib/gamedata/checklist/ticks";
import { useTranslations } from "@/i18n";
import { chapters, sectionById } from "@/lib/gamedata/checklist/data";
import { sphedaMedals } from "@/lib/gamedata/checklist/reference";
import { setChecked } from "@/lib/state/store";
import { TrackerLayout, type TrackerGroup } from "./TrackerLayout";
import { Ref } from "@/components/db/kit";
import { chapterHref, dbHref } from "@/lib/db/routes";

export function SphedaTracker() {
  const t = useTranslations();
  const checks = useChecks();
  const clubs = weapons.weapons
    .filter((w) => w.type === "club")
    // Weakest first.
    .sort((a, b) => a.maxAttack - b.maxAttack || a.name.localeCompare(b.name));
  const owned = clubs.filter((c) => checks[tick.weapon(c.id)]).length;
  const done = sphedaMedals.filter((m) => checks[m.id]).length;

  const groups: TrackerGroup[] = chapters.flatMap((c) => {
    const medals = sphedaMedals.filter((m) => sectionById.get(m.sectionId)?.chapterId === c.id);
    if (!medals.length) return [];
    const title = `${c.number}. ${c.title}`;
    return [
      {
        id: c.id,
        label: t("guides.chapterShort", { n: c.number }),
        title,
        count: {
          done: medals.filter((m) => checks[m.id]).length,
          total: medals.length,
        },
        children: (
          <>
            {medals.map((m) => (
              <CheckRow
                key={m.id}
                dense
                checked={!!checks[m.id]}
                onChange={(v) => setChecked(m.id, v)}
                label={<span className="font-semibold">{m.value}</span>}
                detail={
                  <Ref href={dbHref("floor", m.sectionId)}>
                    {sectionById.get(m.sectionId)?.title}
                  </Ref>
                }
              />
            ))}
            <a
              className="text-muted-foreground block px-2 py-1.5 text-xs underline"
              href={withBase(chapterHref(c.id))}
            >
              {t("spheda.openChapter")}
            </a>
          </>
        ),
      },
    ];
  });
  // Open the first chapter that still has prizes to win.
  const firstOpen = groups.find((g) => g.count && g.count.done < g.count.total);
  if (firstOpen) firstOpen.defaultOpen = true;

  return (
    <TrackerLayout
      totals={[
        { label: t("spheda.medals"), done, total: sphedaMedals.length },
        { label: t("spheda.clubsOwned"), done: owned, total: clubs.length },
      ]}
      before={
        <section aria-labelledby="spheda-clubs" className="flex flex-col gap-2">
          <h2 id="spheda-clubs" className="font-heading text-base font-extrabold tracking-tight">
            {t("spheda.clubs")}
          </h2>
          <ul className="flex flex-wrap gap-1.5">
            {clubs.map((c) => {
              const have = !!checks[tick.weapon(c.id)];
              return (
                <li key={c.id} className="flex items-stretch">
                  <label
                    className={cn(
                      "relative flex items-center rounded-l-full border-2 px-3 py-1 text-xs font-semibold has-focus-visible:ring-2 has-focus-visible:ring-ring",
                      have
                        ? "bg-accent text-accent-foreground"
                        : "border-border/50 text-muted-foreground",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="absolute inset-0 cursor-pointer appearance-none rounded-[inherit] outline-none"
                      checked={have}
                      onChange={(e) => setChecked(tick.weapon(c.id), e.target.checked)}
                      aria-label={t("spheda.own", { club: c.name })}
                    />
                    {have ? "✓ " : ""}
                    {c.name}
                  </label>
                  <a
                    href={withBase(dbHref("weapon", c.id))}
                    aria-label={t("spheda.openWeapon", { club: c.name })}
                    className={cn(
                      "grid place-items-center rounded-r-full border-2 border-l-0 px-2 text-xs",
                      have ? "border-border" : "border-border/50 text-muted-foreground",
                    )}
                  >
                    ›
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      }
      groups={groups}
    />
  );
}
