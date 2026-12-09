// The CLI planner's first step builder: greedy, chapter by chapter, on a fixed route (rule C: every
// chapter may spend the same share of the ABS it pays; the smallest share that still finishes by
// `finishBy` is searched for). Within a chapter the weapon held is worked on a step at a time: the
// wanted abilities due now are synthed first (ABS Up and Wealth first; one waits while its SP is
// needed for the next build-up), then the synth (everyday item, or a side weapon filled an SP at a
// time with the items the weapon needs) that adds the most useful stat points for its ABS, gilda and
// SP, levelling the weapon when it has no SP for one. While the weapon is short of the next
// build-up's requirement (or, on the last weapon, of the goal) only what it still needs counts; while
// SP is short (for that requirement, or for the whole route's remaining stat points) SP is priced
// higher. Dark and Durable come from their coin unless the step wants their sphere's stats. A
// build-up happens once its
// kills are met and the weapon meets its requirement, after levelling to the cap while the chapter's
// budget allows (SP carries over). Gilda: what is spent by a chapter never exceeds what the story has
// paid by then. Every result is replayed by the simulator (`simulatePlan`).
import { STAT_KEYS, type AbilityId, type StatKey, type Stats } from "@/lib/schemas";
import {
  absForNextLevel,
  attackTransfer,
  buildUp,
  buildUpBonus,
  buildUpRequirements,
  canBuildUp,
  freshState,
  levelUp,
  sphereFromWeapon,
  SPECTRUMIZE_KEEP,
  synth,
  type WeaponState,
} from "@/lib/weapons/mechanics";
import { simulatePlan, simulateRecipe } from "@/lib/planner/simulate";
import { acquisitionOptions, allyBonus, getWeapon, synthSourceByName } from "@/lib/planner/sources";
import { storyTotals } from "@/lib/planner/story";
import { progressionTemplates } from "@/lib/planner/templates";
import type { Template } from "@/lib/planner/solve";
import {
  acquireChapter,
  acquireGilda,
  type Acquire,
  type Stage,
  type SynthUse,
} from "@/lib/planner/types";
import { everydayItemDates, killChapter, type ItemDate } from "./dates.ts";
import { routeNeeds, type Needs } from "./needs.ts";

/**
 * The side weapon whose sphere brings each wanted ability, and the coin that may stand in for it
 * (decided 2026-12-09, `.local/plan.md`): bought only, one ability per sphere.
 */
export const ABILITY_SOURCES: Partial<Record<AbilityId, { sphere: string; coin?: string }>> = {
  poison: { sphere: "bone-rapier" },
  steal: { sphere: "kuberas-hand" },
  absorb: { sphere: "dark-viper" },
  durable: { sphere: "cubic-hammer", coin: "Indestructible Coin" },
  wealth: { sphere: "pocklekul" },
  stop: { sphere: "antique-sword" },
  dark: { sphere: "soul-breaker", coin: "Dark Coin" },
  "abs-up": { sphere: "rulers-sword" },
};

/** Abilities placed first: they pay for the rest. */
const FIRST: AbilityId[] = ["abs-up", "wealth"];

/** Most spheres one step (a weapon in a chapter) takes. */
export const sphereCap = (chapter: number) =>
  chapter <= 2 ? 1 : chapter === 3 ? 2 : chapter <= 5 ? 3 : chapter === 6 ? 4 : 5;

/**
 * How much dearer an SP is while SP is short (for the next build-up, or for the rest of the route)
 * than the level that pays for it. Tried on Island King: 8 spent the least ABS (58,408; 1: 68,512;
 * 32: 60,768; choosing by points per SP alone: 70,440).
 */
const SCARCE_SP = 8;
const LEVEL_CAP = 7;
const LAST_LEVEL_CAP = 15;
const ATTACK_ITEM = "Power Crystal";

export interface BuildOptions {
  route: string[];
  wanted: readonly AbilityId[];
  spBonus: number;
  /** The chapter the last weapon must be finished by. */
  finishBy?: number;
  /** The first chapter work can be done in. */
  startChapter?: number;
}

/** One stage of work, with the chapter it is done in. */
export interface Step extends Stage {
  chapter: number;
  abs: number;
  gilda: number;
}

export interface BuildResult {
  /** The share of each chapter's ABS pay the plan may spend (rule C). */
  share: number;
  steps: Step[];
  /** The chapter the last weapon reached its goal with every wanted ability; undefined: never. */
  finished?: number;
  state: WeaponState;
  /** The weapon at the end of each chapter worked in. */
  ends: { chapter: number; state: WeaponState }[];
  /** ABS and gilda spent in each chapter (index = chapter). */
  spent: { abs: number; gilda: number }[];
  /** The simulator's verdict on the plan. */
  errors: string[];
  acquire: Acquire;
}

/** A sphere the builder can use, with the side weapon as it is spectrumized. */
interface SphereOption {
  template: Template;
  aux: WeaponState;
  made: number;
}

/** What the builder chooses from: the everyday items and the spheres, made once per SP bonus. */
export interface Catalogue {
  items: ItemDate[];
  spheres: SphereOption[];
}

export async function catalogue(spBonus: number, wanted: readonly AbilityId[]): Promise<Catalogue> {
  const templates = await progressionTemplates({
    maxChapter: 8,
    spBonus,
    sets: ["everyday"],
    maxAuxBuildUps: 2,
    // Side weapons levelled and left empty: the builder fills each for what the weapon needs.
    shells: true,
  });
  const abilityWeapons = new Set(Object.values(ABILITY_SOURCES).map((s) => s!.sphere));
  const spheres = templates
    .filter(
      (t) =>
        // The smallest sphere is True Battle Wrench; Battle Wrench +5 is wasteful next to it.
        t.weaponId !== "battle-wrench" &&
        // Items for Attack alone are kept for the last weapon.
        !t.recipe.stages.some((s) =>
          s.synths.some((u) => u.kind === "item" && u.name === ATTACK_ITEM),
        ) &&
        // A stat sphere brings no ability; an ability comes only from its own side weapon.
        ((t.abilities ?? []).length === 0
          ? true
          : abilityWeapons.has(t.weaponId) && (t.abilities ?? []).every((a) => wanted.includes(a))),
    )
    .map((template) => {
      const chain = [...new Set(template.recipe.stages.map((s) => s.weaponId))];
      return {
        template,
        aux: simulateRecipe(template.recipe, { spBonus }).state,
        made: Math.max(template.chapter, ...chain.slice(1).map(killChapter)),
      };
    });
  return { items: everydayItemDates(), spheres };
}

/**
 * The most of each stat worth holding on route weapon `i`: what survives to the goal through every
 * later weapon's maximum (stats above a weapon's maximum are lost when built up into it).
 */
function usefulCaps(needs: Needs): Stats[] {
  const n = needs.weapons.length;
  return needs.weapons.map((w, i) => {
    const cap = { ...w.max };
    for (const k of STAT_KEYS) {
      let bonus = 0;
      for (let j = i + 1; j < n; j++) {
        bonus += buildUpBonus(getWeapon(needs.weapons[j].weaponId).baseStats[k]);
        cap[k] = Math.min(cap[k], needs.weapons[j].max[k] - bonus);
      }
      cap[k] = Math.min(cap[k], needs.target[k] - bonus);
    }
    return cap;
  });
}

/** Pay of each chapter (index = chapter): chapter 2's includes chapter 1's, when nothing is done. */
function chapterPay(startChapter: number) {
  return storyTotals.abs.map((total, c) =>
    c < startChapter ? 0 : c === startChapter ? total : total - storyTotals.abs[c - 1],
  );
}

interface Pick {
  use: SynthUse;
  sp: number;
  abs: number;
  gilda: number;
  gains: Partial<Stats>;
  abilities: AbilityId[];
  sphere: boolean;
  label: string;
}

/** Builds the plan with every chapter's ABS capped at `share` of its pay. */
export function buildWithShare(
  needs: Needs,
  cat: Catalogue,
  opts: BuildOptions,
  share: number,
): BuildResult {
  const finishBy = opts.finishBy ?? 7;
  const startChapter = opts.startChapter ?? 2;
  const route = needs.route;
  const last = route.length - 1;
  const caps = usefulCaps(needs);
  const pay = chapterPay(startChapter);
  const acquire = acquisitionOptions(route[0])
    .filter((a) => a.kind !== "have")
    .sort((a, b) => acquireChapter(a) - acquireChapter(b) || acquireGilda(a) - acquireGilda(b))[0]!;

  let state = freshState(getWeapon(route[0]));
  let at = 0;
  let gildaSpent = acquireGilda(acquire);
  const spent = Array.from({ length: 9 }, () => ({ abs: 0, gilda: 0 }));
  spent[Math.max(startChapter, acquireChapter(acquire))].gilda += acquireGilda(acquire);
  const steps: Step[] = [];
  const ends: BuildResult["ends"] = [];
  let finished: number | undefined;

  const done = () =>
    at === last &&
    STAT_KEYS.every((k) => state.stats[k] >= needs.target[k]) &&
    opts.wanted.every((a) => state.abilities.includes(a));

  // Abilities the route brings itself need no sphere; one that comes later is not placed before
  // the last weapon bringing its opposite.
  const byRoute = new Set(needs.abilities.filter((a) => a.broughtBy).map((a) => a.ability));
  const sphereFrom = new Map(
    needs.abilities.map((a) => [a.ability, a.sphereFrom ? route.indexOf(a.sphereFrom) : 0]),
  );

  for (
    let c = Math.max(startChapter, acquireChapter(acquire));
    c <= 8 && finished === undefined;
    c++
  ) {
    let absLeft = share * pay[c];
    let step: Step | undefined;
    let spheresInStep = 0;
    const open = () => {
      if (!step) {
        step = {
          chapter: c,
          weaponId: route[at],
          levelTo: state.level,
          synths: [],
          abs: 0,
          gilda: 0,
        };
        steps.push(step);
      }
      return step;
    };
    // A level after a synth starts a new stage on the same weapon: the simulator levels a stage
    // before its synths, and a sphere's Attack depends on the weapon's Attack when it goes in.
    const close = () => {
      step = undefined;
    };
    const gildaLeft = () => storyTotals.gilda[c] - gildaSpent;
    const weapon = () => getWeapon(route[at]);
    const levelCap = () => (at === last ? LAST_LEVEL_CAP : LEVEL_CAP);
    // The next build-up's requirement guides the work whether or not its kills are met yet.
    // On the last weapon, the goal.
    const nextReq = () =>
      at < last ? buildUpRequirements(getWeapon(route[at + 1])) : needs.target;

    /** What the next build-up still needs (undefined: nothing). */
    const shortfall = () => {
      const req = nextReq();
      if (!req) return undefined;
      const short = Object.fromEntries(
        STAT_KEYS.map((k) => [k, Math.max(0, req[k] - state.stats[k])]),
      ) as Stats;
      return STAT_KEYS.some((k) => short[k] > 0) ? short : undefined;
    };
    /**
     * Useful points `gains` adds now: while the weapon is short of the next build-up, only what it
     * still needs; otherwise whatever survives to the goal.
     */
    const value = (gains: Partial<Stats>) => {
      const short = shortfall();
      let v = 0;
      for (const k of STAT_KEYS) {
        const g = gains[k] ?? 0;
        if (g <= 0) continue;
        v += short ? Math.min(g, short[k]) : Math.min(g, Math.max(0, caps[at][k] - state.stats[k]));
      }
      return v;
    };
    /**
     * SP is short when what the weapon has and can still level for would not cover what the next
     * build-up needs at an item's 2 points per SP: then SP is priced `SCARCE_SP` times higher.
     */
    const spScarce = (using = 0) => {
      const short = shortfall();
      if (!short) return false;
      const w = weapon();
      const more =
        Math.max(0, levelCap() - state.level) * (w.spPerLevel + allyBonus(w, opts.spBonus));
      return (state.sp + more - using) * 2 < statSum(short) - value(gainsOf.get(using) ?? {});
    };
    const gainsOf = new Map<number, Partial<Stats>>();
    /**
     * SP is short for the whole route when every level still to come (to each weapon's cap) and the
     * SP held would not cover the stat points still missing from the goal at an item's 2 a point.
     */
    const routeScarce = () => {
      let sp = state.sp;
      for (let j = at; j <= last; j++) {
        const w = getWeapon(route[j]);
        const cap = j === last ? LAST_LEVEL_CAP : LEVEL_CAP;
        sp +=
          Math.max(0, cap - (j === at ? state.level : 0)) *
          (w.spPerLevel + allyBonus(w, opts.spBonus));
      }
      let missing = 0;
      for (const k of STAT_KEYS) {
        let bonus = 0;
        for (let j = at + 1; j <= last; j++)
          bonus += buildUpBonus(getWeapon(route[j]).baseStats[k]);
        missing += Math.max(0, needs.target[k] - bonus - state.stats[k]);
      }
      return sp * 2 < missing;
    };
    const scoreOf = (p: Pick) =>
      value(p.gains) /
      (p.abs + p.gilda * lambda + p.sp * spPrice() * (spScarce() || routeScarce() ? SCARCE_SP : 1));
    const lambda = storyTotals.abs[c] / Math.max(1, storyTotals.gilda[c]);
    const spPrice = () => {
      const w = weapon();
      return (
        absForNextLevel(w.baseAbs, Math.min(state.level, levelCap())) /
        (w.spPerLevel + allyBonus(w, opts.spBonus))
      );
    };
    const costOf = (p: Pick) => p.abs + p.gilda * lambda + p.sp * spPrice();

    /** What a side weapon passes on, in fractions (to choose its items by; the real ones floor). */
    const passes = (aux: WeaponState): Partial<Stats> =>
      Object.fromEntries(
        STAT_KEYS.map((k) => [
          k,
          k === "at"
            ? attackTransfer(state.stats.at, aux.stats.at)
            : SPECTRUMIZE_KEEP * aux.stats[k],
        ]),
      );
    /**
     * The side weapon filled, an SP at a time, with the item that adds most to what the weapon
     * needs (never an item for Attack alone), within the gilda left.
     */
    const fill = (o: SphereOption, gildaFor: number) => {
      const side = getWeapon(o.aux.weaponId);
      const pool = items().filter((it) => it.name !== ATTACK_ITEM);
      let aux = o.aux;
      let gilda = 0;
      const counts = new Map<string, number>();
      for (let n = aux.sp; n > 0; n--) {
        const base = value(passes(aux));
        let best: ItemDate | undefined;
        let bestGain = 1e-9;
        let bestAux = aux;
        for (const it of pool) {
          if (gilda + it.price > gildaFor) continue;
          const next = synth(aux, side, it.gains, 1);
          const gain = value(passes(next)) - base;
          if (
            gain > bestGain + 1e-9 ||
            (best && Math.abs(gain - bestGain) <= 1e-9 && it.price < best.price)
          )
            [best, bestGain, bestAux] = [it, gain, next];
        }
        if (!best) break;
        aux = bestAux;
        gilda += best.price;
        counts.set(best.name, (counts.get(best.name) ?? 0) + 1);
      }
      return { aux, gilda, counts };
    };
    const spherePick = (o: SphereOption): Pick => {
      const filled = fill(o, gildaLeft() - o.template.gilda);
      const lastStage = o.template.recipe.stages.at(-1)!;
      const recipe = {
        ...o.template.recipe,
        stages: [
          ...o.template.recipe.stages.slice(0, -1),
          {
            ...lastStage,
            synths: [
              ...lastStage.synths,
              ...[...filled.counts].map(([name, count]) => ({
                kind: "item" as const,
                name,
                count,
              })),
            ],
          },
        ],
      };
      const sphere = sphereFromWeapon(filled.aux, state.stats.at);
      return {
        use: { kind: "sphere", recipe },
        sp: sphere.sp,
        abs: o.template.abs,
        gilda: o.template.gilda + filled.gilda,
        gains: sphere.gains,
        abilities: o.aux.level >= 5 ? [...o.aux.abilities] : [],
        sphere: true,
        label: `${getWeapon(o.template.weaponId).name} +${o.aux.level}`,
      };
    };
    const itemPick = (it: ItemDate, count = 1): Pick => ({
      use: { kind: "item", name: it.name, count },
      sp: count,
      abs: 0,
      gilda: it.price * count,
      gains: Object.fromEntries(STAT_KEYS.map((k) => [k, (it.gains[k] ?? 0) * count])),
      abilities: [],
      sphere: false,
      label: it.name,
    });
    const fits = (p: Pick) =>
      p.sp <= state.sp &&
      p.abs <= absLeft + 1e-9 &&
      p.gilda <= gildaLeft() &&
      (!p.sphere || spheresInStep < sphereCap(c));

    const apply = (p: Pick) => {
      const s = open();
      const w = weapon();
      state = synth(state, w, p.gains, p.sp, p.abilities);
      const lastUse = s.synths.at(-1);
      if (p.use.kind === "item" && lastUse?.kind === "item" && lastUse.name === p.use.name)
        lastUse.count += p.use.count;
      else s.synths.push(p.use);
      s.abs += p.abs;
      s.gilda += p.gilda;
      absLeft -= p.abs;
      gildaSpent += p.gilda;
      spent[c].abs += p.abs;
      spent[c].gilda += p.gilda;
      if (p.sphere) spheresInStep++;
    };
    const levelOnce = () => {
      const w = weapon();
      if (state.level >= levelCap()) return false;
      const abs = absForNextLevel(w.baseAbs, state.level);
      if (abs > absLeft + 1e-9) return false;
      if (step && step.synths.length) close();
      const s = open();
      state = levelUp(state, w, allyBonus(w, opts.spBonus));
      s.levelTo = state.level;
      s.abs += abs;
      absLeft -= abs;
      spent[c].abs += abs;
      return true;
    };
    const tryBuildUp = () => {
      if (at >= last || killChapter(route[at + 1]) > c) return false;
      const target = getWeapon(route[at + 1]);
      if (!canBuildUp(state, weapon(), target, new Set(target.requiresKills))) return false;
      // Levels before a build-up are the cheapest SP there is, and SP carries over: level to the
      // cap first while the chapter's budget allows.
      if (levelOnce()) return true;
      open();
      close();
      state = buildUp(state, target);
      at++;
      spheresInStep = 0;
      return true;
    };

    const items = () =>
      cat.items.filter((it) => it.chapter <= c && (it.name !== ATTACK_ITEM || at === last));
    const bestItem = () => {
      let best: Pick | undefined;
      let score = 0;
      for (const it of items()) {
        const p = itemPick(it);
        if (!fits(p)) continue;
        const sc = scoreOf(p);
        if (sc > score) [best, score] = [p, sc];
      }
      return best && { pick: best, score };
    };

    /** The wanted abilities due now that the weapon lacks, in the order they are placed. */
    const abilitiesDue = () =>
      opts.wanted
        .filter(
          (a) =>
            !state.abilities.includes(a) &&
            !byRoute.has(a) &&
            at >= (sphereFrom.get(a) ?? 0) &&
            ABILITY_SOURCES[a],
        )
        .sort((a, b) => Number(!FIRST.includes(a)) - Number(!FIRST.includes(b)));

    /** The ability's sphere (or coin) that can go in now, if any. */
    const abilityPick = (a: AbilityId): Pick | undefined => {
      const src = ABILITY_SOURCES[a]!;
      const spheres = cat.spheres
        .filter((o) => o.template.weaponId === src.sphere && o.made <= c)
        .map(spherePick)
        .filter((p) => p.abilities.includes(a) && fits(p))
        .sort((x, y) => scoreOf(y) - scoreOf(x) || costOf(x) - costOf(y));
      const sphere = spheres[0];
      const coinItem = src.coin ? synthSourceByName.get(src.coin) : undefined;
      const coin =
        coinItem && (coinItem.fromChapter ?? 99) <= c && coinItem.price !== undefined
          ? ({
              use: { kind: "item", name: coinItem.name, count: 1 },
              sp: 1,
              abs: 0,
              gilda: coinItem.price,
              gains: {},
              abilities: [a],
              sphere: false,
              label: coinItem.name,
            } satisfies Pick)
          : undefined;
      const coinFits = coin && fits(coin) ? coin : undefined;
      if (!sphere) return coinFits;
      if (!coinFits) return sphere;
      // A coin only where the step needs no sphere for stats: the sphere is taken when its stats
      // are worth their cost as much as the best item's.
      const item = bestItem();
      return !item || scoreOf(sphere) >= item.score ? sphere : coinFits;
    };

    for (let guard = 0; guard < 10000; guard++) {
      if (done()) {
        finished = c;
        break;
      }
      if (tryBuildUp()) continue;
      // Abilities first, levelling for their SP where needed.
      let placed = false;
      for (const a of abilitiesDue()) {
        const p = abilityPick(a);
        // An ability waits while its SP is needed for the next build-up.
        gainsOf.clear();
        if (p) gainsOf.set(p.sp, p.gains);
        if (p && !spScarce(p.sp)) {
          apply(p);
          placed = true;
          break;
        }
      }
      if (placed) continue;
      // The best synth for its cost.
      let best: Pick | undefined;
      let score = 0;
      const item = bestItem();
      if (item) [best, score] = [item.pick, item.score];
      if (spheresInStep < sphereCap(c))
        for (const o of cat.spheres) {
          if (o.made > c || o.aux.abilities.length) continue;
          const p = spherePick(o);
          if (!fits(p)) continue;
          const sc = scoreOf(p);
          if (sc > score) [best, score] = [p, sc];
        }
      if (best && score > 0) {
        apply(best);
        continue;
      }
      // Nothing to synth: level for SP (and Attack), as long as the weapon still has room.
      const room = STAT_KEYS.some((k) => state.stats[k] < caps[at][k]);
      if (room && levelOnce()) continue;
      // An ability waiting for SP: level for it.
      if (abilitiesDue().length && levelOnce()) continue;
      break;
    }
    ends.push({ chapter: c, state });
    if (finished === undefined && c >= finishBy) break;
  }

  const stages: Stage[] = steps.map(({ weaponId, levelTo, synths }) => ({
    weaponId,
    levelTo,
    synths,
  }));
  const sim = simulatePlan(freshState(getWeapon(route[0])), { stages }, { spBonus: opts.spBonus });
  return { share, steps, finished, state, ends, spent, errors: sim.errors, acquire };
}

/** The smallest share (to 1%) with which the plan finishes by `finishBy`; at most all the pay. */
export async function buildGreedy(opts: BuildOptions): Promise<BuildResult & { needs: Needs }> {
  const needs = routeNeeds(opts.route, opts.wanted, { startChapter: opts.startChapter });
  const cat = await catalogue(opts.spBonus, opts.wanted);
  const finishBy = opts.finishBy ?? 7;
  const ok = (r: BuildResult) => r.finished !== undefined && r.finished <= finishBy;
  let lo = 0;
  let hi = 100;
  let best = buildWithShare(needs, cat, opts, 1);
  if (!ok(best)) return { ...best, needs };
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    const r = buildWithShare(needs, cat, opts, mid / 100);
    if (ok(r)) [hi, best] = [mid, r];
    else lo = mid;
  }
  return { ...best, needs };
}

export const statSum = (s: Stats) => STAT_KEYS.reduce((n, k: StatKey) => n + s[k], 0);
