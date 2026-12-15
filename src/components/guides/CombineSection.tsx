import { useMemo, useState } from "react";
import { CombinedSummary } from "@/components/guides/CombinedSummary";
import { PlanPicker } from "@/components/guides/PlanPicker";
import { PenLineIcon, XIcon } from "lucide-react";
import { cn } from "cn";
import { useActiveGuides } from "@/components/tracking/useActiveGuides";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/app/base";
import { chapterById } from "@/lib/gamedata/checklist/data";
import { buildTarget, weaponGuides } from "@/lib/plans/builtin";
import { planView } from "@/lib/content/plan-view";
import { guideView } from "@/lib/content/guide-view";
import {
  combinePlans,
  DEFAULT_BUFFER,
  editCollectionHref,
  type CombinedChapter,
  type CombinedStep,
} from "@/lib/plans/combine/combined";
import { firstIncompleteChapter } from "@/lib/guide/view/dashboard";
import { isStoryPlan } from "@/lib/plans/combine/load";
import { isStepDone } from "@/lib/guide/view/progress";
import { titleWith, type Guide, type Step } from "@/lib/guide/types";
import { derivedFor } from "@/lib/guide/view/use-derived";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { COLLECTIONS_PATH, CREATE_GUIDE_PATH } from "@/lib/guide/edit/paths";
import { saveCollection } from "@/lib/state/store";
import { useQueryChoice, useQueryText } from "@/lib/app/url";
import { num } from "@/lib/app/format";

/** The most grinding per chapter the buffer field takes (percent of what the story pays). */
const MAX_BUFFER = 300;
const DEFAULT_PERCENT = String(Math.round(DEFAULT_BUFFER * 100));
const heading = "font-heading text-base font-extrabold tracking-tight";

const targetName = (g: Guide): string => {
  const id = buildTarget(g);
  return id ? getWeapon(id).name : g.title;
};

/** One chapter of the combined plan: what to do there, plan by plan, and whether to move on. */
function ChapterBlock({ chapter, isLast }: { chapter: CombinedChapter; isLast: boolean }) {
  const t = useTranslations();
  // The chapter's steps, plan by plan, in the order the plans were first placed here.
  const byPlan = new Map<Guide, CombinedStep[]>();
  for (const s of chapter.steps) byPlan.set(s.guide, [...(byPlan.get(s.guide) ?? []), s]);
  // "1,544 ABS and 3,317 gilda", leaving out the one there is none of.
  const parts = [
    chapter.grindAbs > 0 && t("combined.grindAbs", { n: num(chapter.grindAbs) }),
    chapter.grindGilda > 0 && t("combined.grindGilda", { n: num(chapter.grindGilda) }),
  ].filter((x): x is string => !!x);
  const grind = parts.length > 1 ? t("combined.and", { a: parts[0], b: parts[1] }) : parts[0];
  // A work step says how far it takes the weapon and with what (a split step is told apart by it).
  const workText = (step: Step) => {
    // A side weapon made ahead: bought and levelled here, filled and synthed with its step.
    if (step.prepare)
      return t("combined.made", {
        what: step.prepare.recipes
          .map((r) => r.stages.at(-1)!)
          .map((s) => `${getWeapon(s.weaponId).name} +${s.levelTo}`)
          .join(", "),
        weapon: getWeapon(step.prepare.weaponId).name,
      });
    if (!step.build) return step.title;
    const spheres = step.build.synths.flatMap((u) =>
      u.kind === "sphere" ? [getWeapon(u.recipe.stages.at(-1)!.weaponId).name] : [],
    );
    const items = step.build.synths.reduce((n, u) => n + (u.kind === "item" ? u.count : 0), 0);
    const withWhat = [...spheres, ...(items ? [t("combined.items", { n: items })] : [])].join(", ");
    const to = t("combined.work", { weapon: step.title, level: step.build.levelTo });
    return withWhat ? t("combined.workWith", { work: to, what: withWhat }) : to;
  };
  const id = `combined-${chapter.chapter}`;
  return (
    <section aria-labelledby={id} className="bg-card flex flex-col rounded-lg border-2">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b-2 px-3 py-2">
        <h3 id={id} className={heading}>
          {t("combined.chapter", { n: chapter.chapter })}
        </h3>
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
          {[...byPlan].map(([guide, steps], i) => (
            // (The same plan can be in twice: the position tells them apart.)
            <div key={i} className="flex flex-col gap-1 px-3 py-2">
              <span className="text-sm font-semibold">{guide.title}</span>
              <ul className="flex flex-col gap-1">
                {steps.map((s) => (
                  <li key={s.step.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className={cn("text-sm", s.done && "text-muted-foreground line-through")}>
                      {workText(s.step)}
                    </span>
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
                    {s.ahead !== undefined && !s.done && (
                      <span className="border-secondary rounded-full border px-1.5 text-[10px] font-semibold whitespace-nowrap">
                        {t("combined.aheadOf", { n: s.ahead })}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {(grind || !isLast) && (
        <footer className="flex flex-col gap-1 border-t-2 px-3 py-2 text-sm">
          {grind && <p className="font-medium">{t("combined.grind", { what: grind })}</p>}
          {!isLast && (
            <p className="text-muted-foreground">
              {t("combined.moveOn", { n: chapter.chapter + 1 })}
            </p>
          )}
        </footer>
      )}
    </section>
  );
}

/**
 * Collections: pick the user's own guides and weapon plans (their own or built-in ones) to follow
 * together (`?guides=`, `?plans=`), and whether the plans are fitted to the story (`?fit=off` keeps
 * them as written) with the grinding accepted per chapter (`?buffer=`); see the plans fitted chapter
 * by chapter, and save it all as a collection under Guides (`?replace=` changes a saved one).
 */
export function CombineSection() {
  const t = useTranslations();
  const { guides: active, profile, checks } = useActiveGuides();
  const [rawPlans, setRawPlans] = useQueryText("plans");
  const [rawGuides, setRawGuides] = useQueryText("guides");
  // The plans fitted to the story, or followed as they are written (`?fit=off`).
  const [fitChoice, setFit] = useQueryChoice("fit", ["on", "off"] as const, "on");
  const fit = fitChoice === "on";
  // The grinding accepted, in percent: 30 unless the URL says otherwise.
  const [rawBuffer, setRawBuffer] = useQueryText("buffer");
  const [bufferText, setBufferText] = useState(rawBuffer || DEFAULT_PERCENT);
  // Editing a saved collection (`?replace=<collection id>`): the new one takes its place.
  const [replace] = useQueryText("replace");
  const replaced = profile.collections.find((c) => c.id === replace);
  const [name, setName] = useState<string | null>(null);
  // What a chapter leaves over goes to work that would come later: levels of the weapons held,
  // ability coins, and a side weapon bought and levelled (`?ahead=off` to keep everything with its
  // step).
  const [ahead, setAhead] = useQueryChoice("ahead", ["on", "off"] as const, "on");
  const percent = Math.min(MAX_BUFFER, Math.max(0, Math.round(Number(bufferText) || 0)));
  const setBuffer = (text: string) => {
    setBufferText(text);
    const value = String(Math.min(MAX_BUFFER, Math.max(0, Math.round(Number(text) || 0))));
    setRawBuffer(value === DEFAULT_PERCENT ? "" : value);
  };

  // The profile's own plans as they are (not as a collection places them).
  const own = useMemo(
    () => profile.plans.map((p) => planView(p)).filter(isStoryPlan),
    [profile.plans],
  );
  // The profile's own guides (notes on the story), to add to a collection.
  const ownGuides = useMemo(() => profile.guides.map((g) => guideView(g)), [profile.guides]);
  // The saved collections, to edit: each with what it holds, named.
  const saved = useMemo(() => {
    const plans = new Map(profile.plans.map((x) => [x.id, planView(x)]));
    const guides = new Map(ownGuides.map((g) => [g.id, g]));
    return profile.collections.map((c) => ({
      collection: c,
      id: c.id,
      name: c.name,
      fitted: c.combine.mode === "fit",
      holds: [
        ...c.guideIds.flatMap((id) => (guides.has(id) ? [guides.get(id)!.title] : [])),
        ...c.planIds.flatMap((id) => (plans.has(id) ? [targetName(plans.get(id)!)] : [])),
      ],
    }));
  }, [profile.collections, profile.plans, ownGuides]);
  const pickedGuides = useMemo(() => {
    const ids = new Set(rawGuides.split(",").filter(Boolean));
    return ownGuides.filter((g) => ids.has(g.id));
  }, [rawGuides, ownGuides]);
  const toggleGuide = (id: string, on: boolean) => {
    const ids = new Set(pickedGuides.map((g) => g.id));
    if (on) ids.add(id);
    else ids.delete(id);
    setRawGuides(
      ownGuides
        .filter((g) => ids.has(g.id))
        .map((g) => g.id)
        .join(","),
    );
  };

  const builtin = useMemo(
    () => weaponGuides.filter(isStoryPlan).sort((a, b) => a.title.localeCompare(b.title)),
    [],
  );
  // The picked plans, in the order they were added. The same plan can be added more than once:
  // each further one is a plan of its own here, told apart by a number in its title.
  const picked = useMemo(() => {
    const byId = new Map([...own, ...builtin].map((g) => [g.id, g]));
    const seen = new Map<string, number>();
    return rawPlans
      .split(",")
      .filter(Boolean)
      .flatMap((id) => {
        const g = byId.get(id);
        if (!g) return [];
        const n = (seen.get(id) ?? 0) + 1;
        seen.set(id, n);
        return [n === 1 ? g : { ...g, title: titleWith(g.title, ` (${n})`) }];
      });
  }, [rawPlans, own, builtin]);
  const add = (g: Guide) => setRawPlans([...picked.map((x) => x.id), g.id].join(","));
  const removeAt = (index: number) =>
    setRawPlans(
      picked
        .filter((_, i) => i !== index)
        .map((x) => x.id)
        .join(","),
    );
  // What the collection holds in all.
  const count = picked.length + pickedGuides.length;

  // Nothing still to do is planned for a chapter the dashboard has left behind.
  const currentId = profile.dashboard.currentChapter ?? firstIncompleteChapter(active, checks);
  const current = chapterById.get(currentId)?.number ?? 1;
  const combined = useMemo(
    () =>
      !fit || picked.length < 1
        ? { chapters: [], plans: [] }
        : combinePlans(picked, {
            buffer: percent / 100,
            levelAhead: ahead === "on",
            makeAhead: ahead === "on",
            coinsAhead: ahead === "on",
            current,
            // Only the user's own plans have progress; a built-in one starts fresh.
            isDone: (g, s) => g.kind === "custom" && isStepDone(g, s, checks),
            derive: derivedFor,
          }),
    [fit, picked, percent, ahead, current, checks],
  );
  const chapters = combined.chapters;
  const defaultName =
    replaced?.name ??
    t("combined.name", {
      things: [...pickedGuides.map((g) => g.title), ...picked.map(targetName)].join(", "),
    });

  const save = async () => {
    // The collection keeps the plans as they are and how they are fitted, if they are: it places
    // them again from that wherever it is shown.
    await saveCollection({
      name: (name ?? defaultName).trim() || defaultName,
      guideIds: pickedGuides.map((g) => g.id),
      planIds: picked.map((g) => g.id),
      combine: fit
        ? { mode: "fit", grinding: percent / 100, useLeftover: ahead === "on" }
        : { mode: "as-is" },
      // An edited combined plan stays the collection it was.
      ...(replaced ? { replace: replaced.id } : {}),
    });
    // Guides, where the collection is switched on.
    location.href = withBase("/guides");
  };

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {saved.length > 0 && (
        <section aria-labelledby="combine-saved" className="flex flex-col gap-2">
          <h2 id="combine-saved" className={heading}>
            {t("combined.saved")}
          </h2>
          <ul className="bg-card divide-border/30 divide-y rounded-lg border-2">
            {saved.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-3 py-2">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold">{c.name}</span>
                  <span className="text-muted-foreground truncate text-xs">
                    {t(c.fitted ? "combined.savedFitted" : "combined.savedAsIs")} ·{" "}
                    {c.holds.join(", ")}
                  </span>
                </span>
                {replaced?.id === c.id ? (
                  <span className="bg-accent text-accent-foreground rounded-full border-2 px-2.5 py-0.5 text-xs font-semibold">
                    {t("combined.editingNow")}
                  </span>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    nativeButton={false}
                    aria-label={t("combined.editNamed", { name: c.name })}
                    render={<a href={withBase(editCollectionHref(c.collection))} />}
                  >
                    {t("combined.edit")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {replaced && (
            <p className="text-sm">
              {t("combined.editing", { name: replaced.name })}{" "}
              <a
                href={withBase(COLLECTIONS_PATH)}
                className="font-semibold whitespace-nowrap underline"
              >
                {t("combined.new")} →
              </a>
            </p>
          )}
        </section>
      )}

      <section aria-labelledby="combine-guides" className="flex flex-col gap-2">
        <h2 id="combine-guides" className={heading}>
          {t("combined.guides")}
        </h2>
        {ownGuides.length === 0 ? (
          <div className="bg-card flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border-2 border-dashed px-3 py-2">
            <p className="text-muted-foreground min-w-0 flex-1 basis-60 text-sm">
              {t("combined.noGuides")}
            </p>
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<a href={withBase(CREATE_GUIDE_PATH)} />}
            >
              <PenLineIcon />
              {t("combined.writeGuide")}
            </Button>
          </div>
        ) : (
          <ul className="bg-card divide-border/30 divide-y rounded-lg border-2">
            {ownGuides.map((g) => (
              <li key={g.id}>
                <label className="flex items-center gap-3 px-3 py-2 text-sm">
                  <Checkbox
                    checked={pickedGuides.some((x) => x.id === g.id)}
                    onCheckedChange={(on) => toggleGuide(g.id, on)}
                  />
                  <span className="min-w-0 flex-1 truncate font-semibold">{g.title}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="combine-pick" className="flex flex-col gap-2">
        <h2 id="combine-pick" className={heading}>
          {t("combined.pick")}
        </h2>
        <PlanPicker own={own} builtin={builtin} onPick={add} label={t("combined.pick")} />
      </section>

      <section aria-labelledby="combine-picked" className="flex flex-col gap-2">
        <h2 id="combine-picked" className={heading}>
          {t("combined.picked", { n: picked.length })}
        </h2>
        {picked.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("combined.pickedNone")}</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {picked.map((g, i) => (
              <li key={`${g.id}-${i}`}>
                <button
                  type="button"
                  aria-label={t("combined.remove", { title: g.title })}
                  onClick={() => removeAt(i)}
                  className="bg-accent text-accent-foreground shadow-sticker-sm flex max-w-full items-center gap-1 rounded-full border-2 px-2.5 py-0.5 text-xs font-semibold"
                >
                  <span className="truncate">{g.title}</span>
                  <XIcon className="size-3 shrink-0" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <label className="bg-card flex items-start gap-3 rounded-lg border-2 px-3 py-2 text-sm">
        <Switch
          checked={fit}
          onCheckedChange={(on) => setFit(on ? "on" : "off")}
          className="mt-0.5"
        />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="font-semibold">{t("combined.fit")}</span>
          <span className="text-muted-foreground text-xs">
            {t(fit ? "combined.fitHint" : "combined.asIsHint")}
          </span>
        </span>
      </label>

      {fit && (
        <label className="bg-card flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border-2 px-3 py-2 text-sm">
          <span className="font-semibold">{t("combined.buffer")}</span>
          <span className="flex items-center gap-1">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_BUFFER}
              step={5}
              value={bufferText}
              onChange={(e) => setBuffer(e.target.value)}
              className="bg-background w-20 rounded-md border-2 px-2 py-1 text-right tabular-nums"
            />
            %
          </span>
          <span className="text-muted-foreground min-w-0 flex-1 basis-64 text-xs">
            {t("combined.bufferHint")}
          </span>
        </label>
      )}

      {fit && (
        <label className="bg-card flex items-start gap-3 rounded-lg border-2 px-3 py-2 text-sm">
          <Switch
            checked={ahead === "on"}
            onCheckedChange={(on) => setAhead(on ? "on" : "off")}
            className="mt-0.5"
          />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="font-semibold">{t("combined.ahead")}</span>
            <span className="text-muted-foreground text-xs">{t("combined.aheadHint")}</span>
          </span>
        </label>
      )}

      {count < 1 ? (
        <p className="text-muted-foreground rounded-lg border-2 border-dashed p-4 text-sm">
          {t("combined.empty")}
        </p>
      ) : (
        <section
          aria-labelledby={fit && chapters.length > 0 ? "combine-result" : undefined}
          className="flex flex-col gap-3"
        >
          {fit && chapters.length > 0 && (
            <>
              <h2 id="combine-result" className={heading}>
                {t("combined.result")}
              </h2>
              {current > chapters[0].chapter && (
                <p className="text-muted-foreground text-sm">
                  {t("combined.fromChapter", { n: current })}
                </p>
              )}
              <CombinedSummary combined={combined} />
              {chapters.map((c, i) => (
                <ChapterBlock key={c.chapter} chapter={c} isLast={i === chapters.length - 1} />
              ))}
            </>
          )}
          <div className="bg-card flex flex-col gap-3 rounded-lg border-2 p-3">
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t("combined.nameLabel")}
              <Input
                value={name ?? defaultName}
                maxLength={200}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <p className="text-muted-foreground text-sm">
              {t(replaced ? "combined.replaceHint" : "combined.saveHint")}
            </p>
            <div>
              <Button onClick={() => void save()}>
                {t(replaced ? "combined.replace" : "combined.save")}
              </Button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
