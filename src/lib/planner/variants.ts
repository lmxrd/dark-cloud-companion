// The planner's variants: each a set of rules and defaults, chosen at the top of the planner
// (`planWeapon`). A target and a variant are enough for a solid plan; every other option of
// `PlanWeaponOptions` overrides the variant's default. (A plan written by hand, as JungleJim's, has
// a variant of its own in the app, but no rules: the planner never makes it.)
import * as z from "zod/mini";
import type { AbilityId } from "@/lib/weapons/schemas";
import type { ItemSet } from "./inputs/candidates";

export const Variant = z.enum(["balanced", "gilda-max"]);
export type Variant = z.infer<typeof Variant>;
export const VARIANTS: readonly Variant[] = Variant.options;

/**
 * How each step's small solve is set up (`BuildOptions`): one way per variant, no runs of several
 * kept the best of (asked for 2026-12-11: a plan is the one way its rules give).
 */
export interface SolveSetup {
  /** The abilities due go in before a build-up, the solve keeping their SP back. */
  abilitiesFirst: boolean;
  /** The abilities due are chosen in the solve with the stat work. */
  solveAbilities: boolean;
  /** SP on the last weapon is not charged for. */
  lastSpFree: boolean;
  /** On the last weapon, one sphere per solve, the next filled for what is still missing. */
  oneSphereLast: boolean;
}

export interface VariantRules {
  /** The first chapter work is done in, and the chapter the target is finished by. */
  fromChapter: number;
  toChapter: number;
  /** The bought items a plan may synth. */
  items: ItemSet[];
  /**
   * The weapon held at the end of each chapter but the last has at least this share of its own
   * maximum stats (`BuildOptions.floor`; 0: none).
   */
  floor: number;
  /**
   * The route schedule and the Attack goal (`BuildOptions.schedule`): the weapon held at the end
   * of each chapter but the last is strong enough for the next chapter's first floor (nothing in
   * a plan of one chapter).
   */
  schedule: boolean;
  /** With no route given, every chain to the target is planned and the least ABS kept. */
  searchRoutes: boolean;
  /** A later start with no start weapon chooses it (`startChains`). */
  chooseStart: boolean;
  /**
   * Gilda costs nothing (only a tie-break). A plan of one chapter grinds its ABS from the start;
   * one over several chapters spends what the story pays, as a Balanced plan does.
   */
  gildaFree: boolean;
  /**
   * Plans are chosen by the least ABS, then the least effort, not the least ABS less a bonus for
   * a weapon strong early (`BuildOptions.leastAbs`).
   */
  leastAbs: boolean;
  /** Abilities on the target, and the support ally's SP bonus per level. */
  abilities: AbilityId[];
  spBonus: number;
  solve: SolveSetup;
}

/**
 * The abilities a finished weapon carries by default: the ones a playthrough wants on every
 * weapon (the built-in plans' too, `src/lib/plans/builtin-config.ts`).
 */
export const DEFAULT_ABILITIES: AbilityId[] = [
  "poison",
  "stop",
  "abs-up",
  "steal",
  "wealth",
  "dark",
  "durable",
  "absorb",
];

/**
 * The held weapon's floor in a Balanced plan: a third of its maximum at the end of each chapter but
 * the last. Measured over the ten targets against none, 1/4 and 1/2 (December 2026): 5% more ABS,
 * 7% more gilda and 29% more earning effort than none, for a weapon 44% stronger at the end of
 * chapter 2, 84% at chapter 3 and 56% at chapter 4 (1/4: dearer in ABS and weaker in chapter 4;
 * 1/2: 15% more ABS for little more strength). Measured again with the route schedule
 * (2026-12-11), against none: none cost 40,000 ABS more over the ten plans (Five-Star Armlet
 * 64,696 → 110,280; six of the ten a little cheaper), ground four times as much before chapter 7,
 * left the weapon held at a fifth of its maximum in its weakest stat on average against a third,
 * and fitted 26% of the sets of plans to the story against 31%: it spreads the work over the
 * chapters that pay for it.
 */
export const BALANCED_FLOOR = 1 / 3;

/**
 * The step solve's setup: abilities placed in the solve, every sphere of a solve filled at once,
 * SP charged on the last weapon. Of the setups tried (2026-12-11) no one was best everywhere; one
 * sphere at a time on the last weapon won most often over the ten Balanced plans but made Island
 * King from Sword of Zeus in chapter 7 six times dearer (300,464 against 49,296 ABS).
 */
export const SOLVE_SETUP: SolveSetup = {
  abilitiesFirst: false,
  solveAbilities: false,
  lastSpFree: true,
  oneSphereLast: false,
};

/**
 * Gilda max's step solve: the abilities due placed before a build-up and in the solve, SP on the
 * last weapon not charged for. Measured over the eleven Gilda max plans (2026-12-11), all sixteen
 * setups: 103,923 ABS against 138,439 with Balanced's (25% less), the least of all; charging no
 * SP on the last weapon did most of it (Legend 13,488 → 8,688). Tried then too, against these
 * defaults: no level cap 1% more ABS, no ally 9% more, no abilities 3% less.
 */
export const GILDA_MAX_SOLVE: SolveSetup = {
  abilitiesFirst: true,
  solveAbilities: true,
  lastSpFree: true,
  oneSphereLast: false,
};

export const VARIANT_RULES: Record<Variant, VariantRules> = {
  /**
   * Follows the story: chapter 2 to 7, each chapter spending what the story has paid, the weapon
   * held strong enough for the next chapter's first floor, everyday items.
   */
  balanced: {
    fromChapter: 2,
    toChapter: 7,
    items: ["everyday"],
    floor: BALANCED_FLOOR,
    schedule: true,
    searchRoutes: false,
    chooseStart: true,
    gildaFree: false,
    leastAbs: false,
    abilities: DEFAULT_ABILITIES,
    spBonus: 1,
    solve: SOLVE_SETUP,
  },
  /**
   * The least ABS when money is no object, then the least effort, gilda only a tie-break: every
   * item sold (the best of them by each chapter), every route planned and the best kept. By
   * default in chapter 8, where the coins and the gems are sold, the ABS ground; over several
   * chapters (`fromChapter`, `toChapter`) each chapter spends what the story pays and ends with a
   * weapon strong enough for the next chapter's first floor, as in a Balanced plan (asked
   * 2026-12-11).
   */
  "gilda-max": {
    fromChapter: 8,
    toChapter: 8,
    items: ["all"],
    floor: 0,
    schedule: true,
    searchRoutes: true,
    chooseStart: false,
    gildaFree: true,
    leastAbs: true,
    abilities: DEFAULT_ABILITIES,
    spBonus: 1,
    solve: GILDA_MAX_SOLVE,
  },
};
