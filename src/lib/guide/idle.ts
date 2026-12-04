// Work steps without work: a weapon that is built up and built up again at once, or that waits at
// the level it has for a build-up that unlocks later. A plan's stages include them; a guide needs
// no step for them, the build-up steps on either side say what happens.
import { deriveBuild } from "./derive";
import type { Guide } from "./types";

/** The guide without its work steps that do nothing: no levels, no items, no side weapons. */
export function dropIdleSteps(guide: Guide): Guide {
  if (!guide.build) return guide;
  const derived = deriveBuild(guide);
  const idle = (i: number) => {
    const s = guide.steps[i];
    if (!s.build || s.build.synths.length) return false;
    // The first step stays: it is where the weapon is obtained.
    if (!guide.steps.slice(0, i).some((x) => x.build || x.buildUp)) return false;
    const start = derived.steps.get(s.id)?.start?.level;
    return start !== undefined && s.build.levelTo <= start;
  };
  const steps = guide.steps.filter((_, i) => !idle(i));
  if (steps.length === guide.steps.length) return guide;
  const next: Guide = { ...guide, steps };
  // Only when nothing about the build changes by it.
  const after = deriveBuild(next);
  const problems = (d: typeof after) =>
    d.errors.length + [...d.steps.values()].reduce((n, s) => n + s.errors.length, 0);
  const same =
    JSON.stringify(after.final) === JSON.stringify(derived.final) &&
    after.total.abs === derived.total.abs &&
    after.total.gilda === derived.total.gilda;
  return problems(after) <= problems(derived) && same ? next : guide;
}
