// The planner's variants: each a set of rules and defaults, chosen at the top of the planner
// (`planWeapon`). A target and a variant are enough for a solid plan; every other option of
// `PlanWeaponOptions` overrides the variant's default. (A plan written by hand, as JungleJim's, has
// a variant of its own in the app, but no rules: the planner never makes it.)
import type { AbilityId } from "@/lib/schemas";
import type { ItemSet } from "./candidates";

export const VARIANTS = ["balanced", "gilda-max"] as const;
export type Variant = (typeof VARIANTS)[number];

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
   * of each chapter but the last is strong enough for the next chapter's first floor.
   */
  schedule: boolean;
  /** With no route given, every chain to the target is planned and the least ABS kept. */
  searchRoutes: boolean;
  /** A later start with no start weapon chooses it (`startChains`). */
  chooseStart: boolean;
  /** Gilda costs nothing (only a tie-break), and the plan's ABS is ground from the start. */
  gildaFree: boolean;
  /** Abilities on the target, and the support ally's SP bonus per level. */
  abilities: AbilityId[];
  spBonus: number;
  solve: SolveSetup;
}

/**
 * The abilities a finished weapon carries by default: the ones a playthrough wants on every
 * weapon (the built-in plans' too, `plans.config.ts`).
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
  solveAbilities: true,
  lastSpFree: false,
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
    abilities: DEFAULT_ABILITIES,
    spBonus: 1,
    solve: SOLVE_SETUP,
  },
  /**
   * The least ABS when money is no object: in chapter 8, where the coins and the gems are sold,
   * gilda only a tie-break and the ABS ground, every route planned and the least ABS kept.
   */
  "gilda-max": {
    fromChapter: 8,
    toChapter: 8,
    items: ["crystals", "gems"],
    floor: 0,
    schedule: false,
    searchRoutes: true,
    chooseStart: false,
    gildaFree: true,
    abilities: DEFAULT_ABILITIES,
    spBonus: 1,
    solve: SOLVE_SETUP,
  },
};
