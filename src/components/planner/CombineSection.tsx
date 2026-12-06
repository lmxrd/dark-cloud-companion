import { useMemo, useState } from "react";
import { PlusIcon, SearchIcon, UserIcon, XIcon } from "lucide-react";
import { cn } from "cn";
import { useActiveGuides } from "@/components/dashboard/useActiveGuides";
import { TYPE_ICON } from "@/components/planner/WeaponTypeTabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/base";
import { chapterById } from "@/lib/data";
import { planVariant, planVersion, weaponGuides } from "@/lib/guide/builtin";
import {
  combinedCopies,
  combinePlans,
  DEFAULT_BUFFER,
  editCombinedHref,
  type CombinedChapter,
  type CombinedStep,
} from "@/lib/guide/combined";
import { firstIncompleteChapter } from "@/lib/guide/dashboard";
import { isStoryPlan } from "@/lib/guide/load";
import { isStepDone } from "@/lib/guide/progress";
import { titleWith, type Guide, type Step } from "@/lib/guide/types";
import { derivedFor } from "@/lib/guide/useDerived";
import { getWeapon } from "@/lib/planner/sources";
import { saveCollection } from "@/lib/store";
import { useQueryChoice, useQueryText } from "@/lib/url";

const num = (n: number) => Math.round(n).toLocaleString("en-US");
/** The most grinding per chapter the buffer field takes (percent of what the story pays). */
const MAX_BUFFER = 300;
const DEFAULT_PERCENT = String(Math.round(DEFAULT_BUFFER * 100));
const heading = "font-heading text-base font-extrabold tracking-tight";

/** The weapon a plan ends in. */
function targetOf(g: Guide): string | undefined {
  const last = g.steps.findLast((s) => s.build || s.buildUp);
  return last?.buildUp?.weaponId ?? last?.build?.weaponId;
}
const targetName = (g: Guide): string => {
  const id = targetOf(g);
  return id ? getWeapon(id).name : g.title;
};

/** The weapon types in the weapon list's order, and the built-in plan kinds in theirs. */
const TYPE_ORDER = ["wrench", "gun", "club", "sword", "armband"];
const KIND_KEY = { balanced: "balanced", earliest: "earliest", "gilda-max": "gildaMax" } as const;
const KIND_ORDER = Object.keys(KIND_KEY);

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
        <h4 id={id} className={heading}>
          {t("combined.chapter", { n: chapter.chapter })}
        </h4>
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
 * The planner's Combine tab: pick two or more weapon plans (the user's own or built-in ones) and
 * the grinding accepted per chapter (`?plans=` and `?buffer=`), see them fitted together chapter by
 * chapter, and save the result as a collection of plans under My guides.
 */
export function CombineSection() {
  const t = useTranslations();
  const { guides: active, profile, checks } = useActiveGuides();
  const [rawPlans, setRawPlans] = useQueryText("plans");
  // The grinding accepted, in percent: 30 unless the URL says otherwise.
  const [rawBuffer, setRawBuffer] = useQueryText("buffer");
  const [bufferText, setBufferText] = useState(rawBuffer || DEFAULT_PERCENT);
  // Fitting a collection's plans again (`?replace=<collection id>`): the new one takes its place.
  const [replace] = useQueryText("replace");
  const replaced = profile.guides.find((g) => g.collection?.id === replace)?.collection;
  const [name, setName] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  // Levels done as soon as the story has paid for them (`?ahead=off` to keep them with their steps).
  const [ahead, setAhead] = useQueryChoice("ahead", ["on", "off"] as const, "on");
  // Side weapons bought and levelled in a chapter that can't pay for all of them (`?make=off`).
  const [make, setMake] = useQueryChoice("make", ["on", "off"] as const, "on");
  const percent = Math.min(MAX_BUFFER, Math.max(0, Math.round(Number(bufferText) || 0)));
  const setBuffer = (text: string) => {
    setBufferText(text);
    const value = String(Math.min(MAX_BUFFER, Math.max(0, Math.round(Number(text) || 0))));
    setRawBuffer(value === DEFAULT_PERCENT ? "" : value);
  };

  const own = useMemo(() => profile.guides.filter(isStoryPlan), [profile.guides]);
  // The combined plans saved so far, to edit: each collection with its plans, in My guides' order.
  const saved = useMemo(() => {
    const byId = new Map<string, { id: string; name: string; guides: Guide[] }>();
    for (const g of profile.guides) {
      if (!g.collection) continue;
      const c = byId.get(g.collection.id) ?? { ...g.collection, guides: [] };
      c.guides.push(g);
      byId.set(g.collection.id, c);
    }
    return [...byId.values()].filter((c) => c.guides.every(isStoryPlan));
  }, [profile.guides]);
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

  // Nothing still to do is planned for a chapter the dashboard has left behind.
  const currentId = profile.dashboard.currentChapter ?? firstIncompleteChapter(active, checks);
  const current = chapterById.get(currentId)?.number ?? 1;
  const combined = useMemo(
    () =>
      picked.length < 2
        ? { chapters: [], plans: [] }
        : combinePlans(picked, {
            buffer: percent / 100,
            levelAhead: ahead === "on",
            makeAhead: make === "on",
            current,
            // Only the user's own plans have progress; a built-in one starts fresh.
            isDone: (g, s) => g.kind === "custom" && isStepDone(g, s, checks),
            derive: derivedFor,
          }),
    [picked, percent, ahead, make, current, checks],
  );
  const chapters = combined.chapters;
  const defaultName =
    replaced?.name ?? t("combined.name", { weapons: picked.map(targetName).join(", ") });

  // The plans by the weapon they end in: the user's own first, then the built-in kinds.
  const rows = useMemo(() => {
    const byWeapon = new Map<string, { own: Guide[]; builtin: Guide[] }>();
    const at = (g: Guide) => {
      const id = targetOf(g) ?? g.id;
      if (!byWeapon.has(id)) byWeapon.set(id, { own: [], builtin: [] });
      return byWeapon.get(id)!;
    };
    for (const g of own) at(g).own.push(g);
    for (const g of builtin) at(g).builtin.push(g);
    for (const r of byWeapon.values())
      r.builtin.sort(
        (a, b) =>
          KIND_ORDER.indexOf(planVariant(a.id) ?? "") - KIND_ORDER.indexOf(planVariant(b.id) ?? ""),
      );
    const type = (id: string) => TYPE_ORDER.indexOf(getWeapon(id).type);
    return [...byWeapon]
      .map(([id, plans]) => ({ weapon: getWeapon(id), ...plans }))
      .sort(
        (a, b) =>
          type(a.weapon.id) - type(b.weapon.id) || a.weapon.name.localeCompare(b.weapon.name),
      );
  }, [own, builtin]);
  const needle = search.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      !needle ||
      r.weapon.name.toLowerCase().includes(needle) ||
      [...r.own, ...r.builtin].some((g) => g.title.toLowerCase().includes(needle)),
  );

  const save = () => {
    saveCollection(
      combinedCopies(combined, {
        name: (name ?? defaultName).trim() || defaultName,
        // (The plans of a collection being replaced give their titles back.)
        taken: profile.guides
          .filter((g) => !replaced || g.collection?.id !== replaced.id)
          .map((g) => g.title),
        versionOf: (g) => planVersion(g.id),
        // An edited combined plan stays the collection it was.
        ...(replaced ? { collectionId: replaced.id } : {}),
        fit: { buffer: percent / 100, levelAhead: ahead === "on", makeAhead: make === "on" },
      }),
      replaced ? { replace: replaced.id } : {},
    );
    // A page of its own: My guides, where the collection is switched on.
    location.href = withBase("/guides");
  };

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <p className="text-muted-foreground text-sm">{t("combined.intro")}</p>

      {saved.length > 0 && (
        <section aria-labelledby="combine-saved" className="flex flex-col gap-2">
          <h3 id="combine-saved" className={heading}>
            {t("combined.saved")}
          </h3>
          <ul className="bg-card divide-border/30 divide-y rounded-lg border-2">
            {saved.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-3 py-2">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold">{c.name}</span>
                  <span className="text-muted-foreground truncate text-xs">
                    {t("combined.savedCount", { n: c.guides.length })} ·{" "}
                    {c.guides.map(targetName).join(", ")}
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
                    render={<a href={withBase(editCombinedHref(c.guides))} />}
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
                href={withBase("/tools/planner/combine")}
                className="font-semibold whitespace-nowrap underline"
              >
                {t("combined.new")} →
              </a>
            </p>
          )}
        </section>
      )}

      <section aria-labelledby="combine-pick" className="flex flex-col gap-2">
        <h3 id="combine-pick" className={heading}>
          {t("combined.pick")}
        </h3>
        <label className="bg-card focus-within:ring-ring flex h-10 items-center gap-2 rounded-md border-2 px-3 focus-within:ring-2">
          <SearchIcon className="text-muted-foreground size-4" aria-hidden />
          <input
            type="search"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            placeholder={t("combined.search")}
            aria-label={t("combined.search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <ul className="bg-card divide-border/30 max-h-56 divide-y overflow-y-auto rounded-lg border-2">
          {shown.length === 0 && (
            <li className="text-muted-foreground px-3 py-2 text-sm">{t("combined.noMatch")}</li>
          )}
          {shown.map(({ weapon, own: mine, builtin: kinds }) => {
            const Icon = TYPE_ICON[weapon.type];
            return (
              <li
                key={weapon.id}
                role="group"
                aria-label={weapon.name}
                className="flex flex-col gap-1.5 px-3 py-2"
              >
                <span className="flex items-center gap-2">
                  {Icon && <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />}
                  <span className="truncate text-sm font-semibold">{weapon.name}</span>
                </span>
                {/* The weapon's plans as pills under its name: the user's own first, then the built-in kinds. */}
                <span className="flex flex-wrap gap-1.5 pl-6">
                  {[...mine, ...kinds].map((g) => {
                    const kind = KIND_KEY[planVariant(g.id) as keyof typeof KIND_KEY];
                    const yours = g.kind === "custom";
                    return (
                      <button
                        key={g.id}
                        type="button"
                        aria-label={t("combined.add", { title: g.title })}
                        title={yours ? t("combined.yours", { title: g.title }) : g.title}
                        onClick={() => add(g)}
                        className="border-border/40 text-muted-foreground hover:border-border hover:text-foreground flex max-w-full items-center gap-1 rounded-full border-2 px-2.5 py-0.5 text-xs font-semibold"
                      >
                        {yours ? (
                          <UserIcon className="size-3 shrink-0" aria-hidden />
                        ) : (
                          <PlusIcon className="size-3 shrink-0" aria-hidden />
                        )}
                        <span className="truncate">
                          {!yours && kind ? t(`guides.kind.${kind}` as const) : g.title}
                        </span>
                      </button>
                    );
                  })}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="combine-picked" className="flex flex-col gap-2">
        <h3 id="combine-picked" className={heading}>
          {t("combined.picked", { n: picked.length })}
        </h3>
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

      <label className="bg-card flex items-start gap-3 rounded-lg border-2 px-3 py-2 text-sm">
        <Switch
          checked={make === "on"}
          onCheckedChange={(on) => setMake(on ? "on" : "off")}
          className="mt-0.5"
        />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="font-semibold">{t("combined.make")}</span>
          <span className="text-muted-foreground text-xs">{t("combined.makeHint")}</span>
        </span>
      </label>

      {picked.length < 2 ? (
        <p className="text-muted-foreground rounded-lg border-2 border-dashed p-4 text-sm">
          {t("combined.empty")}
        </p>
      ) : (
        <section aria-labelledby="combine-result" className="flex flex-col gap-3">
          <h3 id="combine-result" className={heading}>
            {t("combined.result")}
          </h3>
          {current > chapters[0].chapter && (
            <p className="text-muted-foreground text-sm">
              {t("combined.fromChapter", { n: current })}
            </p>
          )}
          {chapters.map((c, i) => (
            <ChapterBlock key={c.chapter} chapter={c} isLast={i === chapters.length - 1} />
          ))}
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
              <Button onClick={save}>{t(replaced ? "combined.replace" : "combined.save")}</Button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
