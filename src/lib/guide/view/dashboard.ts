// Which chapter the dashboard follows, and which steps of a guide belong to a chapter.
import { allMedals, chapters, checklist } from "@/lib/gamedata/checklist/data";
import { CHECKLIST_CATEGORIES, type ChecklistItem } from "@/lib/gamedata/checklist/data";
import { stepTickIds } from "./progress";
import type { Guide, Step } from "../types";

const checklistById = new Map(checklist.map((i) => [i.id, i]));
const medalIds = new Set(allMedals.map((m) => m.id));

const MAIN_CHAPTERS = chapters.filter((c) => c.phase === "main");

export interface PlacedStep {
  step: Step;
  index: number;
}

export const stepsInChapter = (guide: Guide, chapterId: string): PlacedStep[] =>
  guide.steps.map((step, index) => ({ step, index })).filter((p) => p.step.chapterId === chapterId);

export const anytimeSteps = (guide: Guide): PlacedStep[] =>
  guide.steps.map((step, index) => ({ step, index })).filter((p) => !p.step.chapterId);

const chapterNumber = (id: string | undefined) => chapters.find((c) => c.id === id)?.number;

/** Unfinished steps of earlier chapters, for guides where that matters (weapon builds, own guides). */
export function carriedSteps(
  guide: Guide,
  chapterId: string,
  isDone: (s: Step) => boolean,
): (PlacedStep & { from: number })[] {
  const current = chapterNumber(chapterId);
  if (current === undefined) return [];
  return guide.steps
    .map((step, index) => ({ step, index, from: chapterNumber(step.chapterId) }))
    .filter(
      (p): p is PlacedStep & { from: number } =>
        p.from !== undefined && p.from < current && !isDone(p.step),
    );
}

/** Progress over the given steps of several guides; ticks shared between guides (data items) count once. */
export function unionProgress(
  guides: Guide[],
  pick: (guide: Guide) => Step[],
  checks: Record<string, true>,
): { done: number; total: number } {
  const ids = new Set<string>();
  for (const g of guides) for (const s of pick(g)) for (const id of stepTickIds(g, s)) ids.add(id);
  let done = 0;
  for (const id of ids) if (checks[id]) done++;
  return { done, total: ids.size };
}

/** Progress of a chapter across the switched-on guides. */
export const chapterProgressOfGuides = (
  guides: Guide[],
  chapterId: string,
  checks: Record<string, true>,
) => unionProgress(guides, (g) => stepsInChapter(g, chapterId).map((x) => x.step), checks);

/** A step of a weapon build: its chapter says from when it can be done, not when it must be. */
const isBuildStep = (s: Step): boolean => !!(s.build || s.buildUp || s.prepare);

/**
 * First main chapter that isn't finished in the switched-on guides (the first chapter when no guide
 * is on). A weapon build's steps don't hold a chapter open: their chapter is a recommendation, and
 * a plan started late shows its earlier steps in the chapter the player is in. Only when the
 * guides have nothing but build steps do those decide.
 */
export function firstIncompleteChapter(guides: Guide[], checks: Record<string, true>): string {
  const others = guides.some((g) => g.steps.some((s) => s.chapterId && !isBuildStep(s)));
  const pick = (chapterId: string) => (g: Guide) =>
    stepsInChapter(g, chapterId)
      .map((x) => x.step)
      .filter((s) => !others || !isBuildStep(s));
  for (const c of MAIN_CHAPTERS) {
    const p = unionProgress(guides, pick(c.id), checks);
    if (p.total > 0 && p.done < p.total) return c.id;
  }
  return guides.length ? MAIN_CHAPTERS[MAIN_CHAPTERS.length - 1].id : MAIN_CHAPTERS[0].id;
}

/**
 * Missable collectables referenced by the switched-on guides that are still open, up to a chapter
 * number. Only those that can still be had in that chapter (their own, or one up to their
 * `untilChapter`), unless `lost` asks for those already lost too; with `hideLate`, not those lost
 * only by finishing the story (`lostAtEnd`), before the story's last chapter, where they are due.
 */
export function openMissable(
  guides: Guide[],
  checks: Record<string, true>,
  upToChapterNumber: number,
  { hideLate = false, lost = false }: { hideLate?: boolean; lost?: boolean } = {},
) {
  const seen = new Set<string>();
  const out: typeof checklist = [];
  for (const g of guides)
    for (const s of g.steps)
      for (const e of [...s.entries, ...(s.substeps ?? []).flatMap((x) => x.entries)]) {
        if (e.kind !== "item" || seen.has(e.ref)) continue;
        seen.add(e.ref);
        const item = checklist.find((i) => i.id === e.ref);
        if (!item?.missable || checks[item.id]) continue;
        if (hideLate && item.lostAtEnd && upToChapterNumber < item.untilChapter!) continue;
        const from = chapterNumber(item.chapterId) ?? 99;
        if (from > upToChapterNumber) continue;
        if (!lost && (item.untilChapter ?? from) < upToChapterNumber) continue;
        out.push(item);
      }
  return out;
}

/**
 * Missables of the switched-on guides already lost by the chapter the player is in: not ticked, and
 * their last chapter (their own, or their `untilChapter`) behind it.
 */
export function lostMissables(
  guides: Guide[],
  checks: Record<string, true>,
  currentChapterNumber: number,
) {
  return openMissable(guides, checks, currentChapterNumber, { lost: true }).filter(
    (i) => (i.untilChapter ?? chapterNumber(i.chapterId) ?? 99) < currentChapterNumber,
  );
}

/** How many missables are lost (`lostMissables`) in each chapter, by chapter id, all or of one category. */
export function lostByChapter(lost: ChecklistItem[], category?: ChapterCategory | null) {
  const out = new Map<string, number>();
  for (const i of lost)
    if (!category || i.category === category) out.set(i.chapterId, (out.get(i.chapterId) ?? 0) + 1);
  return out;
}

/** A chapter filter chip: a collectable category, or the section medals and prizes. */
export type ChapterCategory = ChecklistItem["category"] | "medal";

/** Display order of the chapter categories: collectables in data order, then medals. */
export const CATEGORY_ORDER: ChapterCategory[] = [...CHECKLIST_CATEGORIES, "medal"];

/**
 * Per-category progress of a chapter across the switched-on guides, in data order. Only collectables
 * and medals count; text and step ticks belong to no category.
 */
export function chapterCategoryProgress(
  guides: Guide[],
  chapterId: string,
  checks: Record<string, true>,
): { category: ChapterCategory; done: number; total: number }[] {
  const ids = new Set<string>();
  for (const g of guides)
    for (const { step } of stepsInChapter(g, chapterId))
      for (const id of stepTickIds(g, step)) ids.add(id);
  const counts = new Map<ChapterCategory, { done: number; total: number }>();
  for (const id of ids) {
    const category: ChapterCategory | undefined =
      checklistById.get(id)?.category ?? (medalIds.has(id) ? "medal" : undefined);
    if (!category) continue;
    const c = counts.get(category) ?? { done: 0, total: 0 };
    c.total++;
    if (checks[id]) c.done++;
    counts.set(category, c);
  }
  return CATEGORY_ORDER.filter((category) => counts.has(category)).map((category) => ({
    category,
    ...counts.get(category)!,
  }));
}
