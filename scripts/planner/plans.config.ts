// The built-in plans: a Balanced plan per final weapon on the route given here, and a Gilda max
// plan per final weapon. `pnpm cli plans <target> --builtin [--variant gilda-max]` makes one into
// data/generated/plans/ (builds only assemble the files, integrations/plans.ts), with the options
// of `builtinOptions` in cli/commands/plans.ts. One plan per target × variant.
//
//   targets    Weapon ids; the entry "finals" expands to every final-tier weapon and can be mixed
//              with explicit ids.
//   route      the build-up route (first weapon … target) of the group's plans.
//   abilities  carried by the finished weapon.
//   spBonus    the support ally's bonus.
//
// Each plan's config key is <targetId>/<variantId>. The guide's own id is <targetId>-<content hash>,
// given when it is first generated and kept when it is made again (see plan-files.ts).
import type { PlansConfigInput } from "./plans-config.ts";

const BALANCED = { id: "balanced", label: "Balanced" };

export const plansConfig = {
  defaults: {
    spBonus: 1,
    abilities: ["poison", "stop", "abs-up", "steal", "wealth", "dark", "durable", "absorb"],
  },
  groups: [
    {
      // A Balanced plan per final weapon that follows the story on one route, like the weapon
      // guide's recipes.
      targets: ["island-king"],
      // A route test of the old solver beat the weapon guide's "evil sword" route (Bone Rapier →
      // Evilcise → … → Griffon Fork) by 12% in story cost, at the same ABS: one of the longest chains.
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
      variants: [BALANCED],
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
      variants: [BALANCED],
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
      variants: [BALANCED],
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
      variants: [BALANCED],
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
      variants: [BALANCED],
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
      variants: [BALANCED],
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
      variants: [BALANCED],
    },
    {
      targets: ["love"],
      // No guide recipe: the best of the old solver's route test over every chain (23% under the
      // next best tried), through Thorn Armlet for ABS Up in chapter 3.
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
      variants: [BALANCED],
    },
    {
      targets: ["last-resort"],
      // No guide recipe: the cheapest route the old solver found.
      route: [
        "classic-gun",
        "trumpet-gun",
        "grenade-launcher",
        "dark-viper",
        "soul-breaker",
        "desperado",
        "last-resort",
      ],
      variants: [BALANCED],
    },
    {
      targets: ["sigma-bazooka"],
      // No guide recipe: the cheapest route the old solver found.
      route: [
        "classic-gun",
        "trumpet-gun",
        "grenade-launcher",
        "dark-viper",
        "twin-buster",
        "sigma-bazooka",
      ],
      variants: [BALANCED],
    },
    {
      // Flamingo, the best Spheda club, is a special case: its plan is about the best way from a
      // starter club to a maxed Flamingo, not about a weapon used through the story. Its Balanced
      // plan, with no route here, is still the old solver's (searched routes, any start chapter,
      // finished by chapter 5): the CLI planner does not make it.
      targets: ["flamingo"],
      variants: [BALANCED],
    },
    {
      // Gilda max for each starred weapon: the best path to the maxed weapon when money is no
      // object, in chapter 8, where the ability coins and the gems are sold: any gilda, crystals
      // and gems, every route planned and the least ABS kept.
      targets: ["finals"],
      variants: [{ id: "gilda-max", label: "Gilda max" }],
    },
  ],
} satisfies PlansConfigInput;
