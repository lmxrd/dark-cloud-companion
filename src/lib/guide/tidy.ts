// The split of sphere items a person would make, on the finished guide: in every step, the copies
// of one side weapon share their items again (one material as far as a copy takes it, the leftovers
// in one copy; see planner/fills.ts), however they came to be in that step: one batch of the
// solver's, two of its stages on one weapon, or a sphere moved in from a later step.
import { packFills, type FillItem } from "@/lib/planner/fills";
import { simulateRecipe } from "@/lib/planner/simulate";
import { getWeapon, synthSourceByName } from "@/lib/planner/sources";
import type { Recipe, SynthUse } from "@/lib/planner/types";
import { STAT_KEYS, type Stats } from "@/lib/schemas";
import { deriveBuild, type DerivedBuild } from "./derive";
import type { Guide } from "./types";

type Sphere = Extract<SynthUse, { kind: "sphere" }>;

/** The copies of one side weapon in a step: the weapon without what went in last, and that. */
interface Copies {
  /** The recipe's stages with the last stage's items taken out. */
  stages: Recipe["stages"];
  /** Each copy's own acquire (the same weapon bought in different chapters is still a copy). */
  acquires: Recipe["acquire"][];
  prepared: boolean;
  /** Positions of the copies in the step's synths. */
  at: number[];
  items: Map<string, number>;
  /** What one copy still takes: its SP, and its room under each stat cap. */
  sp: number;
  room: Stats;
}

function copiesIn(synths: SynthUse[], spBonus: number): Copies[] {
  const groups = new Map<string, Copies>();
  synths.forEach((s, i) => {
    if (s.kind !== "sphere") return;
    const last = s.recipe.stages[s.recipe.stages.length - 1];
    // A sphere inside the side weapon's last stage makes it a different weapon: left alone.
    const stages = [
      ...s.recipe.stages.slice(0, -1),
      { ...last, synths: last.synths.filter((x) => x.kind !== "item") },
    ];
    const key = JSON.stringify([stages, !!s.prepared, s.recipe.acquire.kind]);
    let g = groups.get(key);
    if (!g) {
      const sim = simulateRecipe({ acquire: s.recipe.acquire, stages }, { spBonus });
      const max = getWeapon(sim.state.weaponId).maxStats;
      g = {
        stages,
        acquires: [],
        prepared: !!s.prepared,
        at: [],
        items: new Map(),
        sp: sim.state.sp,
        room: Object.fromEntries(
          STAT_KEYS.map((k) => [k, Math.max(0, max[k] - sim.state.stats[k])]),
        ) as Stats,
      };
      groups.set(key, g);
    }
    g.at.push(i);
    g.acquires.push(s.recipe.acquire);
    for (const x of last.synths)
      if (x.kind === "item") g.items.set(x.name, (g.items.get(x.name) ?? 0) + x.count);
  });
  return [...groups.values()].filter((g) => g.at.length > 1);
}

/** The step's synths with one group's items shared out again; undefined if an item is unknown. */
function resplit(synths: SynthUse[], g: Copies): SynthUse[] | undefined {
  const items: FillItem[] = [];
  for (const [name, count] of g.items) {
    const source = synthSourceByName.get(name);
    if (!source) return undefined;
    items.push({ name, count, gains: source.gains });
  }
  const fills = packFills(g.at.length, g.sp, g.room, items);
  const out = [...synths];
  g.at.forEach((pos, n) => {
    const stages = structuredClone(g.stages);
    const last = stages[stages.length - 1];
    for (const [name, count] of fills[n]) last.synths.push({ kind: "item", name, count });
    const sphere: Sphere = {
      kind: "sphere",
      recipe: { acquire: g.acquires[n], stages },
      ...(g.prepared ? { prepared: true } : {}),
    };
    out[pos] = sphere;
  });
  return out;
}

/** No errors, and at every step the weapon is at least what it was: stats, durability, abilities. */
function asStrong(now: DerivedBuild, before: DerivedBuild): boolean {
  if (now.errors.length) return false;
  for (const [id, st] of now.steps) {
    if (st.errors.length) return false;
    const was = before.steps.get(id);
    if (!was) continue;
    if (STAT_KEYS.some((k) => st.stats[k] < was.stats[k])) return false;
    if ((st.du ?? 0) < (was.du ?? 0)) return false;
    if (was.abilities.some((a) => !st.abilities.includes(a))) return false;
  }
  return true;
}

/**
 * Shares the items of every step's copies of one side weapon out again, the tidy way. Pooling
 * copies that were not one batch can lose a stat point to rounding (each batch's 60% is rounded on
 * its own), so a step's group is only re-split when the simulator then shows the build at least as
 * strong at every step; otherwise it stays as it was. Costs nothing: the same items, the same side
 * weapons.
 */
export function tidySpheres(guide: Guide): Guide {
  if (!guide.build) return guide;
  const spBonus = guide.build.spBonus;
  const before = deriveBuild(guide);
  let best = guide;
  guide.steps.forEach((step, si) => {
    if (!step.build) return;
    for (const group of copiesIn(step.build.synths as SynthUse[], spBonus)) {
      const synths = resplit(best.steps[si].build!.synths as SynthUse[], group);
      if (!synths) continue;
      const steps = [...best.steps];
      steps[si] = { ...steps[si], build: { ...steps[si].build!, synths } };
      const next = { ...best, steps };
      if (asStrong(deriveBuild(next), before)) best = next;
    }
  });
  return best;
}
