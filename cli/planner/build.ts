// The CLI planner's builder: chapter by chapter, on a fixed route (rule C: every chapter may spend
// the same share of the ABS it pays; the smallest share that still finishes by `finishBy` is
// searched for; rule A: a floor by chapter). Within a chapter the weapon held is worked on a step at
// a time: the wanted abilities due now go in first, then a small solve (HiGHS) of the step's levels,
// everyday items and spheres (side weapons filled with the items the weapon needs) meets the next
// build-up's requirement (or, on the last weapon, the goal) at the least cost, and buys points that
// last to the goal at a price. A build-up happens once its kills are met and the weapon meets its
// requirement (SP carries over). Gilda: what is spent by a chapter never exceeds what the story has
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
import { simulatePlan, simulateRecipe, unfilled } from "@/lib/planner/simulate";
import {
  acquisitionOptions,
  allyBonus,
  coinFor,
  getWeapon,
  synthSourceByName,
} from "@/lib/planner/sources";
import { storyTotals } from "@/lib/planner/story";
import { solveLp, type LpRow } from "@/lib/planner/highs";
import { progressionTemplates } from "@/lib/planner/templates";
import type { Template } from "@/lib/planner/solve";
import {
  acquireChapter,
  acquireGilda,
  type Acquire,
  type Recipe,
  type Stage,
  type SynthUse,
} from "@/lib/planner/types";
import { everydayItemDates, killChapter, type ItemDate } from "./dates.ts";
import { routeNeeds, statTotal, type Needs } from "./needs.ts";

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

/**
 * How a plan spreads its work over the chapters (decided 2026-12-09, `.local/plan.md`; tried and
 * dropped: a floor by chapter against the weapon held, a floor by build-up, and the same effort in
 * floors a chapter). C caps every chapter's ABS at a share of its pay (the smallest share that
 * finishes is searched for); A spends in a chapter only what its floor and a build-up due then
 * (`dueChapters`) ask, never more than the chapter pays.
 */
export type Rule = "C" | "A";
export const RULES: Record<Rule, string> = {
  C: "every chapter spends the same share of its ABS pay",
  A: "a floor by chapter, against the final weapon's maximum (capped by the held weapon's)",
};
/** Rule A's floor: 10% in chapter 2 rising to 80% in chapter 6 (the goal in the last chapter). */
export const chapterFloor = (c: number) =>
  c <= 2 ? 0.1 : c >= 6 ? 0.8 : 0.1 + (0.7 * (c - 2)) / 4;

/**
 * The chapter each route weapon's build-up is due under rule A (index = route position; the
 * first weapon's is its own). A build-up that needs kills is due when they are met. The build-ups
 * between two such (for Island King: Broad Sword to Ruler's Sword, before Cross Heinder's kills in
 * chapter 6) are spread over the chapters before the next one's kills: each is due in the first of
 * them whose pay so far covers its share of the stats those build-ups need (`least`).
 */
export function dueChapters(needs: Needs, startChapter: number, startAt = 0): number[] {
  const pay = chapterPay(startChapter);
  const ws = needs.weapons;
  const due = ws.map((w) => w.from);
  for (let i = startAt + 1; i < ws.length;) {
    // A run of build-ups held from the same chapter, up to the next that waits for later kills.
    let j = i;
    while (j + 1 < ws.length && ws[j + 1].from === ws[i].from) j++;
    const first = ws[i].from;
    const last = j + 1 < ws.length ? ws[j + 1].from - 1 : first;
    const weights = ws.slice(i, j + 1).map((_, n) => statTotal(ws[i - 1 + n].least));
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    const window = pay.slice(first, last + 1);
    const paid = window.reduce((a, b) => a + b, 0) || 1;
    let need = 0;
    for (let n = 0; n <= j - i; n++) {
      need += weights[n] / total;
      let sum = 0;
      let c = first;
      for (; c < last; c++) {
        sum += pay[c] / paid;
        if (sum >= need - 1e-9) break;
      }
      due[i + n] = c;
    }
    i = j + 1;
  }
  return due;
}

/** Abilities placed first: they pay for the rest. */
const FIRST: AbilityId[] = ["abs-up", "wealth"];

/**
 * Most spheres one step (a weapon in a chapter) takes: 2 in chapter 2 (two True Battle Wrenches hold
 * twice the stats of one, where a sphere of one material fills a shell to its maximum of 19), 3 in
 * chapters 3 to 5, 4 in chapter 6, 5 in chapter 7.
 */
export const sphereCap = (chapter: number) =>
  chapter <= 2 ? 2 : chapter <= 5 ? 3 : chapter === 6 ? 4 : 5;

/**
 * How much dearer an SP is while SP is short (for the next build-up, or for the rest of the route)
 * than the level that pays for it. Tried on Island King: 8 spent the least ABS (58,408; 1: 68,512;
 * 32: 60,768; choosing by points per SP alone: 70,440).
 */
const SCARCE_SP = 8;
/**
 * What the small solve pays at most, in ABS, for a point beyond the next requirement (room toward
 * the goal, or the rule's floor); the requirement itself is met at any cost. Tried on Island King
 * (2026-12-09, with room counted and the +4 cap): 20 spent the least (C 44,104, A 42,488; 10: 46,736
 * / 45,984; 45: 44,240 / 45,240; 90: 45,000 / 47,504).
 */
const POINT_PRICE = 20;
/** Points an SP is counted at when judging whether SP is short: an item's 2 a point. */
const POINTS_PER_SP = 2;
/**
 * Highest level of a weapon on the way. Tried on Island King (2026-12-09): +4 spent the least, as
 * the solver's plans do (+7: the most points banked but levels 5–7 are dear; +3: too little SP).
 */
const LEVEL_CAP = 4;
/**
 * How much more a point beyond the requirement is worth in chapter 2 than in the last chapter.
 * Tried on Island King (2026-12-09): 0.5 made A cheaper too (44,192 → 43,896 ABS).
 */
const EARLY_ROOM = 0.5;
/**
 * The early bonus in choosing between plans (`planScore`), in ABS: per stat point at the end of
 * chapters 2 to 6, and per chapter a wanted ability arrives early. Tried on Island King: 2 and 400
 * made A stronger in every chapter, Poison a chapter earlier, for 448 ABS more (1 and 200: no
 * change).
 */
const EARLY_POINT = 2;
const EARLY_ABILITY = 400;
/** Shares above C's least share tried for the early bonus, in percent. */
const SHARE_STEPS = [2, 5, 10];
/**
 * The item for the last weapon's durability: Sticky Clay, +2 for an SP and 20 gilda at Conda's
 * Goods from chapter 2, the cheapest of the durability items (the amulets cost 50).
 */
const DU_ITEM = { name: "Sticky Clay", gains: {}, du: 2, price: 20, chapter: 2 };
/**
 * Element points synthed past what the weapon can use are not charged: tried on Island King
 * (2026-12-09), a charge made plans dearer (A 41,504 ABS; 30 a point: 43,968; 200: 46,808), since
 * almost every sphere spills a few points into stats already full.
 */
/** Most points a stat may be short of a build-up's requirement for items to go straight on. */
const LOOSE_POINTS = 2;
const LAST_LEVEL_CAP = 15;
const ATTACK_ITEM = "Power Crystal";

/**
 * A step's stat work is a small solve (HiGHS) of its levels, items and spheres together: the most
 * useful points within the chapter's budget for the least cost. (A greedy builder, a synth at a
 * time, was dropped on 2026-12-09: 15–20% more ABS on Island King.)
 */
export const STEPS = "a small solve of each step's levels, items and spheres together";

/**
 * How side weapons are chosen: `optimized`, any side weapon each step, the cheapest for what it
 * needs; `clean`, as few kinds of side weapon as the plan can do with (each new kind is charged
 * `NEW_KIND`), so a player makes the same few again.
 */
export type SphereMode = "optimized" | "clean";
export const SPHERE_MODES: Record<SphereMode, string> = {
  optimized: "any side weapon each step, the cheapest for what it needs",
  clean: "as few kinds of side weapon as possible",
};
/** The standard sphere shell, never charged as a new kind. */
const SHELL = "true-battle-wrench";
/** What `clean` charges, in ABS, for a kind of side weapon the plan has not used yet. */
const NEW_KIND = 3000;

/**
 * Ways of levelling the weapons on the way, tried against JungleJim's plans (2026-12-10), which
 * bank SP on the cheap early weapons and build up out of the late ones at +0:
 * - `usual`: to `LEVEL_CAP`, banking before a build-up while SP is short for the route;
 * - `bank`: a weapon on the way may level past `LEVEL_CAP` while its SP costs no more ABS than the
 *   last weapon's at `LEVEL_CAP` (the banking before a build-up, while SP is short for the route,
 *   goes that far);
 * - `lookahead`: a first plan's levels moved onto the cheapest levels of the route (as much SP,
 *   the least ABS), each weapon on the way taken to its level before its build-up;
 * - `pass`: a weapon on the way is levelled only while its SP is short of its next requirement;
 * - `pass-unneeded`: as `pass`, but levelled as before while the route is short of SP.
 *
 * `buildPlan` uses `LEVELLING_TRIED`: `lookahead`. Tried with `rising` (2026-12-10), each way under
 * rules A and C, by elimination on Island King, LEGEND and Five-Star Armlet (ABS over the three):
 * lookahead A 140,112, lookahead C 153,208, usual A 155,000, bank C 160,352, usual C 166,984,
 * bank A 172,056 (all valid, rising, no grinding). Bank C was the best for Supernova alone (49,932
 * against about 53,800). `pass` was dearer for every weapon (no SP banked for the late weapons)
 * and `pass-unneeded` the same as `usual` (the route is always judged short of SP).
 */
export type Levelling = "usual" | "bank" | "lookahead" | "pass" | "pass-unneeded";
export const LEVELLINGS: Levelling[] = ["usual", "bank", "lookahead", "pass", "pass-unneeded"];
export const LEVELLING_TRIED: Levelling[] = ["lookahead"];

export interface BuildOptions {
  /** One way of levelling; by default each of `LEVELLING_TRIED`, the best kept. */
  levelling?: Levelling;
  /**
   * By default each chapter costs at least what the one before did (`risingFloor`): what a chapter
   * would leave unspent goes into levels on the weapon held (SP for later) and the stats they pay
   * for. False: no such floor.
   */
  rising?: boolean;
  /** `lookahead`: the level each route weapon is taken to (from `levelTargets`). */
  levelTargets?: number[];
  /**
   * The spheres a first plan used (`BuildResult.sphereUses`): with `rising`, what a chapter would
   * leave under its floor first makes the side weapons of the ones used in later chapters, to be
   * filled and synthed then (`prepares`). Making side weapons ahead is the app's to suggest (Combine
   * plans), not part of a plan: only with `makeAhead`.
   */
  prepareAhead?: SphereUse[];
  /** `buildPlan`: each plan built a second time with `prepareAhead`, the better kept. */
  makeAhead?: boolean;
  /** `buildPlan` only: no second plan with `prepareAhead`. */
  noPrepare?: boolean;
  /** By default `optimized`. */
  spheres?: SphereMode;
  /**
   * The small solve only: the abilities due go in before a build-up, the solve keeping their SP
   * back. Better when many are still to place on a late start (Island King from Sword of Zeus in
   * chapter 7), worse otherwise: `buildPlan` makes both and keeps the cheaper.
   */
  abilitiesFirst?: boolean;
  /** The small solve only: the abilities due are chosen in the solve with the stat work. */
  solveAbilities?: boolean;
  /** The small solve only: SP on the last weapon is not charged for. */
  lastSpFree?: boolean;
  /**
   * The small solve only: on the last weapon, one sphere per solve, the next filled for what is
   * still missing (a solve otherwise fills every sphere it picks for the same shortfall). On Island
   * King (2026-12-09): C 44,984 → 43,712 ABS, A 44,344 → 44,528; `buildPlan` makes both.
   */
  oneSphereLast?: boolean;
  route: string[];
  wanted: readonly AbilityId[];
  spBonus: number;
  /** The chapter the last weapon must be finished by (a start in a later chapter finishes in it). */
  finishBy?: number;
  /** The first chapter work can be done in (by default 2: the allies who add SP join then). */
  startChapter?: number;
  /**
   * Where the plan starts, when not at the beginning: a weapon of the route, held as it is when
   * built up into (its base stats, +0, its own SP and abilities), in this chapter. The plan then
   * spends only what the story pays from that chapter on.
   */
  start?: Start;
}

export interface Start {
  chapter: number;
  weaponId: string;
  /** The weapon as held, where it is not as built up into (+0, base stats, its own SP). */
  level?: number;
  /** Stats that differ from the weapon's base (each at most its maximum). */
  stats?: Partial<Stats>;
  /** SP held; by default the base SP and what the levels gave. */
  sp?: number;
  /** Every ability the weapon holds (by default its own). */
  abilities?: AbilityId[];
}

/** The weapon held at `start`: as built up into, then as the start says. */
export function startState(start: Start, spBonus: number): WeaponState {
  const w = getWeapon(start.weaponId);
  const fresh = freshState(w);
  const level = start.level ?? 0;
  const stats = { ...fresh.stats, ...start.stats };
  for (const k of STAT_KEYS)
    if (stats[k] > w.maxStats[k])
      throw new Error(`${w.id}: ${k} ${stats[k]} is over its maximum ${w.maxStats[k]}`);
  return {
    ...fresh,
    level,
    stats,
    sp: start.sp ?? fresh.sp + level * (w.spPerLevel + allyBonus(w, spBonus)),
    abilities: start.abilities ? [...start.abilities] : fresh.abilities,
  };
}

/** The chapter a plan finishes by: `finishBy` (7), or the start's chapter when that is later (8). */
export const finishByOf = (opts: BuildOptions) =>
  Math.max(opts.finishBy ?? 7, opts.start?.chapter ?? 0);

/** One stage of work, with the chapter it is done in. */
export interface Step extends Stage {
  chapter: number;
  abs: number;
  gilda: number;
}

export interface BuildResult {
  rule: Rule;
  /** The way of levelling the plan was built with. */
  levelling: Levelling;
  /** Every sphere synthed, by chapter. */
  sphereUses: SphereUse[];
  /** Side weapons made ahead in a chapter for a sphere synthed later (each one used). */
  prepares: Prepared[];
  /** Side weapons made ahead and never used (their ABS spent for nothing). */
  unusedPrepares: number;
  /** Built with each chapter costing at least the one before (`BuildOptions.rising`). */
  rising: boolean;
  spheres: SphereMode;
  /** Rule C: the share of each chapter's ABS pay the plan may spend. */
  level?: number;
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
  /** How the first weapon is had; undefined: held at the start. */
  acquire?: Acquire;
  start: Start;
  /**
   * ABS and gilda spent in the last chapter beyond what the story has paid by its end: grinding,
   * allowed there only when the plan cannot finish otherwise.
   */
  grind: { abs: number; gilda: number };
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
        // Items for Attack alone are kept for the last weapon.
        !t.recipe.stages.some((s) =>
          s.synths.some((u) => u.kind === "item" && u.name === ATTACK_ITEM),
        ) &&
        // A stat sphere brings no ability; an ability comes only from its own side weapon. (Tried on
        // Island King, 2026-12-09: any side weapon with wanted abilities, such as Poison Wrench,
        // A 42,488 → 44,192 ABS. Battle Wrench, once left out, is in: C 44,104 → 43,808.)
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

/**
 * Pay of each chapter (index = chapter) from `startChapter` on. Started in chapter 2, chapter 2's
 * includes chapter 1's (nothing is done in it); started later, a chapter pays only its own.
 */
function chapterPay(startChapter: number) {
  return storyTotals.abs.map((total, c) =>
    c < startChapter ? 0 : c === startChapter && c <= 2 ? total : total - storyTotals.abs[c - 1],
  );
}

/** What the story has paid before a plan starting in `chapter` (none when it starts in 2). */
const paidBefore = (chapter: number) =>
  chapter <= 2
    ? { abs: 0, gilda: 0 }
    : { abs: storyTotals.abs[chapter - 1], gilda: storyTotals.gilda[chapter - 1] };

/** A sphere from the builder's catalogue (`Catalogue.spheres` index) in a chapter. */
export interface SphereUse {
  chapter: number;
  option: number;
}

/** A side weapon made ahead in `chapter`: its recipe as made, without what its last stage takes. */
export interface Prepared extends SphereUse {
  recipe: Recipe;
}

interface Pick {
  use: SynthUse;
  sp: number;
  abs: number;
  gilda: number;
  gains: Partial<Stats>;
  /** Durability added. */
  du?: number;
  abilities: AbilityId[];
  sphere: boolean;
  /** A sphere's side weapon. */
  weaponId?: string;
  label: string;
  /** A sphere's catalogue index. */
  option?: number;
  /** A sphere whose side weapon was made in an earlier chapter (`prepares`). */
  prepared?: boolean;
}

/**
 * Builds the plan under `rule`, with the share `level` for C (see `BuildResult.level`). With
 * `grind`, the last chapter may spend any ABS and gilda (grinding) to finish.
 */
export async function buildWith(
  needs: Needs,
  cat: Catalogue,
  opts: BuildOptions,
  rule: Rule,
  level?: number,
  grind = false,
): Promise<BuildResult> {
  const finishBy = finishByOf(opts);
  const route = needs.route;
  const last = route.length - 1;
  const startAt = opts.start ? route.indexOf(opts.start.weaponId) : 0;
  if (startAt < 0) throw new Error(`${opts.start!.weaponId} is not on the route`);
  // Held at the start, or bought (the first weapon, when the plan starts at the beginning).
  const acquire = opts.start
    ? undefined
    : acquisitionOptions(route[0])
        .filter((a) => a.kind !== "have")
        .sort(
          (a, b) => acquireChapter(a) - acquireChapter(b) || acquireGilda(a) - acquireGilda(b),
        )[0]!;
  const startChapter =
    opts.start?.chapter ?? Math.max(opts.startChapter ?? 2, acquireChapter(acquire!));
  const caps = usefulCaps(needs);
  const due = rule === "A" ? dueChapters(needs, startChapter, startAt) : undefined;
  const pay = chapterPay(startChapter);
  const before = paidBefore(startChapter);

  const initial = opts.start
    ? startState(opts.start, opts.spBonus)
    : freshState(getWeapon(route[startAt]));
  let state = initial;
  let at = startAt;
  let gildaSpent = acquireGilda(acquire);
  const spent = Array.from({ length: 9 }, () => ({ abs: 0, gilda: 0 }));
  spent[startChapter].gilda += acquireGilda(acquire);
  const steps: Step[] = [];
  const optionOf = new Map(cat.spheres.map((o, i) => [o, i]));
  /** Side weapons made ahead (by catalogue index) and not used yet. */
  const pool = new Map<number, number>();
  const sphereUses: SphereUse[] = [];
  const prepares: Prepared[] = [];
  /** The first plan's spheres still to make ahead. */
  const pending = (opts.prepareAhead ?? []).map((u) => ({ ...u, done: false }));
  const ends: BuildResult["ends"] = [];
  /**
   * The kinds of side weapon used so far. True Battle Wrench (from Battle Wrench +3) is the
   * standard shell and never a new kind.
   */
  const kinds = new Set<string>([SHELL]);
  const targets = opts.levelTargets ?? route.map(() => LEVEL_CAP);
  const bankCaps = bankLevels(route, opts.spBonus);
  /** What a pick's side weapon costs on top, as a new kind (`clean` only). */
  const newKind = (p: Pick) =>
    opts.spheres === "clean" &&
    p.weaponId &&
    !kinds.has(p.weaponId) &&
    // An ability weapon bringing an ability the weapon lacks is no new kind.
    !p.abilities.some((a) => !state.abilities.includes(a))
      ? NEW_KIND
      : 0;
  let finished: number | undefined;

  /** The last weapon's durability goal: its maximum (99 on the final weapons). */
  const duGoal = getWeapon(route[last]).maxDu;
  const done = () =>
    at === last &&
    STAT_KEYS.every((k) => state.stats[k] >= needs.target[k]) &&
    state.du >= duGoal &&
    opts.wanted.every((a) => state.abilities.includes(a));

  // Abilities the route brings itself need no sphere; one that comes later is not placed before
  // the last weapon bringing its opposite.
  // From a later start only the weapons from the start on count: the start weapon holds its own.
  const byRoute = new Set(
    needs.abilities
      .filter((a) => a.broughtBy && route.indexOf(a.broughtBy) >= startAt)
      .map((a) => a.ability),
  );
  const sphereFrom = new Map(
    needs.abilities.map((a) => [a.ability, a.sphereFrom ? route.indexOf(a.sphereFrom) : 0]),
  );

  for (let c = startChapter; c <= finishBy && finished === undefined; c++) {
    const grinding = grind && c === finishBy;
    // Grinding in the last chapter pays for any number of spheres a step: the level caps leave a
    // late start too little SP otherwise.
    const stepCap = () => (grinding ? Infinity : sphereCap(c));
    // Never more than the story has paid by the end of the chapter (no grinding), but in the last
    // chapter when the plan cannot finish otherwise.
    const unspent = storyTotals.abs[c] - before.abs - spent.reduce((n, x) => n + x.abs, 0);
    let absLeft = grinding
      ? Infinity
      : Math.min(
          unspent,
          // A: never more than the chapter pays itself.
          rule === "C" ? level! * pay[c] : pay[c],
        );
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
    const gildaLeft = () =>
      grinding ? Infinity : storyTotals.gilda[c] - before.gilda - gildaSpent;
    const weapon = () => getWeapon(route[at]);
    const stdCap = () => (at === last ? LAST_LEVEL_CAP : LEVEL_CAP);
    /** SP held now is short of the next requirement at an item's 2 points per SP. */
    const spShortNow = () => {
      const s = shortfall();
      return !!s && state.sp * POINTS_PER_SP < statSum(s);
    };
    const levelCap = (): number => {
      if (at === last) return LAST_LEVEL_CAP;
      switch (opts.levelling) {
        case "bank":
          return Math.max(LEVEL_CAP, bankCaps[at]);
        case "lookahead":
          return spShortNow() ? Math.max(LEVEL_CAP, targets[at]) : targets[at];
        case "pass":
          return spShortNow() ? LEVEL_CAP : state.level;
        case "pass-unneeded":
          return spShortNow() || routeScarce() ? LEVEL_CAP : state.level;
        default:
          return LEVEL_CAP;
      }
    };
    // The next build-up's requirement guides the work whether or not its kills are met yet.
    // On the last weapon, the goal.
    const nextReq = () =>
      at < last ? buildUpRequirements(getWeapon(route[at + 1])) : needs.target;

    /** The floor the rule sets the weapon now (undefined: none; the last chapter has the goal). */
    const floor = (): Stats | undefined => {
      if (c >= finishBy || rule !== "A") return undefined;
      const f = chapterFloor(c);
      return Object.fromEntries(
        STAT_KEYS.map((k) => [
          k,
          Math.min(Math.floor(f * needs.target[k]), weapon().maxStats[k], caps[at][k]),
        ]),
      ) as Stats;
    };
    const floorMet = () => {
      const f = floor();
      return !f || STAT_KEYS.every((k) => state.stats[k] >= f[k]);
    };
    const short = (target: Stats | undefined) => {
      if (!target) return undefined;
      const out = Object.fromEntries(
        STAT_KEYS.map((k) => [k, Math.max(0, target[k] - state.stats[k])]),
      ) as Stats;
      return STAT_KEYS.some((k) => out[k] > 0) ? out : undefined;
    };
    /** What the next build-up (on the last weapon, the goal) still needs (undefined: nothing). */
    const shortfall = () => short(nextReq());
    /** A build-up whose kills are met and which the weapon is not ready for yet. */
    /** The next build-up can happen in this chapter: its kills are met (and, under A, it is due). */
    const buildUpOpen = () =>
      at < last && killChapter(route[at + 1]) <= c && (!due || due[at + 1] <= c);
    const buildUpPending = () =>
      buildUpOpen() &&
      !canBuildUp(
        state,
        weapon(),
        getWeapon(route[at + 1]),
        new Set(getWeapon(route[at + 1]).requiresKills),
      );
    /**
     * Useful points `gains` adds now: while the weapon is short of the next build-up, only what it
     * still needs; then what the rule's floor still asks; otherwise whatever survives to the goal.
     */
    const value = (gains: Partial<Stats>) => {
      const want = shortfall() ?? short(floor());
      let v = 0;
      for (const k of STAT_KEYS) {
        const g = gains[k] ?? 0;
        if (g <= 0) continue;
        v += want ? Math.min(g, want[k]) : Math.min(g, Math.max(0, caps[at][k] - state.stats[k]));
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
        Math.max(0, stdCap() - state.level) * (w.spPerLevel + allyBonus(w, opts.spBonus));
      return (
        (state.sp + more - using) * POINTS_PER_SP < statSum(short) - value(gainsOf.get(using) ?? {})
      );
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
      return sp * POINTS_PER_SP < missing;
    };
    const scoreOf = (p: Pick) =>
      value(p.gains) /
      (p.abs +
        p.gilda * lambda +
        p.sp * spPrice() * (spScarce() || routeScarce() ? SCARCE_SP : 1) +
        newKind(p));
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
    /** A point beyond the requirement: worth more the earlier the chapter (a bonus, not a cost). */
    const roomPrice = () =>
      POINT_PRICE * (1 + EARLY_ROOM * Math.max(0, (finishBy - c) / Math.max(1, finishBy - 2)));
    /** Points `gains` adds toward what survives to the goal (whatever the next requirement). */
    const roomValue = (gains: Partial<Stats>) =>
      STAT_KEYS.reduce(
        (n, k) =>
          n + Math.min(Math.max(0, gains[k] ?? 0), Math.max(0, caps[at][k] - state.stats[k])),
        0,
      );
    /**
     * A side weapon is filled past what the weapon needs now with points that last to the goal:
     * items in a sphere cost only gilda. Tried on Island King: the weight makes no difference.
     */
    const FILL_ROOM = 0.01;
    const fill = (o: SphereOption, gildaFor: number) => {
      const side = getWeapon(o.aux.weaponId);
      const pool = items().filter((it) => it.name !== ATTACK_ITEM);
      let aux = o.aux;
      let gilda = 0;
      const counts = new Map<string, number>();
      for (let n = aux.sp; n > 0; n--) {
        const base = value(passes(aux)) + FILL_ROOM * roomValue(passes(aux));
        let best: ItemDate | undefined;
        let bestGain = 1e-9;
        let bestAux = aux;
        for (const it of pool) {
          if (gilda + it.price > gildaFor) continue;
          const next = synth(aux, side, it.gains, 1);
          const gain = value(passes(next)) + FILL_ROOM * roomValue(passes(next)) - base;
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
    /**
     * A sphere for stats: one bringing no ability, or in `clean` also an ability weapon (its
     * abilities are wanted ones), so that a kind already made can be made again.
     */
    const statSphere = (o: SphereOption) => !o.aux.abilities.length || opts.spheres === "clean";
    const spherePick = (o: SphereOption): Pick => {
      const option = optionOf.get(o)!;
      const madeAhead = (pool.get(option) ?? 0) > 0;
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
        abs: madeAhead ? 0 : o.template.abs,
        gilda: (madeAhead ? 0 : o.template.gilda) + filled.gilda,
        option,
        prepared: madeAhead,
        gains: sphere.gains,
        du: sphere.du,
        abilities: o.aux.level >= 5 ? [...o.aux.abilities] : [],
        sphere: true,
        weaponId: o.template.weaponId,
        label: `${getWeapon(o.template.weaponId).name} +${o.aux.level}`,
      };
    };
    /** Durability the last weapon still lacks. */
    const duShort = () => Math.max(0, duGoal - state.du);
    const itemPick = (it: ItemDate & { du?: number }, count = 1): Pick => ({
      use: { kind: "item", name: it.name, count },
      sp: count,
      abs: 0,
      gilda: it.price * count,
      gains: Object.fromEntries(STAT_KEYS.map((k) => [k, (it.gains[k] ?? 0) * count])),
      du: (it.du ?? 0) * count,
      abilities: [],
      sphere: false,
      label: it.name,
    });
    const fits = (p: Pick) =>
      p.sp <= state.sp &&
      p.abs <= absLeft + 1e-9 &&
      p.gilda <= gildaLeft() &&
      (!p.sphere || spheresInStep < stepCap());

    const apply = (p: Pick) => {
      const s = open();
      const w = weapon();
      state = synth(state, w, { ...p.gains, du: p.du ?? 0 }, p.sp, p.abilities);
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
      if (p.weaponId) kinds.add(p.weaponId);
      if (p.option !== undefined) {
        sphereUses.push({ chapter: c, option: p.option });
        if (p.prepared) pool.set(p.option, pool.get(p.option)! - 1);
      }
    };
    /** One level, within the cap (`force`: the usual cap, whatever the way of levelling). */
    const levelOnce = (force = false, capTo?: number) => {
      const w = weapon();
      if (state.level >= (capTo ?? (force ? stdCap() : levelCap()))) return false;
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
    /** Builds up when ready. */
    const tryBuildUp = () => {
      if (!buildUpOpen()) return false;
      const target = getWeapon(route[at + 1]);
      if (!canBuildUp(state, weapon(), target, new Set(target.requiresKills))) return false;
      // Levels before a build-up are the cheapest SP there is, and SP carries over: while SP is
      // short for the route, level to the cap first as far as the chapter's budget allows.
      if (opts.levelling === "lookahead" && state.level < targets[at] && levelOnce()) return true;
      if (routeScarce() && levelOnce()) return true;
      open();
      close();
      state = buildUp(state, target);
      at++;
      spheresInStep = 0;
      return true;
    };

    const items = () =>
      cat.items.filter((it) => it.chapter <= c && (it.name !== ATTACK_ITEM || at === last));
    /**
     * Items synthed straight onto the weapon: any on the last weapon; on a weapon before it only
     * to close a stat at most `LOOSE_POINTS` short of the next build-up's requirement (an item
     * passes 2 points for an SP; a sphere far more).
     */
    const looseItems = () => {
      if (at === last) return items();
      const short = shortfall();
      if (!short) return [];
      return items().filter((it) =>
        STAT_KEYS.every((k) => !it.gains[k] || (short[k] > 0 && short[k] <= LOOSE_POINTS)),
      );
    };
    const bestItem = () => {
      let best: Pick | undefined;
      let score = 0;
      for (const it of looseItems()) {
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

    /** The least SP the ability's sphere or coin takes (made by chapter `c`). */
    const abilitySp = (a: AbilityId) => {
      const src = ABILITY_SOURCES[a]!;
      const coinName = src.coin ?? (startChapter >= 8 ? coinFor(a)?.name : undefined);
      const coin = coinName ? synthSourceByName.get(coinName) : undefined;
      if (coin && (coin.fromChapter ?? 99) <= c && coin.price !== undefined) return 1;
      const sp = cat.spheres
        .filter((o) => o.template.weaponId === src.sphere && o.made <= c && o.aux.level >= 5)
        .map((o) => o.aux.level);
      return sp.length ? Math.min(...sp) : 0;
    };

    /** Every sphere and coin that can bring the ability now (spheres made for the weapon now). */
    const abilityPicks = (a: AbilityId): Pick[] => {
      const src = ABILITY_SOURCES[a]!;
      const out = cat.spheres
        .filter((o) => o.template.weaponId === src.sphere && o.made <= c)
        .map(spherePick)
        .filter((p) => p.abilities.includes(a) && p.gilda <= gildaLeft());
      const coinName = src.coin ?? (startChapter >= 8 ? coinFor(a)?.name : undefined);
      const coin = coinName ? synthSourceByName.get(coinName) : undefined;
      if (coin && (coin.fromChapter ?? 99) <= c && coin.price !== undefined)
        out.push({
          use: { kind: "item", name: coin.name, count: 1 },
          sp: 1,
          abs: 0,
          gilda: coin.price,
          gains: {},
          abilities: [a],
          sphere: false,
          label: coin.name,
        });
      return out;
    };

    /** The ability's sphere (or coin) that can go in now, if any. */
    const abilityPick = (a: AbilityId): Pick | undefined => {
      const src = ABILITY_SOURCES[a]!;
      const spheres = cat.spheres
        .filter((o) => o.template.weaponId === src.sphere && o.made <= c)
        .map(spherePick)
        .filter((p) => p.abilities.includes(a) && fits(p))
        .sort((x, y) => scoreOf(y) - scoreOf(x) || costOf(x) - costOf(y));
      const sphere = spheres[0];
      // A plan started in chapter 8 may buy any coin on sale then; otherwise only the coins sold
      // before chapter 8 that stand in for a sphere (`ABILITY_SOURCES`).
      const coinName = src.coin ?? (startChapter >= 8 ? coinFor(a)?.name : undefined);
      const coinItem = coinName ? synthSourceByName.get(coinName) : undefined;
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

    /**
     * The step's stat work in one small solve: how far to level, how many of each item and which
     * spheres, for the most useful points (as `value` counts them) within the chapter's ABS, the
     * gilda left and the step's spheres, then the least cost (SP priced as the greedy prices it).
     * Applied in the order the simulator takes them: levels, then spheres, then items. False when
     * it finds nothing worth doing.
     */
    const solveStep = async () => {
      const want = shortfall() ?? short(floor());
      const target = Object.fromEntries(
        STAT_KEYS.map((k) => [k, want ? want[k] : Math.max(0, caps[at][k] - state.stats[k])]),
      ) as Stats;
      // With the next requirement still to meet: the points beyond it that last to the goal, at a
      // price (a sphere filled past the requirement is worth its fill).
      const room = Object.fromEntries(
        STAT_KEYS.map((k) => [
          k,
          shortfall() ? Math.max(0, caps[at][k] - state.stats[k] - target[k]) : 0,
        ]),
      ) as Stats;
      // The abilities due and the spheres and coins that can bring them now.
      const dueNow = opts.solveAbilities
        ? abilitiesDue()
            .map((a) => ({ a, picks: abilityPicks(a) }))
            .filter((d) => d.picks.length)
        : [];
      if (statSum(target) <= 0 && !dueNow.length) return false;
      const w = weapon();
      // Levels: the ABS, SP and Attack of each level the weapon could reach in this step.
      const levels: { level: number; abs: number; sp: number; at: number }[] = [
        { level: state.level, abs: 0, sp: 0, at: 0 },
      ];
      for (let s = state, abs = 0; s.level < levelCap();) {
        abs += absForNextLevel(w.baseAbs, s.level);
        if (abs > absLeft + 1e-9) break;
        s = levelUp(s, w, allyBonus(w, opts.spBonus));
        levels.push({
          level: s.level,
          abs,
          sp: s.sp - state.sp,
          at: s.stats.at - state.stats.at,
        });
      }
      const itemPool: (ItemDate & { du?: number })[] = [
        ...looseItems(),
        ...(at === last && duShort() > 0 ? [DU_ITEM] : []),
      ].filter((it) => it.chapter <= c && it.price <= gildaLeft());
      const sphereRoom = stepCap() - spheresInStep;
      const spheres =
        sphereRoom > 0
          ? cat.spheres
              .filter((o) => o.made <= c && statSphere(o))
              .map((o) => ({ o, p: spherePick(o) }))
              .filter(
                ({ p }) => p.abs <= absLeft + 1e-9 && p.gilda <= gildaLeft() && value(p.gains) > 0,
              )
              .sort((x, y) => scoreOf(y.p) - scoreOf(x.p))
              .slice(0, 40)
          : [];
      // SP is charged as the greedy prices it (what later levels would cost), but on the last
      // weapon with `lastSpFree`: no later weapon needs it, and the levels' ABS is in the solve.
      const sp =
        opts.lastSpFree && at === last
          ? 0
          : spPrice() * (spScarce() || routeScarce() ? SCARCE_SP : 1);
      const big = 1e5;
      const objective = new Map<string, number>();
      const rows: LpRow[] = [];
      const integers: string[] = [];
      const upper = new Map<string, number>();
      const one = new Map<string, number>();
      const spRow = new Map<string, number>();
      const absRow = new Map<string, number>();
      const gildaRow = new Map<string, number>();
      const sphereRow = new Map<string, number>();
      const statRows = new Map(STAT_KEYS.map((k) => [k, new Map<string, number>()]));
      // The last weapon's durability, to its maximum, like a requirement: levels (+1 each), items
      // and spheres bring it.
      const duRow = new Map<string, number>();
      const duNeed = at === last ? duShort() : 0;
      levels.forEach((l, i) => {
        const v = `z${i}`;
        integers.push(v);
        upper.set(v, 1);
        one.set(v, 1);
        spRow.set(v, -l.sp);
        absRow.set(v, l.abs);
        objective.set(v, l.abs);
        if (l.at) statRows.get("at")!.set(v, -l.at);
        if (duNeed && l.level > state.level) duRow.set(v, -(l.level - state.level));
      });
      itemPool.forEach((it, i) => {
        const v = `n${i}`;
        integers.push(v);
        spRow.set(v, 1);
        gildaRow.set(v, it.price);
        objective.set(v, it.price * lambda + sp);
        for (const k of STAT_KEYS) if (it.gains[k]) statRows.get(k)!.set(v, -it.gains[k]!);
        if (duNeed && it.du) duRow.set(v, -it.du);
      });
      spheres.forEach(({ p }, i) => {
        const v = `s${i}`;
        integers.push(v);
        spRow.set(v, p.sp);
        absRow.set(v, p.abs);
        gildaRow.set(v, p.gilda);
        sphereRow.set(v, 1);
        objective.set(v, p.abs + p.gilda * lambda + p.sp * sp);
        for (const k of STAT_KEYS) if (p.gains[k]) statRows.get(k)!.set(v, -p.gains[k]!);
        if (duNeed && p.du) duRow.set(v, -p.du);
        // A new kind of side weapon is charged once, however many copies (`clean`).
        if (newKind(p)) {
          const y = `y${i}`;
          integers.push(y);
          upper.set(y, 1);
          objective.set(y, newKind(p));
          rows.push({
            name: `kind${i}`,
            coeffs: new Map([
              [v, 1],
              [y, -20],
            ]),
            max: 0,
          });
        }
      });
      for (const k of STAT_KEYS) {
        if (target[k] <= 0 && room[k] <= 0) continue;
        if (target[k] > 0) {
          const v = `u_${k}`;
          upper.set(v, target[k]);
          // The next requirement (or the goal) at any cost; a floor's or the room's points at a
          // price.
          objective.set(v, shortfall() ? -big : -POINT_PRICE);
          statRows.get(k)!.set(v, 1);
        }
        if (room[k] > 0) {
          const v = `r_${k}`;
          upper.set(v, room[k]);
          objective.set(v, -roomPrice());
          statRows.get(k)!.set(v, 1);
        }
        rows.push({ name: `stat_${k}`, coeffs: statRows.get(k)!, max: 0 });
      }
      // Each ability due from one of its sources at most, placed whenever the step can afford it
      // (worth more than any stat point); its sphere's stats count with the rest.
      dueNow.forEach(({ picks }, d) => {
        const row = new Map<string, number>();
        picks.forEach((p, i) => {
          const v = `a${d}_${i}`;
          integers.push(v);
          upper.set(v, 1);
          row.set(v, 1);
          spRow.set(v, p.sp);
          absRow.set(v, p.abs);
          gildaRow.set(v, p.gilda);
          if (p.sphere) sphereRow.set(v, 1);
          objective.set(v, p.abs + p.gilda * lambda + p.sp * sp - big * 100);
          for (const k of STAT_KEYS)
            if (p.gains[k] && (target[k] > 0 || room[k] > 0)) statRows.get(k)!.set(v, -p.gains[k]!);
        });
        rows.push({ name: `ab${d}`, coeffs: row, max: 1 });
      });
      if (duNeed) {
        upper.set("u_du", duNeed);
        objective.set("u_du", -big);
        duRow.set("u_du", 1);
        rows.push({ name: "du", coeffs: duRow, max: 0 });
      }
      rows.push({ name: "one", coeffs: one, min: 1, max: 1 });
      // The SP the abilities due now take (their cheapest source each) is kept back for them: the
      // solve's levels pay for it, rather than a level of its own for each ability later.
      const reserve = opts.abilitiesFirst
        ? abilitiesDue().reduce((n, a) => n + abilitySp(a), 0)
        : 0;
      rows.push({ name: "sp", coeffs: spRow, max: state.sp - reserve });
      if (Number.isFinite(absLeft)) rows.push({ name: "abs", coeffs: absRow, max: absLeft });
      if (Number.isFinite(gildaLeft()))
        rows.push({ name: "gilda", coeffs: gildaRow, max: gildaLeft() });
      if (Number.isFinite(sphereRoom))
        rows.push({ name: "spheres", coeffs: sphereRow, max: sphereRoom });
      const sol = await solveLp(
        { objective, rows, integers, upper },
        { timeLimitSec: 5, mipGap: 0 },
      );
      if (sol.status !== "optimal" && sol.status !== "timedout") return false;
      const val = (v: string) => Math.round(sol.values.get(v) ?? 0);
      const before = statSum(state.stats) + state.level + state.abilities.length + state.du;
      // Levels first: the simulator levels a stage before its synths.
      const to = levels.find((_, i) => val(`z${i}`) === 1)?.level ?? state.level;
      while (state.level < to && levelOnce());
      // Abilities, then spheres (made again for the weapon's Attack now), then items.
      dueNow.forEach(({ a, picks }, d) => {
        const i = picks.findIndex((_, i) => val(`a${d}_${i}`) === 1);
        if (i < 0) return;
        const p = picks[i].sphere
          ? abilityPicks(a).find((q) => q.label === picks[i].label)
          : picks[i];
        if (p && fits(p)) apply(p);
      });
      // On the last weapon with `oneSphereLast`: one sphere, and the next solve fills the others
      // for what is still missing.
      let oneDone = false;
      const oneAtATime = !!opts.oneSphereLast && at === last;
      spheres.forEach(({ o }, i) => {
        for (let n = val(`s${i}`); n > 0; n--) {
          if (oneAtATime && oneDone) return;
          const p = spherePick(o);
          if (fits(p) && value(p.gains) > 0) {
            apply(p);
            oneDone = true;
          }
        }
      });
      if (oneAtATime && oneDone) return true;
      itemPool.forEach((it, i) => {
        const n = Math.min(val(`n${i}`), state.sp);
        if (n <= 0) return;
        const p = itemPick(it, n);
        if (fits(p)) apply(p);
      });
      return statSum(state.stats) + state.level + state.abilities.length + state.du > before;
    };

    for (let guard = 0; guard < 10000; guard++) {
      if (done()) {
        finished = c;
        break;
      }
      // Abilities first: the small solve keeps SP back for the abilities due, and they go in
      // before the build-up.
      const solving = !!opts.abilitiesFirst;
      if (!solving && tryBuildUp()) continue;
      // Abilities first, levelling for their SP where needed.
      let placed = false;
      for (const a of opts.solveAbilities ? [] : abilitiesDue()) {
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
      if (solving && tryBuildUp()) continue;
      // Rule A: a chapter before the last stops once its floor is met and no build-up
      // whose kills are met waits for stats.
      if (floor() && floorMet() && !buildUpPending()) break;
      if (await solveStep()) continue;
      // Nothing to synth: level for SP (and Attack), as long as the weapon still has room.
      const room =
        STAT_KEYS.some((k) => state.stats[k] < caps[at][k]) || (at === last && duShort() > 0);
      if (room && levelOnce()) continue;
      // Short of the next requirement, whatever the way of levelling's cap: level for it.
      const capped = !!opts.levelling && opts.levelling !== "usual";
      if (capped && shortfall() && levelOnce(true)) continue;
      // An ability waiting for SP: level for it.
      if (abilitiesDue().length && levelOnce(capped)) continue;
      break;
    }
    // Rising: the chapter spends at least its floor, on stats where they are worth it, otherwise
    // on levels of the weapon held (the SP is carried on).
    if (opts.rising !== false && finished === undefined && c < finishBy) {
      const want = risingFloor(spent, c, startChapter);
      // The side weapons of the first plan's later spheres, earliest used first: the same ABS,
      // spent sooner.
      for (const u of pending) {
        if (spent[c].abs >= want) break;
        const o = cat.spheres[u.option];
        if (u.done || u.chapter <= c || o.made > c) continue;
        if (o.template.abs > absLeft + 1e-9 || o.template.gilda > gildaLeft()) continue;
        u.done = true;
        pool.set(u.option, (pool.get(u.option) ?? 0) + 1);
        prepares.push({ chapter: c, option: u.option, recipe: unfilled(o.template.recipe) });
        absLeft -= o.template.abs;
        gildaSpent += o.template.gilda;
        spent[c].abs += o.template.abs;
        spent[c].gilda += o.template.gilda;
      }
      for (let guard = 0; guard < 1000 && spent[c].abs < want; guard++) {
        if (await solveStep()) continue;
        if (!levelOnce(false, LAST_LEVEL_CAP)) break;
      }
    }
    ends.push({ chapter: c, state });
  }

  // Side weapons made ahead are synthed whole in the plan's stages (the guide moves their making
  // into prepare steps, `resultToGuide`).
  const stages: Stage[] = steps.map(({ weaponId, levelTo, synths }) => ({
    weaponId,
    levelTo,
    synths,
  }));
  const sim = simulatePlan(initial, { stages }, { spBonus: opts.spBonus });
  const total = spent.reduce((n, x) => ({ abs: n.abs + x.abs, gilda: n.gilda + x.gilda }), {
    abs: 0,
    gilda: 0,
  });
  return {
    spheres: opts.spheres ?? "optimized",
    levelling: opts.levelling ?? "usual",
    sphereUses,
    // Only those used: one never synthed was ABS for nothing (and is left out of the guide).
    prepares: usedPrepares(prepares, sphereUses),
    unusedPrepares: prepares.length - usedPrepares(prepares, sphereUses).length,
    rising: opts.rising !== false,
    rule,
    level,
    steps,
    finished,
    state,
    ends,
    spent,
    errors: sim.errors,
    acquire,
    start: opts.start ?? { chapter: startChapter, weaponId: route[startAt] },
    grind: {
      abs: Math.max(0, total.abs - (storyTotals.abs[finishBy] - before.abs)),
      gilda: Math.max(0, total.gilda - (storyTotals.gilda[finishBy] - before.gilda)),
    },
  };
}

/**
 * The plan under `rule`. For C, the smallest share of each chapter's pay (to 1%) with which the
 * plan finishes by `finishBy`. A plan that cannot finish by then on what the story pays grinds in
 * the last chapter (C with all of each chapter's pay before it).
 */
export async function buildPlan(
  opts: BuildOptions,
  rule: Rule = "C",
): Promise<BuildResult & { needs: Needs }> {
  if (!opts.levelling) {
    const runs = [];
    for (const levelling of LEVELLING_TRIED)
      runs.push(await buildPlan({ ...opts, levelling }, rule));
    return bestOf(runs, opts);
  }
  if (opts.levelling === "lookahead" && !opts.levelTargets) {
    const first = await buildPlan({ ...opts, levelling: "usual", noPrepare: true }, rule);
    return buildPlan(
      { ...opts, levelTargets: levelTargets(first, opts.route, opts.spBonus) },
      rule,
    );
  }
  if (opts.makeAhead && opts.rising !== false && !opts.noPrepare && !opts.prepareAhead) {
    const plain = await buildPlan({ ...opts, noPrepare: true }, rule);
    const ahead = await buildPlan({ ...opts, prepareAhead: plain.sphereUses }, rule);
    return bestOf([plain, ahead], opts);
  }
  if (opts.abilitiesFirst !== undefined) return buildOne(opts, rule);
  // The small solve in each of its variants (tried on Island King, 2026-12-09, each the best for
  // some start): the abilities due placed before the solve, before the build-up with their SP kept
  // back, or in the solve; SP on the last weapon charged or not. The one that finishes for less.
  const variants: Partial<BuildOptions>[] = [
    { abilitiesFirst: false },
    { abilitiesFirst: true },
    { abilitiesFirst: false, solveAbilities: true },
  ]
    .flatMap((v) => [false, true].map((lastSpFree) => ({ ...v, lastSpFree })))
    .flatMap((v) => [false, true].map((oneSphereLast) => ({ ...v, oneSphereLast })));
  const runs = [];
  for (const v of variants) runs.push(await buildOne({ ...opts, ...v }, rule));
  return bestOf(runs, opts);
}

/**
 * The best of several runs: finished in time, valid, the least grinding, with `rising` a cost
 * that rises chapter by chapter (`rises`), in `clean` the fewest kinds of side weapon, then the
 * least `planScore`.
 */
function bestOf<R extends BuildResult>(runs: R[], opts: BuildOptions): R {
  const finishBy = finishByOf(opts);
  const key = (r: BuildResult) => [
    r.finished !== undefined && r.finished <= finishBy ? 0 : 1,
    r.errors.length ? 1 : 0,
    r.grind.abs + r.grind.gilda,
    opts.rising !== false && !rises(r) ? 1 : 0,
    opts.spheres === "clean" ? sideKinds(r) : 0,
    planScore(r, opts.wanted),
  ];
  const lex = (x: number[], y: number[]) => {
    const i = x.findIndex((v, n) => v !== y[n]);
    return i < 0 ? 0 : x[i] - y[i];
  };
  return [...runs].sort((a, b) => lex(key(a), key(b)))[0];
}

async function buildOne(opts: BuildOptions, rule: Rule): Promise<BuildResult & { needs: Needs }> {
  const needs = routeNeeds(opts.route, opts.wanted, {
    startChapter: opts.start?.chapter ?? opts.startChapter,
  });
  const cat = await catalogue(opts.spBonus, opts.wanted);
  const finishBy = finishByOf(opts);
  const ok = (r: BuildResult) => r.finished !== undefined && r.finished <= finishBy;
  if (rule === "A") {
    const r = await buildWith(needs, cat, opts, rule);
    return { ...(ok(r) ? r : await buildWith(needs, cat, opts, rule, undefined, true)), needs };
  }
  const top = 1;
  let lo = 0;
  let hi = 100;
  let best = await buildWith(needs, cat, opts, rule, top);
  if (!ok(best)) return { ...(await buildWith(needs, cat, opts, rule, top, true)), needs };
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    const r = await buildWith(needs, cat, opts, rule, (top * mid) / 100);
    if (ok(r)) [hi, best] = [mid, r];
    else lo = mid;
  }
  // A little more than the least share can make the weapon stronger earlier: kept when its
  // early bonus is worth more than the ABS it costs (`planScore`).
  for (const more of SHARE_STEPS) {
    if (hi + more > 100) break;
    const r = await buildWith(needs, cat, opts, rule, (top * (hi + more)) / 100);
    if (ok(r) && planScore(r, opts.wanted) < planScore(best, opts.wanted)) best = r;
  }
  return { ...best, needs };
}

/**
 * What a plan costs, less a bonus for being strong early (2026-12-09, asked for as a bonus, not a
 * penalty): `EARLY_POINT` ABS for each stat point held at the end of chapters 2 to 6, and
 * `EARLY_ABILITY` ABS for each chapter a wanted ability arrives before the last.
 */
export function planScore(r: BuildResult, wanted: readonly AbilityId[]): number {
  const abs = r.spent.reduce((n, x) => n + x.abs, 0);
  let bonus = 0;
  for (const e of r.ends) if (e.chapter <= 6) bonus += EARLY_POINT * statSum(e.state.stats);
  const last = r.ends.at(-1)?.chapter ?? 7;
  for (const a of wanted) {
    const first = r.ends.find((e) => e.state.abilities.includes(a))?.chapter;
    if (first !== undefined) bonus += EARLY_ABILITY * Math.max(0, last - first);
  }
  return abs - bonus;
}

/** The kinds of side weapon a plan's spheres are made from. */
export function sideKinds(r: BuildResult): number {
  const ids = new Set<string>();
  for (const s of r.steps)
    for (const u of s.synths) if (u.kind === "sphere") ids.add(u.recipe.stages.at(-1)!.weaponId);
  return ids.size;
}

/** A plan's name in reports and ids: its rule, and `clean` for that sphere mode. */
export const planName = (r: { rule: Rule; spheres: SphereMode }, sep = " ") =>
  [r.rule, ...(r.spheres === "clean" ? ["clean"] : [])].join(sep);

export const statSum = (s: Stats) => STAT_KEYS.reduce((n, k: StatKey) => n + s[k], 0);

/** SP a level of `id` gives. */
const spPerLevelOf = (id: string, spBonus: number) => {
  const w = getWeapon(id);
  return w.spPerLevel + allyBonus(w, spBonus);
};
/** ABS a SP costs on `id` levelling from `level`. */
const spPriceAt = (id: string, level: number, spBonus: number) =>
  absForNextLevel(getWeapon(id).baseAbs, level) / spPerLevelOf(id, spBonus);

/**
 * `bank`: the highest level of each route weapon whose every SP costs no more than the last
 * weapon's SP at `LEVEL_CAP`.
 */
export function bankLevels(route: string[], spBonus: number): number[] {
  const ref = spPriceAt(route.at(-1)!, LEVEL_CAP, spBonus);
  return route.map((id) => {
    let l = 0;
    while (l < LAST_LEVEL_CAP && spPriceAt(id, l, spBonus) <= ref) l++;
    return l;
  });
}

/**
 * `lookahead`: the SP a plan's levels gave, on the cheapest levels of the route instead (each
 * weapon's levels get dearer, so the cheapest next level each time).
 */
export function levelTargets(r: BuildResult, route: string[], spBonus: number): number[] {
  const reached = new Map<string, number>();
  for (const s of r.steps)
    reached.set(s.weaponId, Math.max(reached.get(s.weaponId) ?? 0, s.levelTo ?? 0));
  let sp = route.reduce((n, id) => n + (reached.get(id) ?? 0) * spPerLevelOf(id, spBonus), 0);
  const out = route.map(() => 0);
  while (sp > 0) {
    let best = -1;
    for (let j = 0; j < route.length; j++)
      if (
        out[j] < LAST_LEVEL_CAP &&
        (best < 0 ||
          spPriceAt(route[j], out[j], spBonus) < spPriceAt(route[best], out[best], spBonus))
      )
        best = j;
    if (best < 0) break;
    out[best]++;
    sp -= spPerLevelOf(route[best], spBonus);
  }
  return out;
}

/**
 * `rising`: the least ABS chapter `c` spends: what the chapter before spent; chapter 6, a short
 * chapter just before 7, at least chapter 4's and three quarters of chapter 5's.
 */
export function risingFloor(spent: { abs: number }[], c: number, startChapter: number): number {
  if (c <= startChapter) return 0;
  if (c === 6) return Math.max(spent[4]?.abs ?? 0, 0.75 * (spent[5]?.abs ?? 0));
  if (c === 7) return Math.max(spent[5]?.abs ?? 0, spent[6]?.abs ?? 0);
  return spent[c - 1]?.abs ?? 0;
}

/** Every chapter of the plan, but its first, spends at least its `risingFloor`. */
export function rises(r: BuildResult): boolean {
  const first = r.ends[0]?.chapter ?? 2;
  return r.ends.every(
    ({ chapter: c }) => c === first || r.spent[c].abs + 1 >= risingFloor(r.spent, c, first),
  );
}

/** Each sphere made ahead that a later sphere use took (in order, one use each). */
function usedPrepares(prepares: Prepared[], uses: SphereUse[]) {
  const left = [...uses];
  const out: Prepared[] = [];
  for (const p of prepares) {
    const i = left.findIndex((u) => u.option === p.option && u.chapter > p.chapter);
    if (i < 0) continue;
    left.splice(i, 1);
    out.push(p);
  }
  return out;
}
