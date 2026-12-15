import { entryTickIds } from "../refs";
import { stepTickId, substepTickId, type Guide, type Step, type Substep } from "../types";

/** Whether a step has a tick of its own: a weapon build step, or one with nothing else to tick. */
export const hasOwnTick = (step: Step) =>
  step.ownTick ??
  (!!(step.build || step.buildUp || step.prepare) ||
    (step.entries.length === 0 && !step.substeps?.length));

/** A sub-step's ticks: its checklist's, or its own when it has none. */
export const substepTickIds = (guide: Guide, step: Step, sub: Substep): string[] =>
  sub.entries.length
    ? sub.entries.flatMap((e) => entryTickIds(guide, step.id, e))
    : [substepTickId(guide, step.id, sub.id)];

/**
 * Tick ids that make up a step's progress: every entry's ticks (text entries are per guide; item and section
 * entries use the data item's own ticks), its sub-steps' ticks, and the step's own tick (`hasOwnTick`).
 */
export function stepTickIds(guide: Guide, step: Step): string[] {
  return [
    ...step.entries.flatMap((e) => entryTickIds(guide, step.id, e)),
    ...(step.substeps ?? []).flatMap((sub) => substepTickIds(guide, step, sub)),
    ...(hasOwnTick(step) ? [stepTickId(guide, step.id)] : []),
  ];
}

export interface Progress {
  done: number;
  total: number;
}

export function stepProgress(guide: Guide, step: Step, checks: Record<string, true>): Progress {
  const ids = stepTickIds(guide, step);
  return { done: ids.filter((id) => checks[id]).length, total: ids.length };
}

export function stepsProgress(guide: Guide, steps: Step[], checks: Record<string, true>): Progress {
  let done = 0;
  let total = 0;
  for (const s of steps) {
    const p = stepProgress(guide, s, checks);
    done += p.done;
    total += p.total;
  }
  return { done, total };
}

export const guideProgress = (guide: Guide, checks: Record<string, true>) =>
  stepsProgress(guide, guide.steps, checks);

export const isStepDone = (guide: Guide, step: Step, checks: Record<string, true>) => {
  const p = stepProgress(guide, step, checks);
  return p.total > 0 && p.done === p.total;
};
