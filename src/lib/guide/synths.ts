import type { Recipe, Stage } from "@/lib/planner/types";
import { stepTickId, type TickOwner } from "./types";

/** One line of what a work step synths onto its weapon (`at`: its synths' positions in the stage's `synths`). */
type SynthGroup =
  | { kind: "item"; name: string; count: number; at: number[] }
  /** `first`: the position of its first sphere among the stage's spheres. */
  | {
      kind: "sphere";
      recipe: Recipe;
      count: number;
      first: number;
      at: number[];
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
      groups.push({ kind: "item", name: s.name, count: s.count, at: [at] });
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
      same.at.push(at);
    } else
      groups.push({
        kind: "sphere",
        recipe: s.recipe,
        count: 1,
        first: sphere,
        at: [at],
        prepared,
        itemsHere,
      });
    sphere++;
  }
  return groups;
}

type ItemGroup = Extract<SynthGroup, { kind: "item" }>;
type SphereGroup = Extract<SynthGroup, { kind: "sphere" }>;

/**
 * What a work step shows, line by line, in the order the synths are made: each run of items synthed
 * straight onto the weapon one line (`at`: its synths' positions), each line of spheres one, placed
 * at its first sphere.
 */
export type SynthLine = { kind: "items"; items: ItemGroup[]; at: number[] } | SphereGroup;

export function synthLines(stage: Stage): SynthLine[] {
  const lines: SynthLine[] = [];
  for (const g of groupSynths(stage)) {
    const prev = lines.at(-1);
    if (g.kind === "sphere") lines.push(g);
    else if (prev?.kind === "items" && prev.at.at(-1) === g.at[0] - 1) {
      prev.items.push(g);
      prev.at.push(...g.at);
    } else lines.push({ kind: "items", items: [g], at: [...g.at] });
  }
  return lines.sort((a, b) => a.at[0] - b.at[0]);
}

/**
 * The synths of a work step that can be ticked one by one: its lines (`synthLines`), in the order
 * the step shows them. Each is keyed by what it is, not where it is, so a tick stays with its synth
 * when a step is edited: `items` for the items synthed straight onto the weapon, or the sphere's
 * side weapon (`-2`, `-3`, … when the step has several lines of it). The step's levelling is a part
 * too (`levelTick`). A step of fewer than two parts has none: its own tick says it all.
 */
export function synthTicks(guide: TickOwner, stepId: string, stage: Stage): string[] {
  const seen = new Map<string, number>();
  const id = (key: string) => `${stepTickId(guide, stepId)}:synth-${key}`;
  const ticks = synthLines(stage).map((l) => {
    const key = l.kind === "items" ? "items" : l.recipe.stages[l.recipe.stages.length - 1].weaponId;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return id(n > 1 ? `${key}-${n}` : key);
  });
  return ticks.length + (stage.levelTo > 0 ? 1 : 0) < 2 ? [] : ticks;
}

/**
 * The tick of a work step's levelling, done before its synths, when the step is ticked in parts:
 * when it levels its weapon and synths something too (`synthTicks`).
 */
export function levelTick(guide: TickOwner, stepId: string, stage: Stage): string | undefined {
  return stage.levelTo > 0 && synthLines(stage).length > 0
    ? `${stepTickId(guide, stepId)}:synth-level`
    : undefined;
}

/** Every part of a work step that is ticked on its own: its levelling, then its synths. */
export function partTicks(guide: TickOwner, stepId: string, stage: Stage): string[] {
  const level = levelTick(guide, stepId, stage);
  return [...(level ? [level] : []), ...synthTicks(guide, stepId, stage)];
}
