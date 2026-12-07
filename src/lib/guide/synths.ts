import type { Recipe, Stage } from "@/lib/planner/types";
import { stepTickId } from "./types";

/**
 * One line of what a work step synths onto its weapon (`start` and `last`: its first and last
 * synth's position in the stage's `synths`).
 */
export type SynthGroup =
  | { kind: "item"; name: string; count: number; start: number; last: number }
  /** `first`: the position of its first sphere among the stage's spheres. */
  | {
      kind: "sphere";
      recipe: Recipe;
      count: number;
      first: number;
      start: number;
      last: number;
      prepared: boolean;
      /** Bought and levelled earlier: what goes into it last is added now. */
      itemsHere: boolean;
    };

/** Merges identical sphere recipes so "3 × Heavy Hammer +5" reads as one line. */
export function groupSynths(stage: Stage): SynthGroup[] {
  const groups: SynthGroup[] = [];
  let sphere = 0;
  for (const [at, s] of stage.synths.entries()) {
    if (s.kind === "item") {
      groups.push({ kind: "item", name: s.name, count: s.count, start: at, last: at });
      continue;
    }
    const key = JSON.stringify(s.recipe);
    const prepared = !!s.prepared;
    const itemsHere = prepared && !!s.itemsHere;
    const same = groups.find(
      (g) =>
        g.kind === "sphere" &&
        g.prepared === prepared &&
        g.itemsHere === itemsHere &&
        JSON.stringify(g.recipe) === key,
    );
    if (same) {
      same.count++;
      same.last = at;
    } else
      groups.push({
        kind: "sphere",
        recipe: s.recipe,
        count: 1,
        first: sphere,
        start: at,
        last: at,
        prepared,
        itemsHere,
      });
    sphere++;
  }
  return groups;
}

/**
 * The synths of a work step that can be ticked one by one: the items synthed straight onto the
 * weapon (one tick for them all) and each line of spheres, in the order the step shows them. Each
 * is keyed by what it is, not where it is, so a tick stays with its synth when a step is edited:
 * `items`, or the sphere's side weapon (`-2`, `-3`, … when the step has several lines of it). A step
 * with fewer than two has none: its own tick says it all.
 */
export function synthTicks(
  guideId: string,
  stepId: string,
  stage: Stage,
): { items?: string; spheres: string[] } {
  const groups = groupSynths(stage);
  const seen = new Map<string, number>();
  const id = (key: string) => `${stepTickId(guideId, stepId)}:synth-${key}`;
  const spheres = groups.flatMap((g) => {
    if (g.kind !== "sphere") return [];
    const weapon = g.recipe.stages[g.recipe.stages.length - 1].weaponId;
    const n = (seen.get(weapon) ?? 0) + 1;
    seen.set(weapon, n);
    return [id(n > 1 ? `${weapon}-${n}` : weapon)];
  });
  const items = groups.some((g) => g.kind === "item") ? id("items") : undefined;
  if (spheres.length + (items ? 1 : 0) < 2) return { spheres: [] };
  return { items, spheres };
}

/** Every synth tick of a work step (see `synthTicks`). */
export function synthTickIds(guideId: string, stepId: string, stage: Stage): string[] {
  const t = synthTicks(guideId, stepId, stage);
  return [...(t.items ? [t.items] : []), ...t.spheres];
}
