import { useTranslations } from "@/i18n";
import { core } from "@/lib/gamedata";
import { fishing } from "@/lib/gamedata/fishing";
import { dbHref, dbListHref, productHref } from "@/lib/db/routes";
import { fishingGoals, type FishingGoal } from "@/lib/minigames/fishing";
import { setChecked } from "@/lib/state/store";
import { useChecks } from "@/lib/state/use-app-store";
import { CheckRow } from "@/components/chapter/CheckRow";
import { Chip, Detail, Empty, matches, nameOf, Ref, Section } from "../kit";
import { FishRef, Refs } from "./parts";

const sectionChapterTitle = new Map(core.sections.map((s) => [s.id, s.title]));
const contestName = new Map(fishing.contests.map((c) => [c.id, c.name]));
const className = new Map(
  fishing.contests.flatMap((c) => c.classes.map((cl) => [cl.id, cl.name] as const)),
);

const goalText = (g: FishingGoal) =>
  g.kind === "medal"
    ? [nameOf("sections", g.sectionId), ...g.fish.map((id) => nameOf("fish", id))]
    : g.kind === "recruit"
      ? [nameOf("npcs", g.npcId), nameOf("fish", g.fishId)]
      : g.kind === "trophy"
        ? [g.name, nameOf("fish", g.fishId)]
        : [
            contestName.get(g.contestId),
            nameOf("items", g.prize.itemId),
            nameOf("weapons", g.prize.weaponId),
          ];

/** What fishing is for, by chapter: medals and recruits to tick, trophies and first wins to know. */
export function GoalsTab({ needle }: { needle: string }) {
  const t = useTranslations();
  const checks = useChecks();
  const shown = fishingGoals.filter((g) => matches(needle, ...goalText(g)));
  if (!shown.length) return <Empty>{t("reference.noMatch")}</Empty>;
  const tickable = shown.filter((g) => "tickId" in g);
  const done = tickable.filter((g) => "tickId" in g && checks[g.tickId]).length;
  const chapters = [...new Set(shown.map((g) => g.chapter))];
  return (
    <>
      <p className="text-muted-foreground text-sm">
        {t("fishing.goals.intro", { done, total: tickable.length })}
      </p>
      {chapters.map((n) => (
        <Section key={n} title={t("fishing.goals.chapter", { n })}>
          {shown
            .filter((g) => g.chapter === n)
            .map((g, i) => (
              <li key={i} className="px-1 py-0.5">
                <Goal goal={g} checked={"tickId" in g && !!checks[g.tickId]} />
              </li>
            ))}
        </Section>
      ))}
    </>
  );
}

function Goal({ goal: g, checked }: { goal: FishingGoal; checked: boolean }) {
  const t = useTranslations();
  if (g.kind === "medal")
    return (
      <CheckRow
        dense
        checked={checked}
        onChange={(v) => setChecked(g.tickId, v)}
        label={
          <>
            <span className="font-semibold">{t("fishing.goals.medal", { cm: g.centimeters })}</span>
            <Ref href={dbHref("floor", g.sectionId)}>{sectionChapterTitle.get(g.sectionId)}</Ref>
          </>
        }
        detail={
          g.fish.length ? (
            <>
              {t("fishing.goals.livesHere")} <Refs ids={g.fish} of={(id) => <FishRef id={id} />} />
            </>
          ) : undefined
        }
      />
    );
  if (g.kind === "recruit")
    return (
      <CheckRow
        dense
        checked={checked}
        onChange={(v) => setChecked(g.tickId, v)}
        label={
          <>
            <span className="font-semibold">{t("fishing.goals.recruit")}</span>
            <Ref href={dbHref("npc", g.npcId)}>{nameOf("npcs", g.npcId)}</Ref>
          </>
        }
        detail={
          <>
            <FishRef id={g.fishId} />
            {g.centimeters ? ` · ${t("fishing.goals.atLeast", { cm: g.centimeters })}` : ""}
          </>
        }
      />
    );
  // Trophies and first wins have no tick of their own.
  return (
    <div className="flex min-h-9 items-start gap-2.5 px-2 py-1.5 text-sm">
      <Chip tone="dashed">
        {g.kind === "trophy" ? t("fishing.goals.trophy") : t("fishing.goals.firstWin")}
      </Chip>
      <span className="flex min-w-0 flex-col gap-1">
        {g.kind === "trophy" ? (
          <>
            <Ref href={dbListHref("trophies")}>{g.name}</Ref>
            <Detail>
              {t("fishing.goals.catch")} <FishRef id={g.fishId} />
            </Detail>
          </>
        ) : (
          <>
            <span>
              {[contestName.get(g.contestId), g.classId != null && className.get(g.classId)]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <Detail>
              <Ref
                href={productHref({
                  itemId: g.prize.itemId ?? undefined,
                  weaponId: g.prize.weaponId ?? undefined,
                })}
              >
                {g.prize.weaponId
                  ? nameOf("weapons", g.prize.weaponId)
                  : nameOf("items", g.prize.itemId)}
              </Ref>
            </Detail>
          </>
        )}
      </span>
    </div>
  );
}
