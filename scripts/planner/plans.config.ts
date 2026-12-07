// The predefined plans: what `pnpm plans` generates into data/generated/plans/ (see
// scripts/planner/predefined.ts; builds only assemble the files, integrations/plans.ts). One built-in guide is generated per
// target × variant — this is the file to edit.
//
//   targets    Weapon ids to plan for; the entry "finals" expands to every final-tier weapon
//              and can be mixed with explicit ids.
//   objective  abs | gilda | steps — what the optimiser minimises.
//   flow       how stages are placed on the story; ABS comes from clearing each section once.
//              progression = like the weapon guide: each stage in the earliest chapter whose items,
//              spheres, ABS and gilda (plus grindShare more) allow it, weapons on the way levelled to
//              at most levelCap (the last to finalLevelCap), abilities from spheres along the way
//              (delayCost: ABS a chapter's delay per stage is worth). story = optimise the whole
//              build first, then wait for the story's ABS.
//   itemPool   cheap = the everyday +2 items (default: Conda's Goods, Antidote Drink and, for Attack,
//              Power Crystal), crystals = plus the crystals, all = anything sold.
//   route      a fixed build-up route (first weapon … target) instead of the cheapest found; on a
//              group, for all its variants.
//   goal       max = maxed stats, reach = just get the weapon.
//   abilities  carried by the finished weapon, added where the chain doesn't provide them; set to
//              [] for none.
//   abilitySource  spheres = from +5 spheres of side weapons that carry them (the weapon guide's
//              recipes), coins only where none fits; cheapest = a bought coin whenever it costs
//              less (in ABS, nearly always once coins are sold). Spheda coins are a last resort.
//   maxChapter shops/items/enemy kills available up to this chapter; spBonus is the support bonus.
//
// Group settings apply to all its variants; variant settings win. Each plan's config key is
// <targetId>/<variantId> (pnpm plans takes it). The guide's own id is <targetId>-<content hash>,
// given when it is first generated and kept when it is re-generated (see plan-files.ts).
import type { PlansConfigInput } from "./plans-config.ts";

/**
 * Every Balanced plan: a stat floor rising along the chain (30% → 80%), finished by chapter 7 (where
 * every final weapon's last build-up unlocks), up to 150 s a part: twice that gave no better plans
 * for half as much time again (docs/planning.md, "The time limit of a part").
 */
const BALANCED = { risingFloor: true, finishBy: 7, timeLimitSec: 150 } as const;

/**
 * Every Earliest plan, as strong as possible as early as possible: on its weapon's route, every
 * step when it unlocks, every weapon at its maximum before the next build-up (as far as the next
 * one holds the stats), grinding as much ABS and gilda as it takes.
 */
const EARLIEST = {
  id: "earliest",
  objective: "abs",
  flow: "progression",
  label: "Earliest",
  earliestSteps: true,
  finishBy: 7,
  timeLimitSec: 300,
} as const;

export const plansConfig = {
  defaults: {
    goal: "max",
    maxChapter: 8,
    spBonus: 1,
    abilities: ["poison", "stop", "abs-up", "steal", "wealth", "dark", "durable", "absorb"],
  },
  groups: [
    {
      // Two plans per final weapon that follow the story on one route, like the weapon guide's
      // recipes: Balanced and Earliest.
      targets: ["island-king"],
      // A route test beat the weapon guide's "evil sword" route (Bone Rapier → Evilcise → …
      // → Griffon Fork) by 12% in story cost, at the same ABS: one of the longest chains.
      route: [
        "long-sword",
        "broad-sword",
        "sax",
        "brave-ark",
        "rulers-sword",
        "cross-heinder",
        "sword-of-zeus",
        "island-king",
      ],
      variants: [
        {
          id: "balanced",
          objective: "abs",
          flow: "progression",
          label: "Balanced",
          ...BALANCED,
        },
        EARLIEST,
      ],
    },
    {
      targets: ["grade-zero"],
      // The weapon guide's Grade Zero route (recipe 7.2).
      route: [
        "battle-wrench",
        "true-battle-wrench",
        "drill-wrench",
        "smash-wrench",
        "stinger-wrench",
        "poison-wrench",
        "sigma-breaker",
        "grade-zero",
      ],
      variants: [
        {
          id: "balanced",
          objective: "abs",
          flow: "progression",
          label: "Balanced",
          ...BALANCED,
        },
        EARLIEST,
      ],
    },
    {
      targets: ["legend"],
      // The weapon guide's LEGEND route (recipe 7.6): through the hammers.
      route: [
        "battle-wrench",
        "true-battle-wrench",
        "drill-wrench",
        "smash-wrench",
        "cubic-hammer",
        "digi-hammer",
        "heavy-hammer",
        "legend",
      ],
      variants: [
        {
          id: "balanced",
          objective: "abs",
          flow: "progression",
          label: "Balanced",
          ...BALANCED,
          // +5 before each build-up: more SP along the way, less ABS farming on the last weapon.
          buildUpLevel: 5,
        },
        EARLIEST,
      ],
    },
    {
      targets: ["supernova"],
      // The weapon guide's Supernova route (recipe 7.3).
      route: [
        "classic-gun",
        "trumpet-gun",
        "bell-trigger",
        "magic-gun",
        "question-shooter",
        "steal-gun",
        "supernova",
      ],
      variants: [
        {
          id: "balanced",
          objective: "abs",
          flow: "progression",
          label: "Balanced",
          ...BALANCED,
          // +5 before each build-up: more SP along the way, less ABS farming on the last weapon.
          buildUpLevel: 5,
        },
        EARLIEST,
      ],
    },
    {
      targets: ["griffon-fork"],
      // The weapon guide's Griffon Fork route (recipe 7.4).
      route: [
        "bone-rapier",
        "evilcise",
        "drain-seeker",
        "sargatanas",
        "dark-excalibur",
        "griffon-fork",
      ],
      variants: [
        {
          id: "balanced",
          objective: "abs",
          flow: "progression",
          label: "Balanced",
          ...BALANCED,
        },
        EARLIEST,
      ],
    },
    {
      targets: ["five-star-armlet"],
      // The weapon guide's Five-Star Armlet route (recipe 7.5).
      route: [
        "magic-brassard",
        "bandit-brassard",
        "thorn-armlet",
        "pocklekul",
        "moon-armlet",
        "star-armlet",
        "five-star-armlet",
      ],
      variants: [
        {
          id: "balanced",
          objective: "abs",
          flow: "progression",
          label: "Balanced",
          ...BALANCED,
          // Side weapons for its spheres levelled in earlier chapters (try-out on one plan).
          prepareSpheres: true,
          // +5 before each build-up: more SP along the way, less ABS farming on the last weapon.
          buildUpLevel: 5,
        },
        EARLIEST,
      ],
    },
    {
      targets: ["dark-cloud"],
      // The weapon guide's Dark Cloud route (recipe 7.8).
      route: [
        "baselard",
        "broad-sword",
        "kitchen-knife",
        "serpent-slicer",
        "tsukikage",
        "ama-no-murakumo",
        "dark-cloud",
      ],
      variants: [
        {
          id: "balanced",
          objective: "abs",
          flow: "progression",
          label: "Balanced",
          ...BALANCED,
        },
        EARLIEST,
      ],
    },
    {
      targets: ["love"],
      // No guide recipe: the best of a route test over every chain (23% under the next best
      // tried), through Thorn Armlet for ABS Up in chapter 3.
      route: [
        "magic-brassard",
        "bandit-brassard",
        "thorn-armlet",
        "pocklekul",
        "athenas-armlet",
        "sun-armlet",
        "mobius-bangle",
        "love",
      ],
      variants: [
        {
          id: "balanced",
          objective: "abs",
          flow: "progression",
          label: "Balanced",
          ...BALANCED,
        },
        EARLIEST,
      ],
    },
    {
      targets: ["last-resort"],
      // No guide recipe: the cheapest route the planner found (pinned for stable regeneration).
      route: [
        "classic-gun",
        "trumpet-gun",
        "grenade-launcher",
        "dark-viper",
        "soul-breaker",
        "desperado",
        "last-resort",
      ],
      variants: [
        {
          id: "balanced",
          objective: "abs",
          flow: "progression",
          label: "Balanced",
          ...BALANCED,
        },
        EARLIEST,
      ],
    },
    {
      targets: ["sigma-bazooka"],
      // No guide recipe: the cheapest route the planner found (pinned for stable regeneration).
      route: [
        "classic-gun",
        "trumpet-gun",
        "grenade-launcher",
        "dark-viper",
        "twin-buster",
        "sigma-bazooka",
      ],
      variants: [
        {
          id: "balanced",
          objective: "abs",
          flow: "progression",
          label: "Balanced",
          ...BALANCED,
        },
        EARLIEST,
      ],
    },
    {
      // Flamingo, the best Spheda club, and a special case: the plan is about the best way from a
      // starter club to a maxed Flamingo, not about a weapon used through the story. So the start
      // needn't be had by chapter 2 (Swan can be invented there, Turkey from chapter 4; the club
      // given in chapter 3 is not taken as owned) and the route is searched.
      targets: ["flamingo"],
      variants: [
        // No plan finishes Flamingo before chapter 5 (measured: by chapter 4 there is none).
        {
          id: "balanced",
          objective: "abs",
          flow: "progression",
          label: "Balanced",
          ...BALANCED,
          startBy: 8,
          finishBy: 5,
        },
        { ...EARLIEST, startBy: 8, finishBy: 5 },
      ],
    },
    {
      // Gilda max for each starred weapon: the best path to the maxed weapon when money is no
      // object. It does not follow the story: everything is unlocked, as in chapter 8, where the
      // ability coins and the gems are sold. Any gilda, every item on sale; the least ABS.
      targets: ["finals"],
      variants: [
        {
          id: "gilda-max",
          objective: "abs",
          label: "Gilda max",
          maxChapter: 8,
          itemPool: "all",
          anyGilda: true,
          timeLimitSec: 120,
        },
      ],
    },
  ],
} satisfies PlansConfigInput;
