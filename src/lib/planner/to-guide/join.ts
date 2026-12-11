// Two work steps on one weapon at the same point of the story are one step, where the build comes
// out as good: the rule Combine plans joins them by (`tidy` in `combined.ts`), so that a plan
// fitted on its own is the plan as made. The planner joins a weapon's stages in a chapter only when
// the weapon comes out of the joined step as strong (`asStrong` in `from-stages.ts`); this pass
// asks only that the whole plan does, as Combine plans does.
import { deriveBuild, problems } from "../../guide/derive";
import { endsAsStrong } from "./split";
import type { Guide, Step } from "../../guide/types";

/** The guide with its neighbouring work steps on one weapon at one section joined where as good. */
export function joinSameSection(guide: Guide): Guide {
  if (!guide.build) return guide;
  const base = deriveBuild(guide);
  let current = guide;
  for (let i = 0; i + 1 < current.steps.length; i++) {
    const [a, b] = [current.steps[i], current.steps[i + 1]];
    if (!a.build || !b.build || a.build.weaponId !== b.build.weaponId) continue;
    if (a.chapterId !== b.chapterId || a.sectionId !== b.sectionId) continue;
    // The later step keeps its id and place, as in Combine plans.
    const step: Step = {
      ...b,
      build: {
        ...b.build,
        levelTo: Math.max(a.build.levelTo, b.build.levelTo),
        synths: [...a.build.synths, ...b.build.synths],
      },
    };
    const next: Guide = {
      ...current,
      steps: [...current.steps.slice(0, i), step, ...current.steps.slice(i + 2)],
    };
    const after = deriveBuild(next);
    if (
      problems(after) <= problems(base) &&
      endsAsStrong(base, after) &&
      after.total.abs <= base.total.abs + 0.5
    ) {
      current = next;
      i--;
    }
  }
  return current;
}
