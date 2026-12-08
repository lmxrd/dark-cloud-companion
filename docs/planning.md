# Weapon planning and built-in plan generation

How the weapon planner works, what the built-in "story" plans optimise, how they are generated, and
the measurements behind the settings. Code lives in `src/lib/planner/` (model and rules),
`src/lib/guide/fromPlan.ts` (plans to guides) and `scripts/planner/` (generation).

The document is also where decisions about the planner are kept: each rule with its reason and the
measurement behind it, ideas that were tried and dropped, and, at the end, where the decisions of
the latest round of work ended up.

## What a plan is

A plan builds a weapon along a **route** of build-ups (Battle Wrench → True Battle Wrench → … →
Grade Zero). Each **stage** works on one weapon: level it, synth items, synth **spheres** (side
weapons levelled to at least +5 and spectrumized onto it). Between weapons the weapon is built up
once the next one's stat requirements are met (and, for some, its enemies defeated).

`simulate.ts` is the source of truth for the rules: every plan the optimiser returns is checked by
it, and the guide pages derive stats, costs and requirements from it (nothing is stored). Rules that
matter for planning:

- Levelling costs ABS that grows with the level and with the weapon (`absForNextLevel`), gives SP
  (plus 1 with the support ally for wrenches/hammers, swords and guns: Cedric, Milane, Gerald; Lin
  is only along for part of chapter 3, so armbands never get it; clubs have no ally) and Attack.
- Unused SP carries over every build-up. SP spent straight on a weapon is gone for good.
- A sphere costs the receiving weapon SP equal to its level and passes on 60% of each stat (Attack
  by its own rule) and its abilities (from +5). Opposite abilities cancel.

## The model

`solve.ts` builds a mixed-integer program per route (HiGHS, run in a worker): per stage the level,
the items and the spheres from a set of **templates** (`templates.ts`: side weapons, also built up
from cheaper ones like Battle Wrench +3 → True Battle Wrench +5). `plan.ts` ranks routes by the
continuous relaxation and solves the best few exactly (a route that is given is checked on its own
and solved, not looked for among the routes the search keeps); wanted abilities come from spheres of side
weapons that carry them, coins only as a fallback; finally a finished weapon a point short of its
target stats is topped up with items (levelling it for SP, to at most +5).

Exact solves stop at a time limit and keep the best plan found. Measured over all built-in plans
against 60 s per route: 10 s costs about 3% more ABS, 15 s about 2%, 30 s under 1%; below about
10 s solves often end without any plan (then one retry with 4× the time). Story plans solve a
route twice when the first plan simulates a point short (a second try with a 3-point margin), so a
Balanced plan can take several times its limit. A whole route of seven or eight weapons does not
finish in any time tried (see "Solving in parts"), so the built-in story plans on a fixed route are
solved a stretch of the route at a time.

**Stop rule.** A solve also stops once its best plan is close enough to the proven bound: within
1% of the objective for plans that don't follow the story, where the objective is the ABS itself,
and within 500 units for story plans. A story plan's objective is mostly chapter delay and ability
terms, so 1% of it is thousands of ABS (Island King: about 3,400, 8% of the plan's ABS), and two
settings a few percent apart could not be told apart. Measured on Island King and LEGEND solved in
four parts: within 1% 86–106 s a plan; within 1,000 units 128–238 s and 600–2,100 ABS less; within
250 units 330–402 s for about the same ABS.

**Warm starts.** A solve can start from a saved solution: the solver's own nonzero values, saved
with each built-in plan under stable names (items by name, spheres by template id, not by their
position in this solve's lists). HiGHS checks them, completes or repairs them, and only has to
improve on them; a stale value matches nothing and is skipped. The generator logs each exact solve:
its time, when the first plan came, how often it improved and when last, the gap to the proven
bound when it stopped, and how much of the start matched.

**Tight bounds.** Every count and switch in the model is bounded by what the game allows rather than
a large constant, so the solver's lower bound means something and the gap closes faster: a stage
takes at most as many of an item or sphere as its SP pays for (every weapon so far at its level
cap), a chapter choice allows at most what the story's ABS and gilda (plus grinding) by then pay
for, and a stage's ABS in a chapter is at most that chapter's ABS and at most its levelling plus all
its SP in the spheres with the most ABS per SP. The chapter an ability first comes in (see "Early
abilities") is bounded below by the chapter its first sphere can be made in and by the unlock of
the stage that brings it: the rows that tie it to the stage's actual chapter are switches the
relaxation barely feels, and without this bound it cost almost nothing there (Island King's proven
bound 166,658, with it 356,379; a four-weapon chain's reported gap after 25 s 43%, with it 8%, for
about the same plan).

## Story plans

Story plans (`progression`, the built-in guides and the planner page's "Follow the story") make a
plan you can follow while playing:

- **Chapters.** Every stage gets a chapter, from the one it unlocks in on. It may
  only use the items, spheres, ABS and gilda available by the end of that chapter: the ABS and gilda
  from clearing each floor and fight once, plus a grind allowance (30%). No ally-dependent work
  before chapter 2, when the allies can be recruited.
- **Items.** Only items that can be bought, from fixed sets (`ItemSet` in `candidates.ts`); a plan
  never counts on drops. The story plans use the **everyday items**: one +2 item per stat
  (`EVERYDAY_ITEMS`): Gunpowder, Glass Material, Scrap of Metal, Bundle of Hay, Rolling Log,
  Unknown Bone, Sturdy Cloth (Conda's Goods, in the dungeons), Antidote Drink for Scale, and Power
  Crystal for Attack (no cheaper item gives Attack; without one it can only come from more side
  weapons). Of the twins Conda's Goods sells for a stat, the one dropped on the most floors (Unknown
  Bone, not Flour, which nothing drops). Power Crystal is sold in the future of Starlight Temple,
  but drops from many enemies and stacks; its twin Knight Boots (on the train) is clothing and
  does not. **Crystals** (+3, 150 gilda) were measured in December 2026 (Island King Balanced and
  Earliest re-solved with everyday items and with crystals too): the plans took 4 and 13 crystals
  among hundreds of items and their totals moved by no more than one run to the next, while every
  item at once made story solves end without a plan. **Gems** are sold from chapter 8. Gilda max
  uses crystals and gems (the most stats for an SP, the price no object); the planner page lets the
  player tick any of the three.
- **Spheres are shells.** The model chooses what goes into each side weapon (to its SP), with an
  exact bound on the 60% transfer, so spheres carry what the main weapon needs. A copy's room
  under a stat cap is counted in whole items (room for 19 points and +2 items is 18): counted over
  all copies together, two copies were allowed 19 items where they hold 18.
- **Levels.** Weapons on the way are capped at +7, the last at +15.
- **Spheres per step.** A weapon on the way takes at most three spheres in a stage, and every
  sphere costs a little (see "Spheres: cost, cap and tidy items"); the last weapon has no cap.
- **Finish.** A plan may be given the chapter it has to finish by (`finishBy`; the built-in
  Balanced plans: 7, Flamingo 5). See "Finishing chapter".
- **Start.** The first weapon is one that can be bought or invented by chapter 2; the search for
  the best start never assumes a weapon is already owned, starting equipment included (a start
  picked by hand on the planner page is taken as owned). Work on it starts in the first chapter it
  can (`firstStageWindow` 0); otherwise effort weighting can leave it unlevelled until chapter 4.
- **In-between stages.** When a build-up is locked to a later chapter (enemies not met yet), the
  weapon gets an earlier stage that already meets the next weapon's requirements, so only the
  build-up waits. In the guide it is a separate work step; the build-up is its own step.
- **Split by chapter.** The solver gives a weapon one work stage, so everything on it happens in
  the chapter its last part needs (Island King: Evilcise built up in chapter 2, its Ruler's Sword
  sphere only from chapter 5). After solving, `splitStepsEarly` (`src/lib/guide/split.ts`) moves the
  parts available earlier (spheres whose side weapons can be made, items on sale) into an earlier
  step on the same weapon, after the build-up into it, levelled just enough for their SP: from
  chapter 2, earliest chapter first, when the story's ABS and gilda by then (plus the grind
  allowance) cover it and the simulator still gives a valid build with the same end. Then a sphere
  on a later weapon that is ready chapters before it moves onto the weapon held then, into its step
  of that chapter or a new one after its build-up, under the same checks (stats carry over the
  build-ups; the end-as-strong check catches what a lower cap would cut). The solver doesn't see
  the split, so it never chooses a plan for it.
- **Tidy items.** In every step of the finished guide the copies of one side weapon share their
  items the way a person would (`tidySpheres`, `src/lib/guide/tidy.ts`): one material as far as a
  copy takes it, the leftovers in one copy.
- **Abilities** come from spheres placed where no later build-up brings the opposite, as early as
  they can (see "Early abilities").
- **Margins.** Requirements get a 1-point margin; a retry uses 3 and keeps a few SP spare.

### Rules and choices

A story plan follows fixed rules (`STORY_RULES` in `plan.ts`), the same for every plan; each was
added for a reason measured below. Only a few things are a plan's choice.

| Rule                                    | Value                                                                                                                                                                                     | Why                                                       |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Grind allowance                         | 30% of what the story pays                                                                                                                                                                | a little grinding, not an insane amount                   |
| Chapter delay (`delayCost`)             | 20,000 over all stages                                                                                                                                                                    | work happens as early as the story allows, calmly         |
| Level caps                              | +7 on the way, +15 last                                                                                                                                                                   | no over-levelling mid-game                                |
| Start weapon                            | bought, by chapter 2                                                                                                                                                                      | the weapon is used through the story                      |
| ABS by chapter (`effortPower`)          | 1: in full                                                                                                                                                                                | ABS counts by how hard it is to earn in its chapter       |
| Gilda by chapter (`gildaCost`)          | 0.5 per gilda at chapter 4's value                                                                                                                                                        | a few hundred gilda matter early, a few thousand late not |
| Cost per sphere (`sphereCost`)          | 500                                                                                                                                                                                       | a side weapon is work to get, level and fill              |
| Spheres per step (`maxSpheresPerStage`) | at most 3 on the way; no cap on the last weapon                                                                                                                                           | a step stays a few side weapons' work                     |
| Early stats (`earlyStatBonus`)          | 0.5 per point per chapter held                                                                                                                                                            | stats above the floor come earlier                        |
| Lost stats (`lostStatCost`)             | 30 per point lost to a cap                                                                                                                                                                | spheres go where their stats fit; fewer empty spheres     |
| Items on the main weapon                | 5,000 each to halfway, then falling to 30 on the last step                                                                                                                                | the early SP count most: a sphere is worth some gilda     |
| Stat floor                              | 0.5 of the weapon's maximum when leaving it, 2,000 per point short; Balanced: rising from 0.3 on the first weapon to 0.8 on the one before the final, and 0.1 lower 20,000 more per point | every stat rises along the way                            |
| Least level before a build-up           | 3,000 per level short                                                                                                                                                                     | soft, so the planner page always gets a plan              |

| Choice                                         | Where                                        | Values                                       |
| ---------------------------------------------- | -------------------------------------------- | -------------------------------------------- |
| Route                                          | `plans.config.ts`; the planner page searches | the weapon guide's route for most plans      |
| Least level before a build-up (`buildUpLevel`) | `plans.config.ts`                            | 4; 5 for LEGEND, Supernova, Five-Star Armlet |
| Prepare steps (`prepareSpheres`)               | `plans.config.ts`                            | Five-Star Armlet only                        |
| Finishing chapter (`finishBy`)                 | `plans.config.ts`                            | 7 for Balanced, 5 for Flamingo               |

**Which rules matter (switched off one at a time).** Measured in November 2026 with the values of
then (chapter delay 40,000, effort power 0.5, early stats 2, lost stats 5, whole-chain solves). The
solver alone varied by about ±3% ABS between runs (same settings, re-solved), so smaller
differences are noise.

| Switched off                                                     | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Early stats                                                      | Dark Cloud 7% less ABS, but stats only just over the floor (lowest 47–56% instead of 51–97%): kept                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Items on the main weapon                                         | the same ABS, but Island King got a stray stage with a stat at 0%: kept. At 30 each, seven plans still put a few cheap items on their first weapon, so it became 1,000: SP matters more than a little gilda for a sphere. At 1,000 a +2 item was still the cheap way to two points of the stat floor (4,000) while a sphere on the next weapon had room for it (Five-Star Armlet, an Antidote Drink on Magic Brassard), so it is now 5,000: more than the floor points an item brings, which leaves it for what nothing else can do (a build-up's requirement with the step's spheres full, the lower floor) |
| Floor cost 60 (was Grade Zero's and Five-Star Armlet's)          | within noise of 150: one value for all                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Chapter delay 10,000 (until the chapter cap was removed)         | Island King drifted to chapter 8 (45,680 ABS); at 40,000 it finishes in chapter 7 for about 450 ABS more                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Effort weighting in full (power 1, was the "least effort" style) | within noise on Island King and Dark Cloud, the same level pattern: removed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Extra levels on built-up side weapons (`extraAuxLevels`)         | no gain (measured earlier): removed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

### What a story plan minimises

The objective adds up (in ABS-equivalent units):

| Term                        | What it does                                                    | Rule                                                                |
| --------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------- |
| ABS, weighted by **effort** | ABS spent in a chapter counts by how hard it is to earn there   | `effortPower` 1                                                     |
| Gilda, by chapter           | gilda spent in a chapter counts by how hard it is to earn there | `gildaCost` 0.5                                                     |
| Spheres                     | each sphere costs this                                          | `sphereCost` 500                                                    |
| Chapter delay               | every stage one chapter later costs this much in all            | `delayCost` 20,000                                                  |
| Early stats                 | each stat point a stage adds, per chapter to the end            | `earlyStatBonus` 0.5                                                |
| Lost stats                  | each point lost to a cap (gains a weapon can't hold, At aside)  | `lostStatCost` 30                                                   |
| Items on the main weapon    | each costs this (its SP is gone for good)                       | `mainItemCost` 5,000, from halfway falling to `mainItemCostLast` 30 |
| Stat floor                  | each point a stat is below its floor when leaving a weapon      | `statFloorCost` 2,000                                               |
| Early abilities             | each chapter of the first sphere bringing a wanted ability      | `keyAbilityCost` 20,000 (ABS Up, Wealth), `abilityCost` 5,000       |

**Effort.** The story pays far more ABS later: an ABS-paying floor or fight pays about 230 ABS in
chapter 2, 540 in 3, 1,100 in 4, 1,600 in 5, 1,750 in 6, 3,500 in 7. So 1,000 ABS is about four
floors of grinding in chapter 2 but a third of one in chapter 7. The weight of a chapter is its ABS
per floor relative to chapter 4 (chapter 2 ≈ 4.8, chapter 7 ≈ 0.3), raised to `effortPower`.
Without weighting (power 0) the cheapest plan levels the first weapon hard (Baselard +7) because a
level there costs few ABS, even though those ABS are slow to earn.

**Gilda** is weighted the same way, by what a floor pays in the chapter relative to chapter 4: 267
gilda in chapter 2, 2,144 in chapter 7. The plans of before spent 2,500–3,900 gilda in chapter 2,
where the story has paid 3,024 in all. Priced by chapter, spending in chapters 2–3 roughly halves
for 1,000–2,000 more ABS. Nearly all gilda goes on side weapons bought, not on the items in them.

### Effort power: 0.5, then 1

The weight is now in full (power 1). With the rules of December 2026 (parts that solve to the end,
the least level before a build-up, the rising floor) early effort falls on every weapon tried at
no ABS cost (Grade Zero 33.2 → 26.2 floors' worth), and what full weighting used to do, leaving
chapters 2–3 to later, the least level before a build-up and the start in chapter 2 prevent. The
history:

There used to be two story styles: "balanced" (`effortPower` 0.5) and "least effort" (1, the least
earning effort, but it could leave chapters 2–3 to later with an unlevelled first weapon). Measured
on two weapons (ABS · earning effort in floors' worth · first step · stats along the route
as % of the weapon's maximum):

| Dark Cloud                   | ABS    | Effort | First | Stats                                  |
| ---------------------------- | ------ | ------ | ----- | -------------------------------------- |
| Before (no effort weighting) | 33,752 | 26.8   | ch2   | 57 → 57 → 70 → 63 → 63 → 85 → 98 → 100 |
| Least effort                 | 37,312 | 14.9   | ch4   | 82 → 76 → 75 → 61 → 91 → 90 → 100      |
| Balanced                     | 39,656 | 21.8   | ch2   | 42 → 35 → 88 → 64 → 75 → 94 → 100      |

| Five-Star Armlet | ABS    | Effort | First | Stats                                  |
| ---------------- | ------ | ------ | ----- | -------------------------------------- |
| Before           | 49,752 | 33.4   | ch2   | 41 → 44 → 63 → 61 → 71 → 84 → 93 → 100 |
| Least effort     | 59,160 | 34.7   | ch2   | 55 → 44 → 70 → 69 → 98 → 100 → 100     |
| Balanced         | 51,208 | 31.0   | ch2   | 42 → 45 → 71 → 70 → 77 → 89 → 100      |

(Effort weighting in full without the stronger early-stats term skipped chapters 2–3 for both.)

Since the stat floor and the least level before a build-up, the two barely differed (within the
solver's noise on Island King and Dark Cloud), so only 0.5 was left, until parts that solve to the
end showed the difference above.

### Stat floor

Without it, stats that no build-up on the route asks for wait for the end: on the Island King route
only the Evilcise build-up needs Lightning (9), so Lightning sat at 12–36% of each weapon's maximum
until Griffon Fork in chapter 8 filled it from 18 to 200 with spheres full of Scrap of Metal. Stats
carry over every build-up, so adding them late is cheapest, but the weapon is lopsided all game.

`statFloor` asks for every stat to be at least that share of the weapon's maximum (capped by the
final target) when the plan leaves the weapon: after its last stage before the build-up, and on the
final weapon. Earlier stages on the same weapon (the first one in chapter 2, in-between stages while
a build-up waits) may be lower. Each point short costs `statFloorCost` (2,000: practically a rule,
but a plan is still found where it can't be met). Balanced also has a minimum at 0.4
(`minStatFloor`): each point under it costs 20,000 more, more than a chapter's delay, so the plan
waits rather than leave a weapon that lopsided. Earliest has one floor, at the weapon's maximum
(see "Built-in plans"): each weapon is as strong as it can be before the next build-up. With
`floorWithinNext` it asks for no more of a stat than the next weapon on the route holds, since
the build-up would cut the rest (Sun Armlet holds 170 Cyclone, Mobius Bangle 150).

The floor used to count after every stage at 150 per point (0.3 on the first weapon); the
measurements below are from then.

Lowest stat after each work step (% of that weapon's maximum) and total ABS:

| Plan             | No floor                          | Floor 0.5 at 150 (60 where marked)    |
| ---------------- | --------------------------------- | ------------------------------------- |
| Island King      | 44,328 · 4 28 16 14 12 91         | 46,640 · 51 62 53 54 81 98            |
| LEGEND           | 87,488 · 11 21 24 18 12 10 100 85 | 46,752 · 42 42 65 52 51 50 50 52      |
| Supernova        | 51,200 · 0 0 0 0 40 42            | 52,558 · 52 56 56 58 51 61            |
| Grade Zero       | 27,608 · 0 11 6 13 15 13 11       | 29,472 · 53 53 47 65 51 47 70 64 (60) |
| Five-Star Armlet | 56,200 · 3 2 2 12 45 68           | 56,840 · 44 40 58 45 46 73 63 (60)    |
| Love             | 45,592 · 0 0 3 2 2 1 84           | 48,144 · 38 51 52 56 56 48 100        |

Grade Zero and Five-Star Armlet were generated at 60; re-solved at 150 they are within the solver's
noise, so 150 is the rule for every plan, and for "Follow the story" on the planner page.

### Early abilities

ABS Up and Wealth pay for themselves (20% more ABS and 30% more gilda from every kill after), so
the first sphere bringing each comes as early as it can: the model picks that sphere's stage and
charges its chapter 20,000 (`keyAbilities`, practically a rule). The other abilities are charged
5,000 a chapter (`abilityCost`: early, but not at any price).

That charge does more than its name says: a side weapon that carries an ability also brings stats,
so it pulls work into the early chapters. Measured on Grade Zero, Legend and Island King Balanced
(December 2026; strength is the eight element stats of the weapon held, summed over the three):

| Rule                                  | ABS     | Gilda   | Effort (floors) | Strength, end of ch. 3 | ch. 4 | Abilities, average chapter |
| ------------------------------------- | ------- | ------- | --------------- | ---------------------- | ----- | -------------------------- |
| 5,000, no coins (the plans of before) | 110,728 | 121,090 | 91.7            | 607                    | 1,130 | 4.25                       |
| 500, coins                            | 107,368 | 117,300 | 71.4            | 441                    | 608   | 5.25                       |
| 5,000, coins from chapter 4           | 110,992 | 124,390 | 90.9            | 701                    | 1,148 | 4.25                       |

At 500 the plans take a fifth less effort because they leave chapters 3 and 4 nearly empty (Grade
Zero holds an unlevelled Smash Wrench through chapter 4) and catch up in chapter 5, and Poison
comes in chapter 5 instead of 2. Over all eleven Balanced plans that was 14% less effort, 4.5%
less ABS, and a weapon a fifth weaker at the end of chapter 4. So the charge stays at 5,000.

With coins on offer the charge has a side effect of its own: a coin has one price, so every plan
bought it at once, in chapter 2 (2,600 in the score there, against 5,000 for waiting a chapter),
where its 1,500 gilda is half of what the story has paid by then. So a Balanced plan may not buy a
coin before chapter 4 (`coinsFrom`; the step splitter keeps to it too). The Earliest plans buy
them when they are sold: gilda is no object there. The extra ABS and gilda the abilities bring is
not counted in the story's budget. Abilities a weapon on the route brings need no sphere and cost
nothing; that holds for a part of a route too (a plan solved in parts): an early part does not ask
for an ability that a weapon later on the route brings.

The Earliest plans charge the other abilities 13,000 a chapter. Their weapons end every step at
their maximum with next to no SP spare (LEGEND Earliest: 0–2 SP left after most steps, Balanced
30–100), so a side weapon bringing an ability (5 SP) takes the place of stats, and at 5,000 the
abilities came later than in the Balanced plans: Stop in chapter 6 instead of 5 in seven of ten,
Absorb, Wealth and Durable in 6 for some. LEGEND Earliest, solved as generated (cut at Smash Wrench
and Heavy Hammer), one run each (December 2026; strength as above, the weapon held at the end of
chapters 2–6):

| Charge | Stop in chapter | ABS    | Effort (floors) | Strength, ch. 2 / 3 / 4 / 5 / 6 |
| ------ | --------------- | ------ | --------------- | ------------------------------- |
| 5,000  | 6               | 74,024 | 106             | 880 / 880 / 969 / 1,010 / 1,200 |
| 10,000 | 5               | 64,070 | 86              | 600 / 600 / 929 / 1,010 / 1,138 |
| 13,000 | 5               | 71,384 | 99              | 880 / 880 / 954 / 1,010 / 1,141 |
| 20,000 | 5               | 81,142 | 123             | 880 / 880 / 965 / 1,010 / 1,106 |

Runs of one plan differ by several thousand ABS, so read the table for its direction: from about
10,000 on Stop comes in chapter 5, and the weapon gives up a few percent of its stats in chapter
6 for it. 13,000 kept chapters 2 and 3 as strong as at 5,000 (10,000's weaker start is more
likely that run than its charge), and 20,000 costs the most ABS and leaves the weakest weapon in
chapter 6. ABS Up and Wealth stay at 20,000 in both variants.

### Ability coins

A wanted ability's coin is an item the solver may synth, weighed against the side weapons that
carry the ability (`coins` in `STORY_RULES`). A coin costs its price, by the chapter's worth of
gilda, and one SP; it brings no stats, counts as the ability's first source for the early cost
above, and is not charged as an item on the main weapon (it has nowhere else to go). Where the
weapon holds the opposite ability two are needed: the first only cancels it. Before chapter 8
only the Dark and Indestructible coins are sold (1,500 gilda each, from chapter 2), so those two
abilities are what this changes; the others' coins are sold in chapter 8, after a Balanced plan
is finished. A coin stays the last resort for an ability nothing placed (`addAbilities`).

Measured on Island King, Five-Star Armlet and Griffon Fork Balanced, each cut layout solved cold
with coins on offer and, for two layouts each, without (the same code, six solves at once, so
every run is worse than the generator's; story cost, lower is better):

| Run                        | Coins on | Coins off | Committed plan |
| -------------------------- | -------- | --------- | -------------- |
| Island King, layout 1      | 355,171  | 356,797   | 349,946        |
| Island King, layout 3      | 359,183  | 365,072   |                |
| Five-Star Armlet, layout 1 | 280,368  | 290,138   | 266,170        |
| Griffon Fork, layout 1     | 410,073  | 476,254   | 408,614        |
| Griffon Fork, layout 3     | 410,169  | 473,953   |                |

Like for like, coins are better every time (0.5–14%). Of the twelve runs with coins two beat the
committed plan, which is the best of many earlier runs: Five-Star Armlet's fourth layout (257,082:
an Indestructible Coin in chapter 2 and a Dark Coin in chapter 4, where the committed plan has
Durable from chapter 4 and Dark from chapter 5) and Griffon Fork's fourth (404,138: an
Indestructible Coin in place of the Cubic Hammer that carried five items). What a coin bought
then was mostly time: the ability two or three chapters earlier, at the 5,000 a chapter of the
time (a Balanced plan now buys no coin before chapter 4, see "Early abilities"). It does not make a
plan cheaper in ABS (that Five-Star Armlet run has 59,008 ABS against 50,936), so the generator
keeps a committed plan unless a run with coins is better by the whole story cost. For the club
coins change the route: Swan can be invented in chapter 2 but carries Fragile, and two
Indestructible Coins make it Durable (436,911 on a 20 s solve, against 453,824 from Turkey in
chapter 4).

### First weapon and build-up levels

With the floor in full the first weapon is levelled hard while ABS is slow to earn (Island King:
Bone Rapier +6 for 2,880 ABS in chapter 2, then +3, +3, +2, +2, +5, +4). Two rules spread the levels
out:

- the floor counts only when the plan leaves a weapon (since November 2026; it was 0.3 on the first
  weapon before), so the first weapon's chapter 2 step can stay light;
- `buildUpLevel` 4: every weapon on the way is levelled to at least +4 before its build-up. Soft:
  each level short costs `buildUpLevelCost` (3,000 ABS), so an unusual start or target on the
  planner page still gets a plan.

| Island King        | ABS    | Effort | Levels               | Last step ABS | Finishes |
| ------------------ | ------ | ------ | -------------------- | ------------- | -------- |
| Floor 0.5          | 46,640 | 31.5   | +6 +3 +3 +2 +2 +5 +4 | 17,648        | ch7      |
| First 0.3, min. +4 | 45,792 | 24.5   | +4 +4 +4 +4 +4 +4 +2 | 15,168        | ch8      |

Over all plans: total ABS from 6% less (Five-Star Armlet) to 15% more (LEGEND); every weapon on
the way at +4 or +5 (a `+0` step is a weapon's first chapter, spheres only, levelled in the next);
stats start lower on the first weapon (16–32% of its maximum) and are about half or more after.
Supernova now finishes in chapter 8 (was 7).

### +5 before build-ups (LEGEND, Supernova, Five-Star Armlet)

These three have the costliest last steps, so they ask for +5 (`buildUpLevel: 5` in
`plans.config.ts`):

| Plan             | ABS             | Last step ABS   | Levels before build-ups | Finishes  |
| ---------------- | --------------- | --------------- | ----------------------- | --------- |
| LEGEND           | 53,896 → 49,480 | 29,424 → 29,064 | +4 → +5                 | ch7 → ch8 |
| Supernova        | 50,524 → 51,173 | 30,709 → 31,037 | +4 → +5                 | ch8 → ch7 |
| Five-Star Armlet | 53,216 → 53,528 | 32,408 → 29,952 | +4 → +5                 | ch7       |

The last step hardly shrinks: its ABS is not the final weapon's levels (LEGEND +2) but the 14–15
side weapons levelled to +5 for its spheres (mostly Moon Armlets). A weapon's stats are capped at its
maximum, and the final weapon's maximum is far above the one before, so those stat points can only
go in at the end. SP from earlier levels carries over, but it is not what the last step is short of.

### Preparing side weapons ahead of time (Five-Star Armlet so far)

The side weapons for a step's spheres don't have to be levelled in that step: they can be made as
soon as they are sold (or invented) and kept. With `prepareSpheres` (a plan setting in
`plans.config.ts`), `prepareSpheresEarly` (`src/lib/guide/prepare.ts`) moves each into a "Spheres
for …" prepare step in an earlier chapter: from chapter 2 and once it can be made (purchase, items,
build-up kills), to the chapter whose story ABS is least used by then, never past what the story
pays in that chapter. The sphere stays in its step, marked `prepared` (the simulator counts its
cost in the prepare step only), so the plan, its totals and its validity are unchanged.

| Five-Star Armlet   | Last step ABS | Prepare steps (for all its work steps) |
| ------------------ | ------------- | -------------------------------------- |
| Without            | 29,952        | –                                      |
| With prepare steps | 3,328         | ch3 2,832 · ch5 6,224 · ch6 23,040 ABS |

Tried on the others (not committed), the last step drops the same way (Supernova 31,037 → 2,805,
LEGEND 29,064 → 832, Island King 15,168 → 832).

### Spheres: cost, cap and tidy items

The plans of before were valid but tiresome to follow: Island King's had 35 synth spheres with 33
different recipes, steps with 15 side weapons, and sets of side weapons that were each a slightly
different mix of the same items. A story plan is for building a weapon while playing, so:

- **A sphere costs 500** in the objective (`sphereCost`): a side weapon is work to get, level and
  fill. Without it: 3–9 more spheres a plan, 1,200–6,200 more ABS, more empty spheres.
- **At most three spheres per stage on the way** (`maxSpheresPerStage`), none on the last weapon.
  The cap removes the pile of small spheres in chapter 3 and stops the plan rushing its build-ups.
  A flat cap of 2 is too tight (about 100 Knight Boots, a chapter 8 finish). A cap on the last
  weapon pushes Attack onto boots (LEGEND and Supernova: about 120, and chapter 8). Schedules by
  the chapter a step is in (chapter 2 / 3–4 / 5–6 / 7 on), over ten plans:

  | Schedule                  | Spheres | By chapter 3 | ABS     | Gilda by chapter 3 | Effort (floors) |
  | ------------------------- | ------- | ------------ | ------- | ------------------ | --------------- |
  | Plans of before           | 291     | 53           | 451,916 | 48,650             | 346.3           |
  | No cap                    | 192     | 58           | 424,450 | 46,030             | 345.5           |
  | Flat 3 (none on the last) | 181     | 52           | 401,140 | 40,460             | 325.9           |
  | 3 / 3 / 4 / none          | 184     | 54           | 405,140 | 41,310             | 341.3           |
  | Flat 4 (none on the last) | 187     | 54           | 408,120 | 41,500             | 335.4           |
  | 3 / 4 / 5 / none          | 188     | 52           | 410,514 | 42,020             | 329.0           |
  | 2 / 3 / 4 / none          | 191     | 64           | 411,669 | 51,810             | 350.7           |
  | 2 / 3 / 3 / none          | 182     | 54           | 415,536 | 44,100             | 348.5           |

  Any cap beats none by 3–6% ABS. Flat 3 has the least ABS and effort; flat 4 and "3 / 3 / 4 /
  none" score 1% better by the objective for 1–2% more ABS (these runs stopped within 1% of the
  objective, see "Stop rule", so differences of 1–3% between neighbours are not real ones). A cap
  of 2 in chapter 2 costs the most effort and leaves more spheres and gilda in the first three
  chapters, not fewer: Poison and Steal each need a carrier there, so the stat sphere moves to
  chapter 3. Per weapon the best schedule differs (Supernova flat 3 by 3,000 ABS, Five-Star Armlet
  "3 / 3 / 4 / none" by 2,600). The steps of the finished guide can hold more than three: the
  split by chapter moves ready spheres onto an earlier weapon without knowing the cap.

- **Tidy items.** The solver chooses a batch of items for the copies of one side weapon in a
  stage; any split within each copy's SP and stat caps passes on at least what the model counted
  (`fills.test.ts` checks 400 random batches against the game's rule). Dealing them out one at a
  time gave three True Battle Wrenches with 6, 7 and 8 Rolling Logs and a mix of everything else.
  `packFills` (`src/lib/planner/fills.ts`) fills one material as far as a copy takes it (its SP
  and its stat caps), copy after copy, and gathers what is left of every item in one last copy; a
  copy still empty takes the biggest leftover alone. Where gathering would push an item over a
  cap, every copy gets the same share. `tidySpheres` does the same on the finished guide for
  every group of copies in a step however they came to be there (one batch, two of the solver's
  stages on one weapon, a sphere moved earlier), and keeps a re-split only when the simulator
  shows the build as strong at every step (pooling can lose a point to rounding). It then looks
  across a step's different side weapons (`packAcross`): items are swapped between them so that
  each holds fewer materials, tried in four orders and kept when valid and as strong. Over the
  story plans the side weapons hold 3.09 materials on average instead of 3.52, and 225 instead of
  252 hold four or more. Chapter 2's side weapons with five or six materials stay: there each
  stat needs two side weapons, so there is nothing to swap.
- **No empty steps.** A work step that levels nothing and synths nothing (left when the split by
  chapter moved its work elsewhere, or solved that way) is dropped when the build is the same
  without it (`dropIdleSteps`). A build-up straight after a build-up needs no work step between.
- **Levels, not items, for a side weapon's own build-up** where that is cheaper (`levelsForItems`,
  `src/lib/guide/levels.ts`). A side weapon built up from a cheaper one can meet that build-up
  with items or with levels, and the solver was offered both (True Battle Wrench from Battle Wrench
  +1 and 2 Attack items, or from Battle Wrench +3; story solves now only get the second, see Power
  Crystals below), but a story solve stops within 500 units of its bound (`STORY_GAP`) and a
  choice worth less than that can be left the dearer way. Five-Star
  Armlet's Balanced plan bought 2 Knight Boots in chapter 3 where 80 ABS cost less than half as
  much by the plan's own weights (163 units against 368). On the finished guide the items before a
  side weapon's build-up are swapped for levels (to +7 at most) when the build is as strong at every
  step and the plan's weighted cost (`weightedCost`: ABS by effort, gilda by worth, in each step's
  chapter) is lower. Over the committed plans in December 2026 that was this one case.
- **Power Crystals** (Knight Boots until December 2026; the measurements here were made with
  them) for Attack on the last weapon. Island King: 14% less ABS, 6 spheres on the last
  two weapons instead of 14. The plans use 0–107 of them (LEGEND and Supernova the most). Attack
  items inside side weapons were dropped: a sphere passes on a quarter of the side weapon's Attack
  unless it is the stronger weapon; on the way the main weapon is already at its Attack maximum,
  and at the end it is far stronger than any side weapon one can buy (150 Attack at most). Since
  December 2026 that holds for a side weapon's whole recipe, not only what it carries: recipes
  that meet a side weapon's own build-up with Attack items (`usesAttackItems`) are left out of
  story solves, and the build-up is met with levels (Battle Wrench +3 into a True Battle Wrench,
  as the weapon guide makes it). Across the committed Balanced and Earliest plans, Attack items
  went anywhere but the last weapon's last step only once (the case below).

All of the December 2026 rules together, over the ten Balanced plans with a route:

| Over the ten plans | Before  | New     | With the best cut layout per plan |
| ------------------ | ------- | ------- | --------------------------------- |
| Spheres            | 291     | 182     | 177                               |
| ABS                | 451,916 | 402,631 | 395,463                           |
| Gilda              | 392,380 | 361,060 | 361,200                           |

Every plan is valid and finishes in chapter 7. Dark Cloud is the one clearly above its plan of
before (7% more ABS with its best layout); that plan uses four spheres in a step on the way, which
the cap forbids.

Also measured for these rules:

- **The least level before a build-up is still needed.** Without it (seven weapons): 11.5% more
  ABS, worse on five (LEGEND and Supernova by 12,000), better only on Dark Cloud (2,150 less).
  The early levels are a cheap source of SP; with early ABS priced in full the solver skips them
  and pays for the SP later on costlier weapons.
- **The rising floor at 90%** instead of 80% (seven weapons): 4.6% more ABS (Island King 19%,
  Supernova 9%, the others within 3%). It stays at 80%.
- **A level cap of +7** on the way instead of +10 (six weapons): no measurable difference; no
  Balanced plan went above +5 there.

### Finishing chapter

Every route's last build-up unlocks in chapter 7, so nothing waits for chapter 8. Left free, the
solver moves 2,300–8,900 ABS of the last step there, where a floor pays 6,288 ABS against 3,512:
cheaper by effort, but the weapon is then finished after the game. `finishBy` (a plan's setting)
is the last chapter any stage may be in; the early-stats term counts chapters to it. The built-in
Balanced plans finish by chapter 7, Flamingo by 5.

### Where in a chapter a step goes

The solver plans by chapter: a side weapon counts from the chapter it can first be had in. Much
becomes available partway through a chapter, though, so a guide's steps are placed at the section
after which what they use can be had. An invention counts once its idea photos are taken (the
recipe available earliest) and its materials are sold. A shop listing counts once its shop opens
(its own section, the shop's, or its owner's recruit), and an item once it is sold or won at
Spheda. A side weapon's own build-ups wait for their kills, as the main weapon's do (`acquireIndex`,
`itemFirstIndex` in `sources.ts`; `stageResourceIndex`, `recipeIndex` in `timeline.ts`). Dark Viper
can be invented only after Puppet Shingala, the 11th of chapter 4's 21 sections, and Cubic Hammer
after Bat Den. Ruler's Sword waits for the photo at the end of chapter 5, and Twin Buster for the
Sun Chamber at the end of chapter 7. `placeResult` places each stage from there, and after the
guide passes (which only know chapters) `placeOnSections` (`guide/sections.ts`) moves each step on
to where what it uses can be had. It never moves a step earlier, before the step ahead of it, or
out of its chapter. Then `splitWithinChapters` (`guide/split.ts`) does within a chapter what
`splitStepsEarly` does across chapters. The parts of a step that can be had at an earlier point
of its chapter go into a step on the same weapon there, levelled just enough for their SP. That
happens when the story's ABS and gilda by then, plus the grind allowance, cover them, and the
simulator gives a valid build that ends as strong. A step that waits for Ruler's Sword at the end
of chapter 5 then synths its other spheres at the chapter's start. `pnpm plans:retouch` applies both to the
committed plans.

The solver itself still plans by chapter. Points within a chapter in the model (a time slot per
point where a side weapon or item becomes available) were considered and left out. About 70
things become available partway through their chapter, three to six in each. The model gives a
weapon one stage per chapter, so slots alone would only move where that stage is done; doing a
weapon's early work earlier would also need more stages per weapon. The slots and the stages
would multiply the binary choices of solves that already need their time limits, for what the
guide passes do after the solve at no cost. Georama tasks behind
a photo (Work Equipment needs one in Luna Lab) are not counted beyond the photo's own section.

### Uneven levels are expected

Each level costs more ABS than the last and later weapons cost more per level (Baselard 16 ABS per
SP at its first level, Dark Cloud 59), and SP carries over. So plans level the early weapons until a
level costs about as much as on later ones, then only a few levels per weapon; the last weapon has
nothing after it, so it is levelled for the SP and Attack its final spheres and stats need. The
weapon guide's recipes have the same shape (Island King: +6, +5, +3, +2, +2, +2, +2).

### Rejected ideas (measured)

- **Switching main weapon mid-game** (e.g. invent a Heavy Hammer in chapter 5 instead of waiting
  for the chapter 6 kills, the old Digi Hammer as a sphere): LEGEND cost 53,800 ABS instead of
  43,384, finishing in the same chapter. A sphere keeps only 60% of the old weapon's stats.
- **Higher levels on built-up side weapons** (Battle Wrench +4/+5 before True Battle Wrench, more SP
  to fill): Island King 44,048 vs 43,712 ABS, no gain.
- **Free route search** for weapons with a recipe in the weapon guide: it found the guide's routes.
- **Items in lots of five**: the same recipe then repeats through a plan, for 1.8% more ABS on
  average (Island King 4.7%). Wasteful where it isn't needed; small counts are fine.
- **A cost or a limit on item types per sphere**: fewer small counts for little ABS, but slow
  (5–11 minutes a plan), and an ability carrier is left empty to save on its first type.
- **A cost for unused sphere SP**: the solver fills side weapons with Scrap of Metal, the cheapest
  item, far past what Lightning needs.
- **Side weapons at +5 or +10 only**: no gain, slower.
- **No plain Battle Wrench as a side weapon** (a True Battle Wrench passes 45 stat points for 368
  ABS against 28 for 256, and Balanced plans use twelve plain ones, nine in chapter 2): re-solved
  without it, Island King, Love and Dark Cloud cost 270–760 ABS more in all and the weapon is
  weaker through chapters 2–4 (Island King's stats 153 against 210 after chapter 2, Love's 172
  against 217). The solver does not put a fuller True Battle Wrench in its place: gilda is what
  runs out in chapter 2, so it takes another cheap side weapon or an unfilled one. The plain
  Battle Wrench is the cheapest way to the stats the first build-up needs, not a True Battle
  Wrench stopped short.
- **Look-ahead** (each part of a route solved together with the next, only its own stages kept):
  the doubled parts don't finish, 1.2% more ABS, Love broken, three times slower. It also showed
  that with the calmer pacing a solver that sees far enough keeps the first weapon until
  chapter 5: if parts are ever made larger, the pacing weights need another look.

## Built-in plans

Configured in `scripts/planner/plans.config.ts`, keyed `<target>/<variant>`, three per final weapon:

- **Balanced** (`<target>/balanced`): follows the story by the rules above, finishing by chapter 7
  (Flamingo 5), on a pinned route solved in parts:
  mostly the weapon guide's (Last Resort and Sigma Bazooka on the route a free search found).
  Routes were tested against the longest chains (15-minute solves, story cost): Island King's and
  Love's winners replaced the guide's and the earlier search's routes (12% and 23% cheaper); the
  others' guide routes won or were within noise.
- **Earliest** (`<target>/earliest`): as strong as possible as early as possible, whatever the
  grinding. On the Balanced route and by the story rules (items by chapter, the item penalty, the
  cost per sphere), but every step in the chapter it unlocks (`earliestSteps`: a chapter's delay
  costs 1,000,000, more than any plan's ABS), every weapon at its maximum before the next build-up
  except for stats the build-up would cut (`statFloor` 1 with `floorWithinNext`), no limit on ABS
  or gilda, and as many spheres in a step as it takes. The guide's steps say how much grinding
  and farming that is.
- **Gilda max** (`<target>/gilda-max`): the best path to the maxed weapon when money is no object.
  It does not follow the story: everything is unlocked, as in chapter 8, where the ability coins
  and the gems are sold. Any gilda, every item on sale, a free route search, the same abilities,
  the least ABS. It answers "what is the best build if gilda doesn't matter", not "what is the
  least grinding": the gilda has to be farmed. Every step of the guide is a chapter 8 step: the
  chapter an item is first sold in means nothing to a plan made for the end of the game.

| Setting                     | Balanced                           | Earliest                                                          | Gilda max                                     |
| --------------------------- | ---------------------------------- | ----------------------------------------------------------------- | --------------------------------------------- |
| Idea                        | build as you play, little grinding | as strong as possible as early as possible, whatever the grinding | least ABS for the maxed weapon, any gilda     |
| Follows the story           | yes                                | yes                                                               | no: everything unlocked, you are in chapter 8 |
| ABS per chapter             | story + 30%                        | no limit                                                          | n/a                                           |
| Gilda per chapter           | story + 30%, priced by chapter     | no limit, priced by chapter                                       | no limit                                      |
| Items                       | everyday                           | the same                                                          | crystals and gems, coins                      |
| Stats when leaving a weapon | rising floor, 30% → 80%            | the weapon's maximum, as far as the next weapon can hold them     | no floor                                      |
| Spheres per step            | at most 3 on the way               | any number                                                        | any number                                    |
| Step timing                 | calm                               | each step when it unlocks                                         | n/a                                           |
| Route                       | one per weapon                     | the same route                                                    | searched                                      |

**The club is a special case.** Flamingo is the target because it is the best club at Spheda, not
the end of its line (it builds up into Falcon and Albatross). Its plans are about the best way from
a starter club to a maxed Flamingo with the eight abilities, not about a weapon used through the
story, so the rule that the start weapon is had by chapter 2 does not apply (`startBy` 8): the
solver compares Swan (invented from chapter 2 for 240 gilda, bought from chapter 3; it carries
Fragile) and Turkey (invented or bought from chapter 4) and the plan starts when its club can be
had. The club given at the Spheda introduction in chapter 3 is not taken as owned. The route is
searched, so these two are solved as whole chains (they are short), and they finish by chapter 5.

**Earliest, measured.** All ten weapons' plans are valid and finish in chapter 7. They are four or
five weapons deep in chapter 2 with 12,500–25,200 ABS of work there, where the story pays 2,666,
then do little in chapters 3–6 and the rest in chapter 7; in all 39,700–70,600 ABS against
Balanced's 30,300–50,900. That is taken literally: the plan states the grinding. The weapon before
the last gets side weapons that carry no items: with every stat at its maximum, a side weapon taken
for an ability or its own stats has nothing else to carry.

A sphere costs 1,500 in an Earliest plan (`EARLIEST_SPHERE_COST`), not 500. With no limit on ABS
and no cap on spheres the cost is all that weighs a side weapon against a handful of items, and
ABS in chapter 7 counts little by effort (0.31 of chapter 4's). Island King, one cut layout:

| Earliest, Island King               | Spheres | Last step                  | ABS    | Gilda  | Effort (floors) |
| ----------------------------------- | ------- | -------------------------- | ------ | ------ | --------------- |
| Sphere cost 500                     | 48      | 17 spheres, no boots       | 71,560 | 45,680 | 95.1            |
| Sphere cost 1,500                   | 31      | 3 spheres, 57 Knight Boots | 58,392 | 48,530 | 94.4            |
| Sphere cost 2,500                   | 29      | 3 spheres, 57 Knight Boots | 54,616 | 46,240 | 95.5            |
| 1,500 and a level cap of +10        | 33      | 3 spheres, 57 Knight Boots | 56,392 | 49,280 | 90.0            |
| 500, ABS weighted by effort^0.5     | 37      | 8 spheres, 38 Knight Boots | 62,344 | 47,600 | 96.0            |
| 500, ABS not weighted by effort (0) | 31      | 3 spheres, 57 Knight Boots | 57,256 | 49,460 | 108.8           |

At 500 the last step was 17 side weapons with a few items each (eight Kubera's Hands with five of
one material) for the same effort. Grade Zero comes out the same at 500 and 1,500 (37,100 ABS, 30
spheres). A level cap of +10 on the way saves about 5% effort on Island King (the first weapon
wants +9 for its SP and Attack); the cap stays +7 as for Balanced until more weapons are measured.

**Gilda max, measured** (every plan solved to the end in seconds): with chapter 8's shops the gems
take over: 14,000–18,700 ABS instead of 33,000–58,900 and 6–8 spheres instead of 16–22, for
920,000–1,700,000 gilda (Island King: 35 Diamonds, 20 Amethysts, 9 Peridots; Flamingo 17,056 ABS
and 353,480 gilda), where the whole story pays 189,037. Its high levels on first weapons (LEGEND: Battle Wrench +11 for 1,072 ABS) are right for a player in chapter 8, where that is a fraction of a floor. The steps still carry the chapter their items are first sold in (5, 7, 8), which means nothing for this plan. A weapon passed on the way can get nothing at all (build up, build up again): the guide
shows it as a step without work.

Each is committed as `data/generated/plans/<guide id>.json`
(`{ name, spec, guide, solution }`, the solution being the next generation's warm start); the
guide id is the target plus a hash of its first content and never
changes. Builds and tests only assemble the files into `src/data/plans.json`; they never re-solve.

**Following a plan.** The built-in plans are a catalogue. A user starts one, which copies it into
their profile as a guide of their own (a new id, remembering the plan and the version it was made
from); ticks, the dashboard and shopping goals belong to the copy. Re-solving a plan therefore
never changes what anyone is following: the copy shows that a newer version exists, and the user
can start that one too and follow both. A plan's id stays the same for good (it is its URL); its
version is a hash of its content.

**A step's chapter is a recommendation.** It says from when the step can be done if the weapon is
built while playing, not when it must be. On the dashboard a weapon build's steps never hold a
chapter open (`firstIncompleteChapter`): a player who starts a plan in chapter 5 stays in chapter 5
and sees the steps recommended for chapters 2–4 there, marked "Can be done since chapter N". Only
when nothing but weapon builds is switched on do their chapters decide where the dashboard is.

**Several plans together.** Each plan is made as if it had the story's ABS and gilda to itself. The
dashboard's overview shows what the plans switched on cost together by the end of each chapter,
next to what the story has paid by then (`plansLoad` in `src/lib/guide/load.ts`, `storyTotals` in
`src/lib/planner/story.ts`). Five Balanced plans (a sword, an armband, a wrench, a gun and the
club) come to 385% of the story's ABS and 451% of its gilda by chapter 2, 126–163% in chapters
3–6 and 112% and 144% by chapter 7.

**Combining plans** (Combine plans under Guides, `/guides/combine`; `combinePlans` in
`src/lib/guide/combined.ts`) fits two or more weapon plans together, the user's own or built-in
ones (picked into a list; the same plan may be in it more than once). It is a quick calculation
over the plans as they are, not a solve. Chapter by chapter, what the story has paid plus the
grinding the player accepts (a percentage, 30 by default as in a Balanced plan, kept in the URL)
is handed out a small part at a time: the plan that has had the least of what it costs places the
next part of its next step, then the plan that is now furthest behind, and so on until nothing
more fits. A part is the step's first side weapon with just the levels its SP needs, or one level
alone, split off and checked by the simulator to be the same build at the same cost. An ability's coin is the last part of its step: several plans with a coin in the same chapter would leave the other weapons with nothing there (at 1,500 gilda a coin is half of what chapter 2 pays). And a coin that can't be paid when everything else of its step is placed doesn't hold the weapon up: it moves to the plan's next work step, on the same weapon or the next, as long as the simulator gives the same build (not past a build-up into a weapon whose own ability would cancel it), so it is bought in the first chapter with gilda to spare. A plan is solved alone and puts its coin where that is cheapest for it; which chapter suits several plans together is for the combination to say. So the
weapons are equally far through their plans however large their steps, and a weapon still gets
somewhere in a chapter that can't pay for a whole step. A step is only placed once it can be done.
Parts that land in the same chapter are merged into one step again. What doesn't fit waits for a
later chapter; the last chapter any plan has a step in takes everything left, and what the story
doesn't pay by then is the grinding. Steps already done stay in their own chapter, and nothing
still to do is placed in a chapter the player has left. A step made of work from two chapters (a
part that waited and the step after it on the same weapon) is marked with the earlier one.

**Using what a chapter leaves over.** The tab has one switch for it, "Use what a chapter leaves
over" (on unless the URL has `?ahead=off`; an experiment), which turns on the two things described
here and further down: levelling ahead (`levelAhead`) with the ABS no step used, and side weapons
made ahead (`makeAhead`) with what is left when no step fits. They were two switches at first, but
both answer the same question for the player, so the page asks it once; `combinePlans` still takes
them one by one.

**Levelling ahead** (`levelAhead`) is a second pass over the fitted plans.
A plan has a weapon's levels in the chapter of the step they belong to, but a weapon can be
levelled from the moment it is held. So where a chapter ends with ABS the story has paid and no
step has used, the weapons held there get the levels of their next step, taking turns a level at
a time (the one with the fewest levels ahead in the chapter first), as a step of their own marked
with the chapter the plan has them in ("ahead of chapter 4"). Only levels move: side weapons,
items and build-ups stay in their chapters, so no other step is placed differently. It uses only
what the story has paid by every chapter up to the levels' own, never the grinding buffer, and no
chapter the player has left. Measured on the built-in Balanced plans: one plan alone gets 2 to 5
such steps (3,000 to 8,900 ABS), two together about 7 and three about 7, which puts the weapon in
hand some 6 to 10 levels higher over the story's chapter ends per plan; four of the 55 pairs get a
level in chapter 2 (there the gilda for side weapons runs out, not the ABS), and five plans or
more get none at all, since every chapter is spent on the steps due in it. The levels give SP
sooner and attack only where the weapon is not at its maximum already (+3 to +7 attack per plan,
summed over the chapter ends).

Saving makes a copy of each plan with its steps (split ones too) in those chapters, all in one
collection (`collection` on a guide): My guides lists a collection as one group with one switch.
A copy of one of the user's own plans takes over its step ticks and its place on the dashboard
(the plan it was made from is switched off, not deleted). A saved combined plan can be edited:
"Edit combined plan" in its menu, or its row under "Your combined plans" on the page, opens the page
with the collection's plans and the fit it was saved with (`collection.fit`: the grinding and the
switch; `editCombinedHref`), plans can be added or taken out, and saving puts the new
copies in its place, in the same collection, ticks kept. A step that was moved to a later chapter
remembers its own (`sinceChapterId`), so the second fit starts from where each step can be done,
not from where the first fit left it.

**Side weapons made ahead** (`makeAhead`, with the same switch). The making of a side weapon was at first never
spread over two chapters. Now, when no step and no part of one fits a chapter any more, what is
left goes to the first side weapon of a plan's next step, the plan furthest behind first: it is
bought and levelled there, in a prepare step that holds it without what its last stage takes
(`unfilled`), and the step's sphere is marked `prepared` and `itemsHere`: the items are bought and
synthed onto it with the step, in a later chapter, and the simulator counts them there. About half
of a side weapon's gilda is its price and half its items, so this fits where the whole doesn't:
with Island King and Love on 30%, chapter 2 has 791 gilda left and a Bone Rapier costs 940 or 980,
500 of it the weapon. Because it only takes what is left, every step is where it was without it.
Measured on the built-in Balanced plans on 30%: 17 of the 55 pairs and 14 of 35 triples get one
side weapon made ahead, all in chapter 2, and of five plans the one that only had levels there
(Supernova) gets one; eight or more get none. Fitting the plans again first gives each such side
weapon back to its step (`rejoined`), unless its prepare step is ticked.

Two coarser ways of sharing were tried first. Whole steps by turns, the plan furthest behind
first, starved plans with large steps: of eight Balanced plans, Last Resort was at 29% of its ABS
by chapter 6 while Grade Zero was at 46%. A share per plan in proportion to its cost, with the
leftovers handed out as whole steps, evened that out (33–46%) but gave the leftovers of a chapter
to one plan: of five plans, Five-Star Armlet got about 2,000 ABS in chapter 2 and the others
200–600. With small parts the same five get one side weapon's worth each there (608–1,280 ABS)
and are all 17–18% through their plans by chapter 4. Making a side weapon in a step of its own,
ahead of the step that synths it, was tried as a still finer part and dropped: with a side weapon
and its levels tried first it was never the better move in these cases.

Five Balanced plans on 30%: four weapons make progress in chapter 2 (the club starts in chapter 4), and chapter 7 takes about 18,900 ABS and 52,000
gilda of grinding whatever the percentage, which only decides how early the grinding happens. A
fourth plan kind solved on a fifth of the story was tried first and dropped: on Grade Zero it ran
one weapon behind Balanced to chapter 6 and cost 30% more ABS in all (39,624 against 30,256), and
it meant eleven more plans to keep and a fourth thing to choose between. Its trial also showed
that a plan on a share of the story cannot pay for its first weapon's build-up in chapter 2.

The first release followed plans in place, under the built-in id. Profiles saved by it get a copy
of each plan they were using the first time they load a later version, made from the 33 plans as
released (`data/generated/released-plans.json`), because that is the content their ticks belong
to. That set never grows and is to be removed from June 2027
([issue 35](https://github.com/lmxrd/dark-cloud-companion/issues/35)).

Generating (`scripts/planner/predefined.ts`):

```sh
pnpm plans                              # configured plans that have no file yet
pnpm plans island-king/balanced         # re-solve one (same id)
pnpm plans --all                        # re-solve every plan
pnpm plans --all --runs 2               # at most two runs per plan (default: all its cut layouts)
pnpm plans --all --replace              # after changing settings: take the best new run
pnpm plans island-king/balanced --new   # a new guide next to the old one (new id)
```

A story plan on a pinned route gets one run for each way of cutting its route into parts (up to
four, see below); any other plan is solved once. The runs are spread over parallel worker
processes, `--jobs` at once (default 4: a solve sharing the machine gets much less done in its
limit). Balanced gets up to 150 s per part and Earliest 300 s (see "The time limit of a part"),
Gilda max 120 s per route. The runs of every plan asked for wait in one queue, so no process idles while another has runs left (with a list of runs per process they were busy 85% of the time), and a plan's file is written as soon as its last run ends. The runs and the committed plan are scored
(`plan-score.ts`) and the best is kept:
valid first (simulator-clean, maxed, every wanted ability); then, for story plans, the least story
cost: the solver's objective recomputed from the guide with the plan's current settings
(`storyCost`: effort-weighted ABS, gilda by chapter, spheres, chapter delay, early stats, items on
the main weapon by the weapon's place on the route (so splitting a weapon's work over steps
doesn't change it), stat floor, build-up levels), so a change of settings is judged fairly against the
committed plan; then the
earliest finish chapter, the least earning effort, the least ABS, the earliest pace, the least
gilda. The committed file only changes when a run is better; `--replace` leaves the committed plan
out of the comparison. A run that dies or ends without a plan does not stop the others: the
failed runs are listed at the end, with the plans that got no valid new plan, and the exit code
is then 1.

`pnpm plans:retouch` applies the clean-up of finished guides (`tidySpheres`, `dropIdleSteps`) to
the committed plans without solving them again, for when that clean-up changes; `--check` shows
what would change. A retouched plan is the same build at the same cost, but its file changes and
with it its version, so everyone following a copy is told that a newer version exists, as for a
re-solved plan. Retouch released plans only when the clean-up is worth that. In December 2026 it
was taken for all plans, the thirteen that were not re-solved included: the same items in every
plan, 13% fewer item lines in their side weapons (1,005 → 870).

### Solving in parts

A whole route of seven or eight weapons is too much for one solve. Even with the bound on the
ability cost (see "Tight bounds"), after ten minutes Island King is 13.6% and LEGEND 10.2% from
the proven bound (25–40% before that bound), and their plans score worse than plans solved in four
parts in 86–106 seconds. A stretch of two to four weapons solves to the end in seconds to a
minute.

So `planInParts` (`src/lib/planner/parts.ts`) cuts the route at some of its weapons and plans each
stretch on its own:

- a part starts from the weapon as the part before left it, with the ABS and gilda already spent
  and the chapter reached carried over (the story's budget counts for the whole plan);
- every part but the last only has to reach its end weapon, and may leave a wanted ability for a
  later part at a fixed charge (tied to the part's own end chapter, the charge made parts rush);
- the terms that depend on where a stage is in the whole plan (the falling cost of items on the
  main weapon, the rising floor, the delay's spread over the stages) are given the part's place
  in it;
- the parts' stages are joined into one plan and simulated as a whole.

No way of cutting is best for every weapon: the best of four per plan is 1.8% better in ABS than
one for all, and one layout broke Love outright, which the plan score caught. So `cutLayouts`
gives up to four (a cut every two build-ups or every three, counted from the start or one weapon
in), the generator solves each as a run, and the best by score is kept. A route of up to three
weapons is not cut. Runs repeat to the ABS when every part finishes inside its time limit, so a
plan is not solved twice the same way, and the parts need no warm start.

The first plans made this way (December 2026, eight runs on four processes, 13 minutes): Island
King 18 spheres, 40,024 ABS, 42,630 gilda (cut at Sax and Cross Heinder); Grade Zero 16 spheres,
30,752 ABS, 29,740 gilda; both valid, finishing in chapter 7, with at most three spheres in a
step.

To read a plan without the app, `scripts/planner/plan-tree.ts` prints the committed plans as
trees (chapters, steps, and under each step its side weapons with what they carry), or with
`--summary` one line a plan:

```sh
pnpm exec vite-node --config vitest.config.ts scripts/planner/plan-tree.ts island-king/balanced
pnpm exec vite-node --config vitest.config.ts scripts/planner/plan-tree.ts --all --summary
```

Review regenerated plans in the app before committing them; `src/lib/guide/plans.test.ts` checks
that every plan is simulator-valid and reaches its goal. When runs are compared with the committed
plan (`plan-score.ts`), a plan that synths an item outside its item sets (`itemSetsFor`; coins
excepted, sphere contents included) counts as invalid, so a set that changes replaces the plans
made with the old one at the next run instead of keeping them on a tie.

### The time limit of a part

A part that has not reached the stop rule stops at its time limit with the best plan it has. The
limit was 300 s for every story plan; since December 2026 it is 150 s for the Balanced plans.
Measured with `scripts/planner/bench-time-limits.ts`: every Balanced plan with a route, each of its
four cut layouts solved at both limits (80 runs, four at once, a run at each limit side by side),
all of them valid. Story cost of the best run, which is the plan a generation keeps, and the
solving time of the four runs:

| Balanced plan    | Kept at 300 s | Kept at 150 s | Difference | Time at 300 s | Time at 150 s |
| ---------------- | ------------- | ------------- | ---------- | ------------- | ------------- |
| Island King      | 264,608       | 264,057       | −0.2%      | 2,343 s       | 1,486 s       |
| Grade Zero       | 347,323       | 346,583       | −0.2%      | 3,122 s       | 1,627 s       |
| LEGEND           | 359,092       | 356,398       | −0.8%      | 1,786 s       | 1,436 s       |
| Supernova        | 365,559       | 363,475       | −0.6%      | 2,116 s       | 1,413 s       |
| Griffon Fork     | 353,987       | 353,987       | 0.0%       | 1,593 s       | 1,075 s       |
| Five-Star Armlet | 171,649       | 171,730       | +0.0%      | 2,393 s       | 1,367 s       |
| Dark Cloud       | 359,388       | 361,331       | +0.5%      | 2,236 s       | 1,413 s       |
| Love             | 164,230       | 161,333       | −1.8%      | 2,102 s       | 1,333 s       |
| Last Resort      | 348,370       | 351,795       | +1.0%      | 2,062 s       | 1,453 s       |
| Sigma Bazooka    | 351,166       | 351,856       | +0.2%      | 1,989 s       | 1,222 s       |
| All ten          | 3,085,372     | 3,082,546     | −0.1%      | 21,742 s      | 13,825 s      |

The kept plans cost the same (five better at 150 s, four worse, one the same; none by more than
1.8%), for 64% of the time: about 58 minutes instead of 91 for the ten plans at four runs at once.
The layouts of one plan differ by far more than the limits do: a plan's worst layout is 0.6–5.2%
above its best at 300 s and 0.7–11.6% at 150 s. Run by run the shorter limit is no better and no
worse on average (+0.2%, the middle run the same; 12 of the 40 better, 17 worse), but 67 of 124
parts stop at the limit instead of 44, and a single run can then go wrong: Supernova's third
layout came out 10% dearer than at 300 s, with 69,925 ABS against 46,877. The best of four absorbs that, so
the shorter limit leans on solving every layout (`--runs` 1 or 2 is riskier than before). One
kept plan to look at when reviewing: by story cost Last Resort's best run at 150 s is 0.2% under
its next, with 38,180 ABS against 30,721; over the other nine plans the ABS is the same (347,759 at
150 s, 347,802 at 300 s).

A part that ends without any plan is still solved again with four times the limit. The Earliest
plans keep 300 s: they are a different model (no limit on ABS or gilda, any number of spheres in a
step) and were not measured.

### Judging a plan run

The story cost picks the best of a plan's runs, and it is the solver's own measure: a rule change
moves it by construction, and a run can win it by a fraction of a percent while the plan is weaker
to play. Whether a re-solved plan should replace a released one is a second question, answered
with numbers the solver does not optimise (`pnpm plans:compare`, `scripts/planner/plan-measure.ts`):
ABS, gilda, earning effort, the ABS and gilda beyond what the story pays, the weapon's strength at
the end of chapters 2–6 (its eight element stats added up) and the chapter each wanted ability
arrives in.

How to run and judge one:

1. A quiet machine: solves are limited by the clock, and anything else running (a game, a build,
   benchmarks) gives worse plans without any error. Four solves at once is what the four fast
   cores take.
2. `pnpm plans <keys>` without `--replace`, so a file only changes when a run beats the committed
   plan under the current rules. Each plan is written when its last run ends.
3. `pnpm plans:compare` shows every changed plan against the last commit. Keep the plans you may
   not take in a folder outside `data/generated/plans` (`--from <folder>` compares such a folder
   with the working tree).
4. Replace a plan only for a clear gain. Everyone following a copy of it is told that a newer
   version exists, and a plan that is merely different is not worth that. What counted as no
   gain in December 2026: a story cost within about 2% (different cut layouts of one route
   differ by more), ABS and gilda traded for each other, strength moved from one chapter to
   another. What counted: clearly less ABS or effort at the same strength, or abilities
   chapters earlier at about the same cost.
5. Look at the steps of the plans that are to change (`plan-tree.ts`, or the plan's page), and
   run `pnpm test` and `pnpm e2e` before committing them.

Two things the numbers of a run have hidden before. A rule that lowers effort may do it by
leaving chapters 3 and 4 empty: the strength columns show it, the story cost does not (see "Early
abilities"). And an item or coin can land where gilda is short: `farm` is the gilda beyond the
story's, most of it in chapter 2.

**The run of December 2026.** After the rules of this round (ability coins from chapter 4 in
Balanced plans, 5,000 for an item straight on a weapon on the way, an early part of a route not
asking for an ability a later weapon brings), every Balanced and Earliest plan was re-solved.
Ten of eleven Balanced plans beat their committed plan by story cost, by 0.15–3%; measured as
above they were, together, 1.8% less ABS, 3.5% more gilda (the coins), the same effort and 5–17%
stronger at the end of chapters 2–4, with Dark a chapter earlier. Only Flamingo was a clear gain
(26% less ABS), and only it was replaced. Of the Earliest plans, which buy their coins in
chapter 2, eight were replaced (Dark and Durable in chapter 2 instead of 5–7, five of them
cheaper as well) and two were not (Griffon Fork and Last Resort: about a fifth more ABS). The
nine replaced plans together: ABS 438,306 → 421,290, gilda 352,910 → 362,870, effort 728 → 713.

So the committed plans are of two generations. Flamingo Balanced and the Earliest plans of Dark
Cloud, Five-Star Armlet, Flamingo, Grade Zero, Island King, Love, Sigma Bazooka and Supernova
are from this run. The other ten Balanced plans, and the Earliest plans of Griffon Fork, Last
Resort and Legend, are from before it: they have no coins, and two have an item or two straight on a weapon on the way (Supernova Balanced, Last Resort Earliest). Grade Zero Earliest, from this run, has one Rolling Log on Drill Wrench that it does not need (left from its first pass, when such an item cost 1,000). That is not a fault to fix: they were compared with what the current
rules give and kept. A later run compares against them the same way.

## The planner page

`/tools/planner` runs the same planner in a worker: target and start, required stats, abilities
(with a help popup), then the options. "How to plan" comes first, as it decides what the rest mean:
"Follow the story" (the default; the story rules, at least +4 before each build-up: always least
ABS, weighted by effort, within the gilda the story pays) or "Free build" (the cheapest build with
the items and shops there are by a chapter; only here "Optimise for" (ABS, gilda, steps) and a
gilda budget). The finished weapon can be given a least durability (`finalDu`): only then does the model track durability (+1 a level, what items add, kept through build-ups up to each weapon's maximum; what spheres add is left out, so the model's durability is a lower bound of the simulator's). The chapters: "Start in" and "Finish by" when following the story (the content the
plan may use, kills included, is up to its finishing chapter; a chapter before the target can be
reached from the start weapon, `earliestChapter`, can't be picked), "Items and shops available
by" for a free build: there the chapter limits items, shops, side weapons and coins only, and every
build-up is open whatever enemies it needs (`killsBy` in `plan.ts`), so any chapter can be picked. Then the items to synth
(everyday, crystals, gems; gems make it a chapter 8 plan, both chapters included) and the search
time (Quick 15 s, Thorough 30 s, Best 60 s, Excellent 120 s per route; twice that when following
the story). It starts at chapter 2 or later (Conda's Goods).

**A plan from a later chapter.** With "Follow the story", "Start in" makes a plan for a
weapon taken up part-way through the game (`ProgressionOptions.fromChapter`). Nothing is placed
before that chapter, the start weapon may be bought or invented as late as that, and the plan has
only what the story pays from that chapter on, with the 30% grinding on that: what the story paid
before is counted as spent (`spentBefore`), on the weapons the player was using. The guide's
steps are split and placed the same way (`splitStepsEarly` and `placeResult` take the chapter).
Such plans are solved on request and never kept as built-in plans: there would be seven more for
every weapon and kind.

## Decisions and what came of them (December 2026)

The round of work of December 2026 is built; its rules and measurements are in the sections
above. The experiments behind the numbers are on the branch `planner/sphere-lab`
(`scripts/planner/sphere-*.ts`).

| Decision                                                              | Where it is described                     |
| --------------------------------------------------------------------- | ----------------------------------------- |
| A step's chapter is a recommendation in the guide                     | "Built-in plans"                          |
| The solver weighs ability coins against carrier weapons by cost       | "Ability coins"                           |
| Plans for starting in a later chapter are solved on request, not kept | "The planner page"                        |
| Several weapons together: a combined plan from the existing plans     | "Combining plans", under "Built-in plans" |
| A re-solved plan replaces a released one only for a clear gain        | "Judging a plan run"                      |

Not built, on purpose: the making of one side weapon spread over two chapters when plans are
combined (see "Combining plans").
