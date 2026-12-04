import { useMemo } from "react";
import { cn } from "cn";
import { PageHeader } from "@/components/PageHeader";
import { useActiveGuides } from "@/components/dashboard/useActiveGuides";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/base";
import { chapterById } from "@/lib/data";
import {
  combinedPlans,
  combinedSchedule,
  type CombinedChapter,
  type CombinedStep,
} from "@/lib/guide/combined";
import { firstIncompleteChapter } from "@/lib/guide/dashboard";
import { guideProgress, isStepDone } from "@/lib/guide/progress";
import { stepTickId, type Guide } from "@/lib/guide/types";
import { derivedFor } from "@/lib/guide/useDerived";
import { setChecked } from "@/lib/store";
import { useQueryText } from "@/lib/url";

const num = (n: number) => Math.round(n).toLocaleString("en-US");
const viewHref = (g: Guide, stepId?: string) =>
  withBase(`/guides/view?id=${encodeURIComponent(g.id)}${stepId ? `#step-${stepId}` : ""}`);
/** The most grinding per chapter the buffer field takes (percent of what the story pays). */
const MAX_BUFFER = 300;

/** One chapter of the combined plan: what to do there, plan by plan, and whether to move on. */
function ChapterBlock({
  chapter,
  isCurrent,
  isLast,
}: {
  chapter: CombinedChapter;
  isCurrent: boolean;
  isLast: boolean;
}) {
  const t = useTranslations();
  // The chapter's steps, plan by plan, in the order the plans were first placed here.
  const byPlan = new Map<Guide, CombinedStep[]>();
  for (const s of chapter.steps) byPlan.set(s.guide, [...(byPlan.get(s.guide) ?? []), s]);
  const open = chapter.steps.filter((s) => !s.done).length;
  // "1,544 ABS and 3,317 gilda", leaving out the one there is none of.
  const parts = [
    chapter.grindAbs > 0 && t("combined.grindAbs", { n: num(chapter.grindAbs) }),
    chapter.grindGilda > 0 && t("combined.grindGilda", { n: num(chapter.grindGilda) }),
  ].filter((x): x is string => !!x);
  const grind = parts.length > 1 ? t("combined.and", { a: parts[0], b: parts[1] }) : parts[0];
  const id = `combined-${chapter.chapter}`;
  return (
    <section
      aria-labelledby={id}
      className={cn("bg-card flex flex-col rounded-lg border-2", isCurrent && "shadow-sticker-sm")}
    >
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b-2 px-3 py-2">
        <h2 id={id} className="font-heading text-base font-extrabold tracking-tight">
          {t("combined.chapter", { n: chapter.chapter })}
          {isCurrent && (
            <span className="text-secondary ml-2 text-xs font-bold tracking-wider uppercase">
              {t("combined.youAreHere")}
            </span>
          )}
        </h2>
        <p className="text-muted-foreground text-xs tabular-nums">
          {t("combined.spent", {
            abs: num(chapter.spentAbs),
            storyAbs: num(chapter.storyAbs),
            gilda: num(chapter.spentGilda),
            storyGilda: num(chapter.storyGilda),
          })}
        </p>
      </header>
      {chapter.steps.length === 0 ? (
        <p className="text-muted-foreground px-3 py-2 text-sm">{t("combined.nothing")}</p>
      ) : (
        <div className="flex flex-col divide-y">
          {[...byPlan].map(([guide, steps]) => (
            <div key={guide.id} className="flex flex-col gap-1 px-3 py-2">
              <a href={viewHref(guide)} className="text-sm font-semibold hover:underline">
                {guide.title}
              </a>
              <ul className="flex flex-col gap-1">
                {steps.map((s) => (
                  <li key={s.step.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <Checkbox
                      checked={s.done}
                      onCheckedChange={(v) =>
                        setChecked(stepTickId(guide.id, s.step.id), v === true)
                      }
                      aria-label={`${guide.title}: ${s.step.title}`}
                    />
                    <a
                      href={viewHref(guide, s.step.id)}
                      className={cn(
                        "text-sm hover:underline",
                        s.done && "text-muted-foreground line-through",
                      )}
                    >
                      {s.step.title}
                    </a>
                    {(s.abs > 0 || s.gilda > 0) && (
                      <span className="text-muted-foreground text-xs tabular-nums">
                        {t("combined.stepCost", { abs: num(s.abs), gilda: num(s.gilda) })}
                      </span>
                    )}
                    {s.from < chapter.chapter && !s.done && (
                      <span className="text-muted-foreground rounded-full border px-1.5 text-[10px] font-semibold whitespace-nowrap">
                        {t("combined.movedFrom", { n: s.from })}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {(chapter.grindAbs > 0 || chapter.grindGilda > 0 || !isLast) && (
        <footer className="flex flex-col gap-1 border-t-2 px-3 py-2 text-sm">
          {(chapter.grindAbs > 0 || chapter.grindGilda > 0) && (
            <p className="font-medium">{t("combined.grind", { what: grind })}</p>
          )}
          {!isLast && (
            <p className="text-muted-foreground">
              {open > 0
                ? t("combined.moveOnAfter", { n: chapter.chapter + 1 })
                : t("combined.moveOn", { n: chapter.chapter + 1 })}
            </p>
          )}
        </footer>
      )}
    </section>
  );
}

/**
 * The combined plan: the weapon plans on the dashboard fitted together on what the story pays,
 * chapter by chapter, with the grinding buffer the player sets (`?buffer=`, percent). Client-only.
 */
export function CombinedPage() {
  const t = useTranslations();
  const { guides, profile, checks } = useActiveGuides();
  const [raw, setRaw] = useQueryText("buffer");
  const percent = Math.min(MAX_BUFFER, Math.max(0, Math.round(Number(raw) || 0)));
  const plans = useMemo(() => combinedPlans(guides), [guides]);
  const currentId = profile.dashboard.currentChapter ?? firstIncompleteChapter(guides, checks);
  const current = chapterById.get(currentId)?.number ?? 1;
  const chapters = useMemo(
    () =>
      combinedSchedule(plans, {
        buffer: percent / 100,
        current,
        isDone: (g, s) => isStepDone(g, s, checks),
        derive: derivedFor,
      }),
    [plans, percent, current, checks],
  );

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <PageHeader className="mb-0" title={t("combined.title")} description={t("combined.intro")} />

      {plans.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-lg border-2 border-dashed p-4">
          <p className="text-muted-foreground text-sm">{t("combined.empty")}</p>
          <Button nativeButton={false} render={<a href={withBase("/guides")} />}>
            {t("help.plans.link")}
          </Button>
        </div>
      ) : (
        <>
          <section aria-labelledby="combined-weapons" className="flex flex-col gap-2">
            <h2
              id="combined-weapons"
              className="font-heading text-base font-extrabold tracking-tight"
            >
              {t("combined.weapons")}
            </h2>
            <ul className="bg-card divide-y-2 overflow-hidden rounded-lg border-2">
              {plans.map((g) => {
                const p = guideProgress(g, checks);
                const next = g.steps.find((s) => !isStepDone(g, s, checks));
                return (
                  <li
                    key={g.id}
                    className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2"
                  >
                    <a href={viewHref(g)} className="text-sm font-semibold hover:underline">
                      {g.title}
                    </a>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {t("guides.stages", { done: p.done, total: p.total })}
                      {" · "}
                      {next ? t("combined.next", { title: next.title }) : t("dash.allDone")}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          <label className="bg-card flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border-2 px-3 py-2 text-sm">
            <span className="font-semibold">{t("combined.buffer")}</span>
            <span className="flex items-center gap-1">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={MAX_BUFFER}
                step={5}
                value={percent}
                onChange={(e) => setRaw(e.target.value === "0" ? "" : e.target.value)}
                className="bg-background w-20 rounded-md border-2 px-2 py-1 text-right tabular-nums"
              />
              %
            </span>
            <span className="text-muted-foreground min-w-0 flex-1 basis-64 text-xs">
              {t("combined.bufferHint")}
            </span>
          </label>

          {chapters.map((c, i) => (
            <ChapterBlock
              key={c.chapter}
              chapter={c}
              isCurrent={c.chapter === current}
              isLast={i === chapters.length - 1}
            />
          ))}
        </>
      )}
    </div>
  );
}
