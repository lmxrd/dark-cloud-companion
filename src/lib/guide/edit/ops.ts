import { newId, titleWith } from "../ids";
import type { Guide, Step } from "../types";

export const newGuideId = () => `g-${Date.now().toString(36)}-${newId()}`;

/** A custom copy of any guide (built-in guides are read-only; copying is how you edit them). */
export function duplicateGuide(g: Guide, title = titleWith(g.title, " (copy)")): Guide {
  const now = Date.now();
  return {
    ...structuredClone(g),
    id: newGuideId(),
    title,
    kind: "custom",
    createdAt: now,
    updatedAt: now,
  };
}

/** `title`, or with the first free number ("Title (2)") when one of `taken` already has it. */
export function freeTitle(title: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(title)) return title;
  for (let n = 2; ; n++) {
    const next = titleWith(title, ` (${n})`);
    if (!used.has(next)) return next;
  }
}

/**
 * The user's own copy of a built-in plan, made when they start it: a guide of theirs under a new
 * id that remembers the plan and version it came from (`from`) and never changes with the app.
 */
export function startedCopy(plan: Guide, version: string, own: Guide[], id = newGuideId()): Guide {
  const now = Date.now();
  return {
    ...structuredClone(plan),
    id,
    title: freeTitle(
      plan.title,
      own.map((g) => g.title),
    ),
    kind: "custom",
    from: { id: plan.id, version },
    createdAt: now,
    updatedAt: now,
  };
}

export function emptyStep(chapterId?: string): Step {
  return { id: newId(), title: "", notes: "", ...(chapterId ? { chapterId } : {}), entries: [] };
}

export function emptyGuide(title: string): Guide {
  const now = Date.now();
  return {
    id: newGuideId(),
    title,
    kind: "custom",
    steps: [emptyStep()],
    createdAt: now,
    updatedAt: now,
  };
}

/** Groups step positions by chapter id (undefined = anytime), keeping each group in guide order. */
export function groupByChapter(
  steps: Step[],
): Map<string | undefined, { step: Step; index: number }[]> {
  const groups = new Map<string | undefined, { step: Step; index: number }[]>();
  steps.forEach((step, index) => {
    const list = groups.get(step.chapterId) ?? [];
    list.push({ step, index });
    groups.set(step.chapterId, list);
  });
  return groups;
}
