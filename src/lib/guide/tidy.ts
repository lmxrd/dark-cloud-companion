// The split of sphere items a person would make, on the finished guide: in every step, the copies
// of one side weapon share their items again (one material as far as a copy takes it, the leftovers
// in one copy; see fills.ts), however they came to be in that step: one batch of the
// planner's, two of its stages on one weapon, or a sphere moved in from a later step.
import { ACROSS_ORDERS, packAcross, packFills, type AcrossOrder, type FillItem } from "./fills";
import { simulateRecipe } from "@/lib/planner/simulate";
import { getWeapon, synthSourceByName } from "@/lib/planner/sources";
import type { Recipe, SynthUse } from "@/lib/planner/types";
import { STAT_KEYS } from "@/lib/stat-keys";
import type { Stats } from "@/lib/schemas";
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

/**
 * A side weapon without the items of its last stage, as simulated: its stages so, the SP it has
 * left then and its room under each stat cap.
 */
function emptied(recipe: Recipe, spBonus: number) {
  const last = recipe.stages[recipe.stages.length - 1];
  const stages = [
    ...recipe.stages.slice(0, -1),
    { ...last, synths: last.synths.filter((x) => x.kind !== "item") },
  ];
  const sim = simulateRecipe({ acquire: recipe.acquire, stages }, { spBonus });
  const max = getWeapon(sim.state.weaponId).maxStats;
  const room = Object.fromEntries(
    STAT_KEYS.map((k) => [k, Math.max(0, max[k] - sim.state.stats[k])]),
  ) as Stats;
  return { stages, sp: sim.state.sp, room };
}

/** Item counts as items to share out, with what each gives; undefined if one is unknown. */
function fillItems(counts: Map<string, number>): FillItem[] | undefined {
  const items: FillItem[] = [];
  for (const [name, count] of counts) {
    const source = synthSourceByName.get(name);
    if (!source) return undefined;
    items.push({ name, count, gains: source.gains });
  }
  return items;
}

function copiesIn(synths: SynthUse[], spBonus: number): Copies[] {
  const groups = new Map<string, Copies>();
  synths.forEach((s, i) => {
    // (A side weapon bought and levelled in an earlier step keeps its items: that step has it.)
    if (s.kind !== "sphere" || s.itemsHere) return;
    const last = s.recipe.stages[s.recipe.stages.length - 1];
    // A sphere inside the side weapon's last stage makes it a different weapon: left alone.
    const stages = [
      ...s.recipe.stages.slice(0, -1),
      { ...last, synths: last.synths.filter((x) => x.kind !== "item") },
    ];
    const key = JSON.stringify([stages, !!s.prepared, s.recipe.acquire.kind]);
    let g = groups.get(key);
    if (!g) {
      const { sp, room } = emptied(s.recipe, spBonus);
      g = { stages, acquires: [], prepared: !!s.prepared, at: [], items: new Map(), sp, room };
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
  const items = fillItems(g.items);
  if (!items) return undefined;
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
export function asStrong(now: DerivedBuild, before: DerivedBuild): boolean {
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

/** A side weapon in a step that carries items: where it is, what it takes and what it holds. */
interface Filled {
  at: number;
  sphere: Sphere;
  sp: number;
  room: Stats;
  items: Map<string, number>;
}

/** The step's side weapons with items in their last stage (not ones made ahead in another step). */
function filledIn(synths: SynthUse[], spBonus: number): Filled[] {
  const out: Filled[] = [];
  synths.forEach((s, at) => {
    if (s.kind !== "sphere" || s.prepared) return;
    const last = s.recipe.stages[s.recipe.stages.length - 1];
    const items = new Map<string, number>();
    for (const x of last.synths)
      if (x.kind === "item") items.set(x.name, (items.get(x.name) ?? 0) + x.count);
    if (!items.size) return;
    const { sp, room } = emptied(s.recipe, spBonus);
    out.push({ at, sphere: s, sp, room, items });
  });
  return out;
}

const kinds = (ms: Map<string, number>[]) => ms.reduce((n, m) => n + m.size, 0);

/**
 * The step's synths with the items of all its filled side weapons pooled and shared out so that
 * each holds as few materials as it can (`packAcross`, in the given order), and how many
 * materials the side weapons then hold in all; undefined when that is no fewer than now.
 */
function unmix(
  synths: SynthUse[],
  filled: Filled[],
  order: AcrossOrder,
): { synths: SynthUse[]; kinds: number } | undefined {
  if (filled.length < 2) return undefined;
  const pool = new Map<string, number>();
  for (const f of filled)
    for (const [name, n] of f.items) pool.set(name, (pool.get(name) ?? 0) + n);
  const items = fillItems(pool);
  if (!items) return undefined;
  const fills = packAcross(filled, items, order);
  if (!fills || kinds(fills) >= kinds(filled.map((f) => f.items))) return undefined;
  const out = [...synths];
  filled.forEach((f, n) => {
    const stages = structuredClone(f.sphere.recipe.stages);
    const last = stages[stages.length - 1];
    last.synths = last.synths.filter((x) => x.kind !== "item");
    for (const [name, count] of [...fills[n]].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    ))
      last.synths.push({ kind: "item", name, count });
    out[f.at] = { ...f.sphere, recipe: { ...f.sphere.recipe, stages } };
  });
  return { synths: out, kinds: kinds(fills) };
}

/**
 * Shares the items of every step's copies of one side weapon out again, the tidy way. Pooling
 * copies that were not one batch can lose a stat point to rounding (each batch's 60% is rounded on
 * its own), so a step's group is only re-split when the simulator then shows the build at least as
 * strong at every step; otherwise it stays as it was. After that the items of a step's different
 * side weapons are pooled and shared out so that each holds as few materials as it can, under the
 * same check. Costs nothing: the same items, the same side weapons.
 */
export function tidySpheres(guide: Guide): Guide {
  // Until nothing changes: sharing out across side weapons can make copies alike that weren't.
  let now = guide;
  for (let pass = 0; pass < 4; pass++) {
    const next = tidyOnce(now);
    if (next === now) break;
    now = next;
  }
  return now;
}

function tidyOnce(guide: Guide): Guide {
  if (!guide.build) return guide;
  const spBonus = guide.build.spBonus;
  const before = deriveBuild(guide);
  let best = guide;
  guide.steps.forEach((step, si) => {
    if (!step.build) return;
    for (const group of copiesIn(step.build.synths as SynthUse[], spBonus)) {
      const synths = resplit(best.steps[si].build!.synths as SynthUse[], group);
      if (!synths || JSON.stringify(synths) === JSON.stringify(best.steps[si].build!.synths))
        continue;
      const steps = [...best.steps];
      steps[si] = { ...steps[si], build: { ...steps[si].build!, synths } };
      const next = { ...best, steps };
      if (asStrong(deriveBuild(next), before)) best = next;
    }
  });
  // Then across a step's different side weapons: each holding a few materials, not a little of
  // every one. The same items; of the ways of sharing them out, the one with the fewest materials
  // per side weapon that leaves the build as strong at every step.
  best.steps.forEach((step, si) => {
    if (!step.build) return;
    const here = best.steps[si].build!.synths as SynthUse[];
    const filled = filledIn(here, spBonus);
    const ways = ACROSS_ORDERS.flatMap((order) => unmix(here, filled, order) ?? []).sort(
      (a, b) => a.kinds - b.kinds,
    );
    for (const way of ways) {
      const steps = [...best.steps];
      steps[si] = { ...steps[si], build: { ...steps[si].build!, synths: way.synths } };
      const next = { ...best, steps };
      if (asStrong(deriveBuild(next), before)) {
        best = next;
        break;
      }
    }
  });
  return best;
}
