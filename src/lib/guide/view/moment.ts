// When a plan's step is done, as every view words it: after the beginning of its chapter, after a
// floor, a boss fight or a story beat, or before the end of its chapter.
import {
  chapterById,
  chapters,
  sectionById,
  sectionsOf,
  type Section,
} from "@/lib/gamedata/checklist/data";
import type { Step } from "../types";

export type Moment =
  | { kind: "begin" }
  | { kind: "end" }
  | { kind: "floor" | "boss" | "story"; section: Section };

/**
 * A chapter's closing story beat ("End of chapter 2"): nothing comes between it and the next
 * chapter's start, so a step placed after it is done before that chapter ends.
 */
function closesChapter(section: Section): boolean {
  if (section.kind !== "story") return false;
  const own = sectionsOf(section.chapterId);
  return own.length > 1 && own[own.length - 1].id === section.id;
}

/** A story beat before a chapter's first floor or fight: a step after it is done as the chapter begins. */
function opensChapter(section: Section): boolean {
  if (section.kind !== "story") return false;
  const own = sectionsOf(section.chapterId);
  const firstFight = own.findIndex((s) => s.kind !== "story");
  const at = own.findIndex((s) => s.id === section.id);
  return firstFight < 0 || at < firstFight;
}

/** When a step is done within its chapter. */
export function stepMoment(step: Pick<Step, "sectionId">): Moment {
  const section = step.sectionId ? sectionById.get(step.sectionId) : undefined;
  if (!section || opensChapter(section)) return { kind: "begin" };
  if (closesChapter(section)) return { kind: "end" };
  return { kind: section.kind === "dungeon" ? "floor" : section.kind, section };
}

/**
 * The furthest dungeon floor played by the time a step is done: its own section if that is a floor,
 * else the last floor before it in its chapter, else the last floor of an earlier chapter (a step
 * at a chapter's beginning). None before the first floor.
 */
export function floorReached(step: Pick<Step, "chapterId" | "sectionId">): string | undefined {
  const chapter = step.chapterId ? chapterById.get(step.chapterId) : undefined;
  if (!chapter) return undefined;
  const own = sectionsOf(chapter.id);
  const at = step.sectionId ? own.findIndex((s) => s.id === step.sectionId) : -1;
  const before = own.slice(0, at + 1).findLast((s) => s.kind === "dungeon");
  if (before) return before.id;
  return chapters
    .filter((c) => c.number < chapter.number)
    .flatMap((c) => sectionsOf(c.id))
    .findLast((s) => s.kind === "dungeon")?.id;
}
