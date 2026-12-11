// Sphere templates: weapons prepared on the side (acquired, levelled, filled with items) purely to be
// spectrumized onto the main weapon. Generated per option set (chapter limit, SP bonus) and cached.
import { DAMAGE_STAT_KEYS } from "@/lib/game/weapons/stat-keys";
import type { AbilityId, Stats } from "@/lib/game/weapons/schemas";
import { MIN_SPHERE_LEVEL, sphereFromWeapon, type WeaponState } from "@/lib/game/weapons/mechanics";
import { itemCandidates, type ItemFilter } from "./candidates";
import { simulateRecipe, type SimOptions } from "./simulate";
import { acquisitionOptions, getWeapon, weaponData, type SynthSource } from "./sources";
import { solveChain } from "./solve";
import { acquireChapter, acquireGilda, type Acquire, type Recipe, type Stage } from "./types";

const SPHERE_LEVELS = [5, 7, 10, 14];

/** A side weapon made to be spectrumized onto the weapon a plan builds: its recipe and what it gives. */
export interface Template {
  id: string;
  recipe: Recipe;
  /** Final weapon of the recipe and the level it is spectrumized at (= SP cost on the receiving weapon). */
  weaponId: string;
  level: number;
  /** Stat gains for the receiving weapon (At assumes the receiver's At is not lower: a safe lower bound). */
  gains: Partial<Stats>;
  abs: number;
  gilda: number;
  chapter: number;
  /** Abilities the sphere passes on (spheres from +5 carry the weapon's abilities). */
  abilities?: AbilityId[];
  /**
   * A shell: the side weapon levelled but not filled; the model chooses the items it carries (`gains`
   * are those of the empty sphere). `stats` are the side weapon's own, `sp` its SP to fill.
   */
  shell?: { sp: number; stats: Stats; maxStats: Stats };
}

export interface TemplateOptions extends ItemFilter, SimOptions {
  /** Longest chain (in build-ups) used when a sphere weapon is itself built up from a cheaper one. */
  maxAuxBuildUps?: number;
  /** Shells (levelled to +5, left empty) for the model to fill, instead of filled spheres. */
  shells?: boolean;
}

/** Shells only need the cheapest sphere level: more levels cost the main weapon more SP. */
const SHELL_LEVELS = [MIN_SPHERE_LEVEL];

/** Cheapest acquisition available by `maxChapter`. */
function cheapestAcquire(weaponId: string, maxChapter: number): Acquire | undefined {
  return acquisitionOptions(weaponId)
    .filter((a) => acquireChapter(a) <= maxChapter)
    .sort((a, b) => acquireGilda(a) - acquireGilda(b) || acquireChapter(a) - acquireChapter(b))[0];
}

/**
 * How a side weapon's SP is filled before it is spectrumized: with the items that add the most stats,
 * or only cheap ones. Its SP is always used; an empty side weapon would waste what it was levelled for.
 */
type FillMode = "best" | "cheap";
const FILL_MODES: FillMode[] = ["best", "cheap"];

/** Greedy fill of leftover SP with the items that add the most stat points (respecting weapon caps). */
function fillItems(state: WeaponState, weaponId: string, items: SynthSource[], mode: FillMode) {
  const w = getWeapon(weaponId);
  const cur: Stats = { ...state.stats };
  const pool = mode === "cheap" ? items.filter((i) => (i.price ?? 0) <= 60) : items;
  const counts = new Map<string, number>();
  for (let sp = state.sp; sp > 0; sp--) {
    let best: SynthSource | undefined;
    let bestGain = 0;
    for (const it of pool) {
      let gain = 0;
      for (const k of DAMAGE_STAT_KEYS)
        gain += Math.max(0, Math.min(it.gains[k] ?? 0, w.maxStats[k] - cur[k]));
      if (gain > bestGain || (gain === bestGain && best && (it.price ?? 0) < (best.price ?? 0))) {
        best = it;
        bestGain = gain;
      }
    }
    if (!best || bestGain === 0) break;
    for (const k of DAMAGE_STAT_KEYS)
      cur[k] = Math.min(cur[k] + (best.gains[k] ?? 0), w.maxStats[k]);
    counts.set(best.name, (counts.get(best.name) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ kind: "item" as const, name, count }));
}

function makeTemplate(
  id: string,
  recipe: Recipe,
  chapter: number,
  opts: SimOptions,
  shell = false,
): Template | undefined {
  const sim = simulateRecipe(recipe, opts);
  if (sim.errors.length) return undefined;
  const sphere = sphereFromWeapon(sim.state, Number.MAX_SAFE_INTEGER);
  const w = getWeapon(sim.state.weaponId);
  return {
    ...(shell
      ? { shell: { sp: sim.state.sp, stats: { ...sim.state.stats }, maxStats: { ...w.maxStats } } }
      : {}),
    id,
    recipe,
    weaponId: sim.state.weaponId,
    level: sim.state.level,
    gains: { ...sphere.gains, du: undefined } as Template["gains"],
    abs: sim.cost.abs,
    gilda: sim.cost.gilda,
    chapter,
    ...(sim.state.level >= MIN_SPHERE_LEVEL && sim.state.abilities.length
      ? { abilities: [...sim.state.abilities] }
      : {}),
  };
}

/**
 * a dominates b: the same abilities, no worse everywhere else (stats, costs, chapter) and strictly
 * better somewhere. An ability is not simply a bonus: it can be the opposite of a wanted one (and
 * then the sphere is dropped), so a sphere with other abilities never replaces one without them.
 */
function dominates(a: Template, b: Template) {
  if (a.abs > b.abs || a.gilda > b.gilda || a.level > b.level || a.chapter > b.chapter)
    return false;
  const aa = a.abilities ?? [];
  const ba = b.abilities ?? [];
  if (aa.length !== ba.length || ba.some((x) => !aa.includes(x))) return false;
  let strict = a.abs < b.abs || a.gilda < b.gilda || a.level < b.level || a.chapter < b.chapter;
  // Shells also need as much room to fill: SP, and headroom under the side weapon's caps.
  if (!!a.shell !== !!b.shell) return false;
  if (a.shell && b.shell) {
    if (a.shell.sp < b.shell.sp) return false;
    if (a.shell.sp > b.shell.sp) strict = true;
    for (const k of DAMAGE_STAT_KEYS) {
      const ra = a.shell.maxStats[k] - a.shell.stats[k];
      const rb = b.shell.maxStats[k] - b.shell.stats[k];
      if (ra < rb) return false;
      if (ra > rb) strict = true;
    }
  }
  for (const k of DAMAGE_STAT_KEYS) {
    const ga = a.gains[k] ?? 0;
    const gb = b.gains[k] ?? 0;
    if (ga < gb) return false;
    if (ga > gb) strict = true;
  }
  return strict;
}

function pareto(templates: Template[]): Template[] {
  return templates.filter((t) => !templates.some((o) => o !== t && dominates(o, t)));
}

const cache = new Map<string, Promise<Template[]>>();

export function generateTemplates(opts: TemplateOptions): Promise<Template[]> {
  const key = JSON.stringify([
    opts.maxChapter,
    opts.spBonus,
    // Must match the default buildTemplates uses ("?? 2"), or an explicit 0 would poison the
    // cache entry that default calls share.
    opts.maxAuxBuildUps ?? 2,
    [...(opts.sets?.length ? opts.sets : ["everyday"])].sort(),
    !!opts.shells,
  ]);
  const hit = cache.get(key);
  if (hit) return hit;
  const promise = buildTemplates(opts);
  cache.set(key, promise);
  return promise;
}

/**
 * Templates for plans that follow the story: the sets for every chapter up to `maxChapter` together,
 * so an early stage still has the spheres that can be made by then (a later chapter's cheaper or
 * better recipe doesn't replace them).
 */
export async function progressionTemplates(opts: TemplateOptions): Promise<Template[]> {
  const byId = new Map<string, Template>();
  for (let c = 1; c <= opts.maxChapter; c++)
    for (const t of await generateTemplates({ ...opts, maxChapter: c })) {
      const key = `${t.id}@${t.chapter}:${t.abs}:${t.gilda}`;
      if (!byId.has(key)) byId.set(key, t);
    }
  return pareto([...byId.values()]);
}

async function buildTemplates(opts: TemplateOptions): Promise<Template[]> {
  const items = itemCandidates(opts);
  const out: Template[] = [];
  const itemChapter = (name: string) => items.find((i) => i.name === name)?.fromChapter ?? 1;

  for (const w of weaponData.weapons) {
    // Spheres pass their abilities on: never use ones that would add a harmful ability to the main weapon.
    if (w.abilities.includes("poverty") || w.abilities.includes("fragile")) continue;
    const acquire = cheapestAcquire(w.id, opts.maxChapter);
    if (!acquire) continue;
    for (const level of opts.shells ? SHELL_LEVELS : SPHERE_LEVELS) {
      for (const mode of opts.shells ? ["empty" as const] : FILL_MODES) {
        const base: Recipe = { acquire, stages: [{ weaponId: w.id, levelTo: level, synths: [] }] };
        const lvl = simulateRecipe(base, opts);
        const synths = mode === "empty" ? [] : fillItems(lvl.state, w.id, items, mode);
        const stage: Stage = { weaponId: w.id, levelTo: level, synths };
        const chapter = Math.max(
          acquireChapter(acquire),
          ...synths.map((s) => itemChapter(s.name)),
        );
        const t = makeTemplate(
          `${w.id}+${level}:${mode}`,
          { acquire, stages: [stage] },
          chapter,
          opts,
          mode === "empty",
        );
        if (t) out.push(t);
      }
    }
  }

  // Sphere weapons that are cheap to reach by building up a cheaper acquirable weapon (e.g. True Battle Wrench).
  const maxBuildUps = opts.maxAuxBuildUps ?? 2;
  if (maxBuildUps > 0) out.push(...(await chainedTemplates(opts, items, maxBuildUps)));

  return pareto(out);
}

function chainsTo(targetId: string, maxBuildUps: number): string[][] {
  // Walk build-up edges backwards from the target.
  const parents = new Map<string, string[]>();
  for (const w of weaponData.weapons)
    for (const t of w.buildsUpTo) parents.set(t, [...(parents.get(t) ?? []), w.id]);
  const chains: string[][] = [];
  const walk = (id: string, path: string[]) => {
    if (path.length > 1) chains.push(path);
    if (path.length > maxBuildUps) return;
    for (const p of parents.get(id) ?? []) walk(p, [p, ...path]);
  };
  walk(targetId, [targetId]);
  return chains;
}

async function chainedTemplates(
  opts: TemplateOptions,
  items: SynthSource[],
  maxBuildUps: number,
): Promise<Template[]> {
  const out: Template[] = [];
  for (const target of weaponData.weapons) {
    // Only weapons that are themselves cheap to level are worth building as spheres.
    if (target.baseAbs > 160) continue;
    for (const chain of chainsTo(target.id, maxBuildUps)) {
      const acquire = cheapestAcquire(chain[0], opts.maxChapter);
      if (!acquire) continue;
      // Solve the cheapest way to reach the chain's last weapon once, then extend the final level.
      // A 1% gap is plenty for a side weapon's cost estimate and keeps template generation fast.
      const sol = await solveChain({
        start: freshOf(chain[0]),
        chain,
        spBonus: opts.spBonus,
        items,
        finalLevel: MIN_SPHERE_LEVEL,
        maxLevel: 20,
        timeLimitSec: 2,
        mipGap: 0.01,
      });
      if (!sol.plan) continue;
      for (const level of opts.shells ? SHELL_LEVELS : SPHERE_LEVELS) {
        const last = sol.plan.stages[sol.plan.stages.length - 1];
        if (level < last.levelTo) continue;
        const reached: Recipe = {
          acquire,
          stages: sol.plan.stages.map((s) => (s === last ? { ...s, levelTo: level } : s)),
        };
        const lvl = simulateRecipe(reached, opts);
        if (lvl.errors.length) continue;
        for (const mode of opts.shells ? ["empty" as const] : FILL_MODES) {
          const stages = reached.stages.map((s) =>
            s === reached.stages[reached.stages.length - 1] && mode !== "empty"
              ? { ...s, synths: [...s.synths, ...fillItems(lvl.state, s.weaponId, items, mode)] }
              : s,
          );
          const used = stages.flatMap((s) => s.synths).filter((s) => s.kind === "item");
          const chapter = Math.max(
            acquireChapter(acquire),
            ...used.map(
              (s) => items.find((i) => i.name === (s as { name: string }).name)?.fromChapter ?? 1,
            ),
          );
          const t = makeTemplate(
            `${chain.join(">")}+${level}:${mode}`,
            { acquire, stages },
            chapter,
            opts,
            mode === "empty",
          );
          if (t) out.push(t);
        }
      }
    }
  }
  return out;
}

import { freshState } from "@/lib/game/weapons/mechanics";
const freshOf = (id: string) => freshState(getWeapon(id));
