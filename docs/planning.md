# Weapon planning and built-in plan generation

How the weapon planner works, what the built-in "story" plans optimise, how they are generated, and
the measurements behind the settings. Code lives in `src/lib/planner/` (model and rules),
`src/lib/guide/fromPlan.ts` (plans to guides) and `scripts/planner/` (generation).

The document is also where decisions about the planner are kept: each rule with its reason and the
measurement behind it, ideas that were tried and dropped, and, at the end, the changes that are
planned but not built.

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
continuous relaxation and solves the best few exactly; wanted abilities come from spheres of side
weapons that carry them, coins only as a fallback; finally a finished weapon a point short of its
target stats is topped up with items (levelling it for SP, to at most +5).

Exact solves stop at a time limit and keep the best plan found. Measured over all built-in plans
against 60 s per route: 10 s costs about 3% more ABS, 15 s about 2%, 30 s under 1%; below about
10 s solves often end without any plan (then one retry with 4× the time). Story plans solve a
route twice when the first plan simulates a point short (a second try with a 3-point margin), so a
Balanced plan can take several times its limit. The built-in Balanced plans get 15 minutes a solve:
cold, Island King still improved after 12–15 minutes.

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

- **Chapters.** Every stage gets a chapter (at most two after the earliest it can be done). It may
  only use the items, spheres, ABS and gilda available by the end of that chapter: the ABS and gilda
  from clearing each floor and fight once, plus a grind allowance (30%). No ally-dependent work
  before chapter 2, when the allies can be recruited.
- **Items.** Everyday +2 items by default (Conda's Goods, and Antidote Drink for Scale, as the
  weapon guide's recipes use, plus Knight Boots for Attack: no cheaper item gives Attack, and
  without one it can only come from more side weapons); "crystals" adds the +3 crystals.
- **Spheres are shells.** The model chooses what goes into each side weapon (to its SP), with an
  exact bound on the 60% transfer, so spheres carry what the main weapon needs.
- **Levels.** Weapons on the way are capped at +10, the last at +15.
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
- **Abilities** come from spheres placed where no later build-up brings the opposite, as early as
  they can (see "Early abilities").
- **Margins.** Requirements get a 1-point margin; a retry uses 3 and keeps a few SP spare.

### Rules and choices

A story plan follows fixed rules (`STORY_RULES` in `plan.ts`), the same for every plan; each was
added for a reason measured below. Only a few things are a plan's choice.

| Rule                             | Value                                                                                                                                                                                     | Why                                                   |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Grind allowance                  | 30% of what the story pays                                                                                                                                                                | a little grinding, not an insane amount               |
| Chapter delay (`delayCost`)      | 40,000 over all stages                                                                                                                                                                    | work happens as early as the story allows             |
| Level caps                       | +10 on the way, +15 last                                                                                                                                                                  | no over-levelling mid-game                            |
| Start weapon                     | bought, by chapter 2                                                                                                                                                                      | the weapon is used through the story                  |
| Effort weighting (`effortPower`) | 0.5                                                                                                                                                                                       | ABS counts by how hard it is to earn in its chapter   |
| Early stats (`earlyStatBonus`)   | 2 per point per chapter held                                                                                                                                                              | stats above the floor come earlier                    |
| Lost stats (`lostStatCost`)      | 5 per point lost to a cap                                                                                                                                                                 | spheres go where their stats fit                      |
| Items on the main weapon         | 1,000 each to halfway, then falling to 30 on the last step                                                                                                                                | the early SP count most: a sphere is worth some gilda |
| Stat floor                       | 0.5 of the weapon's maximum when leaving it, 2,000 per point short; Balanced: rising from 0.3 on the first weapon to 0.8 on the one before the final, and 0.1 lower 20,000 more per point | every stat rises along the way                        |
| Least level before a build-up    | 3,000 per level short                                                                                                                                                                     | soft, so the planner page always gets a plan          |

| Choice                                         | Where                                        | Values                                       |
| ---------------------------------------------- | -------------------------------------------- | -------------------------------------------- |
| Route                                          | `plans.config.ts`; the planner page searches | the weapon guide's route for most plans      |
| Item set                                       | both                                         | everyday +2 items, or crystals too           |
| Least level before a build-up (`buildUpLevel`) | `plans.config.ts`                            | 4; 5 for LEGEND, Supernova, Five-Star Armlet |
| Prepare steps (`prepareSpheres`)               | `plans.config.ts`                            | Five-Star Armlet only                        |

**Which rules matter (switched off one at a time).** The solver alone varies by
about ±3% ABS between runs (same settings, re-solved), so smaller differences are noise.

| Switched off                                                     | Effect                                                                                                                                                                                                                   |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Early stats                                                      | Dark Cloud 7% less ABS, but stats only just over the floor (lowest 47–56% instead of 51–97%): kept                                                                                                                       |
| Items on the main weapon                                         | the same ABS, but Island King got a stray stage with a stat at 0%: kept. At 30 each, seven plans still put a few cheap items on their first weapon, so it is now 1,000: SP matters more than a little gilda for a sphere |
| Floor cost 60 (was Grade Zero's and Five-Star Armlet's)          | within noise of 150: one value for all                                                                                                                                                                                   |
| Chapter delay 10,000 (until the chapter cap was removed)         | Island King drifted to chapter 8 (45,680 ABS); at 40,000 it finishes in chapter 7 for about 450 ABS more                                                                                                                 |
| Effort weighting in full (power 1, was the "least effort" style) | within noise on Island King and Dark Cloud, the same level pattern: removed                                                                                                                                              |
| Extra levels on built-up side weapons (`extraAuxLevels`)         | no gain (measured earlier): removed                                                                                                                                                                                      |

### What a story plan minimises

The objective adds up (in ABS-equivalent units):

| Term                        | What it does                                                   | Rule                                                                |
| --------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------- |
| ABS, weighted by **effort** | ABS spent in a chapter counts by how hard it is to earn there  | `effortPower`                                                       |
| Chapter delay               | every stage one chapter later costs this much in all           | `delayCost` 40,000                                                  |
| Early stats                 | each stat point a stage adds, per chapter to the end           | `earlyStatBonus` 2                                                  |
| Lost stats                  | each point lost to a cap (gains a weapon can't hold, At aside) | `lostStatCost` 5                                                    |
| Items on the main weapon    | each costs this (its SP is gone for good)                      | `mainItemCost` 1,000, from halfway falling to `mainItemCostLast` 30 |
| Stat floor                  | each point a stat is below its floor when leaving a weapon     | `statFloorCost` 2,000                                               |
| Early abilities             | each chapter of the first sphere bringing a wanted ability     | `keyAbilityCost` 20,000 (ABS Up, Wealth), `abilityCost` 5,000       |

**Effort.** The story pays far more ABS later: an ABS-paying floor or fight pays about 230 ABS in
chapter 2, 540 in 3, 1,100 in 4, 1,600 in 5, 1,750 in 6, 3,500 in 7. So 1,000 ABS is about four
floors of grinding in chapter 2 but a third of one in chapter 7. The weight of a chapter is its ABS
per floor relative to chapter 4 (chapter 2 ≈ 4.8, chapter 7 ≈ 0.3), raised to `effortPower`.
Without weighting (power 0) the cheapest plan levels the first weapon hard (Baselard +7) because a
level there costs few ABS, even though those ABS are slow to earn.

### Why effort power 0.5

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

Since the stat floor and the least level before a build-up, the two barely differ (within the
solver's noise on Island King and Dark Cloud), so only 0.5 is left.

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
waits rather than leave a weapon that lopsided. Earliest has only the 0.5 target: speed comes first,
and a stat it leaves low has nothing available yet to raise it.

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

Wanted abilities help the whole game, so the first sphere bringing each should come as early as it
can. The model picks that sphere's stage and charges its chapter: 20,000 a chapter for ABS Up and
Wealth (`keyAbilities`: 20% more ABS and 30% more gilda from every kill after, so practically a
rule), 5,000 for the others (early, but not at any price). The extra ABS and gilda they bring is
not counted in the story's budget. Abilities a weapon on the route brings need no sphere and cost
nothing.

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

## Built-in plans

Configured in `scripts/planner/plans.config.ts`, keyed `<target>/<variant>`, three per final weapon:

- **Balanced** (`<target>/balanced`): follows the story by the rules above, on a pinned route:
  mostly the weapon guide's (Last Resort and Sigma Bazooka on the route a free search found).
  Routes were tested against the longest chains (15-minute solves, story cost): Island King's and
  Love's winners replaced the guide's and the earlier search's routes (12% and 23% cheaper); the
  others' guide routes won or were within noise.
- **Earliest** (`<target>/earliest`): every step as soon as the story unlocks it, grinding as much
  ABS as it takes (`earliestSteps`: the ABS grind allowance is unlimited and a chapter's delay costs
  1,000,000, more than any plan's ABS), with the story rules otherwise (items and gilda by chapter,
  the item penalty). The route is searched. Every starred weapon but Flamingo needs chapter 7 kills
  before its last build-up, so no plan can finish before chapter 7; Earliest gets there with each
  weapon built up the moment it can be.
- **Gilda max** (`<target>/gilda-max`): the best path to the maxed weapon no matter the cost, without
  the story rules: any gilda, every item on sale as of chapter 7 (gems and coins too), a free route
  search, the same abilities, the least ABS. A coin counts from the chapter it can first be won at
  Spheda, which is often before any shop sells it.

Each is committed as `data/generated/plans/<guide id>.json`
(`{ name, spec, guide, solution }`, the solution being the next generation's warm start); the
guide id is the target plus a hash of its first content and never
changes. Builds and tests only assemble the files into `src/data/plans.json`; they never re-solve.

Generating (`scripts/planner/predefined.ts`):

```sh
pnpm plans                              # configured plans that have no file yet
pnpm plans island-king/balanced         # re-solve one (same id)
pnpm plans --all                        # re-solve every plan
pnpm plans --all --runs 3               # more runs per plan (default 2)
pnpm plans --all --replace              # after changing settings: take the best new run
pnpm plans island-king/balanced --new   # a new guide next to the old one (new id)
```

Each plan is solved `--runs` times in parallel worker processes, `--jobs` at once (default 4: a
solve sharing the machine gets much less done in its limit; Island King Balanced in 15 minutes ends
at an 8% gap alone, 35% with 8 at once). Balanced gets 900 s per route, Earliest and Gilda max 120 s;
runs differ a little. The runs and the committed plan are scored (`plan-score.ts`) and the best is kept:
valid first (simulator-clean, maxed, every wanted ability); then, for story plans, the least story
cost: the solver's objective recomputed from the guide with the plan's current settings
(`storyCost`: effort-weighted ABS, chapter delay, early stats, items on the main weapon, stat floor,
build-up levels), so a change of settings is judged fairly against the committed plan; then the
earliest finish chapter, the least earning effort, the least ABS, the earliest pace, the least
gilda. The committed file only changes when a run is better; `--replace` leaves the committed plan
out of the comparison.

Review regenerated plans in the app before committing them; `src/lib/guide/plans.test.ts` checks
that every plan is simulator-valid and reaches its goal.

## The planner page

`/tools/planner` runs the same planner in a worker: target and start, required stats, abilities
(with a help popup), item set (everyday or crystals), buyable-only, solve time (Quick 15 s,
Thorough 30 s, Best 60 s, Excellent 120 s per route; twice that when following the story), and
"Follow the story" (the story rules, at least +4 before each build-up). It starts at chapter 2 or
later (Conda's Goods).

## Planned changes (December 2026)

The plan for the next round of work. The sections above describe what the code does today; nothing
here is built unless it says so. When a part is built, its text moves up into the section it
belongs to and leaves this one. The experiments behind the numbers are on the branch
`planner/sphere-lab` (`scripts/planner/sphere-*.ts`).

### Goal

The Balanced plans are valid but tiresome to follow. Island King's has 35 synth spheres with 33
different recipes, steps with 15 side weapons, and sets of side weapons that are each a slightly
different mix of the same items. A Balanced plan is for building a weapon while playing casually,
so the aim is:

- few side weapons per step, with recipes that are easy to read;
- no pointless work: no empty spheres, no sets of near-identical ones;
- no more ABS, effort or gilda than today, and the same finishing chapter;
- a generator fast enough to try a rule on every weapon in minutes.

### Decided

| Decision                                                                  | Status                               |
| ------------------------------------------------------------------------- | ------------------------------------ |
| The start weapon is bought, never assumed owned                           | built; plans not re-solved yet       |
| Knight Boots are an everyday item, on the last weapon only                | built; plans not re-solved yet       |
| A plan finishes in the earliest chapter it can (7 for the final weapons)  | measured as a rule, not built        |
| Gilda counts by the chapter it is spent in                                | measured, not built                  |
| Copies of one side weapon share their items one material at a time        | measured, not built                  |
| At most three spheres per step on the way, none on the last weapon        | measured (flat 3 chosen), not built  |
| Items are not forced into lots of five; small counts are fine             | dropped after measuring              |
| Gilda max stays outside the story, takes chapter 8's shops; gilda is free | measured on three weapons, not built |
| Earliest means "as strong as possible as early as possible", literally    | measured on four weapons, not built  |
| The rising stat floor stays at 30% → 80%                                  | measured against 90%                 |
| The level cap on the way is +7 (was +10)                                  | measured, not built                  |
| A step's chapter is a recommendation in the guide                         | not built                            |
| The solver weighs ability coins against carrier weapons by cost           | after the main build                 |
| The club plan (Flamingo) may start in any chapter; its route is searched  | not built                            |
| Plans for starting in a later chapter are solved on request, not kept     | later                                |
| A party plan: five weapons, equal in strength, grinding from chapter 7    | later                                |

### The rules proposed for Balanced

| Rule                              | Value                                                        | Why                                                       |
| --------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------- |
| Solve in parts                    | a cut every two or three build-ups, best of a few layouts    | each part solves to the end; plans in minutes             |
| Cost per sphere                   | 500                                                          | a side weapon is work to get, level and fill              |
| Spheres per step                  | at most 3; no cap on the last weapon                         | a step stays a few side weapons' work                     |
| Finish                            | the earliest chapter a plan can finish in                    | the weapon is done for the last chapter                   |
| ABS by chapter (`effortPower`)    | 1 (was 0.5)                                                  | early ABS is the slow kind                                |
| Gilda by chapter                  | 0.5 per gilda at chapter 4's value                           | a few hundred gilda matter early, a few thousand late not |
| Chapter delay (`delayCost`)       | 20,000 (was 40,000)                                          | calmer pacing once parts solve to the end                 |
| Early stats (`earlyStatBonus`)    | 0.5 (was 2)                                                  | the same                                                  |
| Lost stats (`lostStatCost`)       | 30 (was 5)                                                   | spheres go where their stats fit; fewer empty spheres     |
| Items of one side weapon's copies | one material as far as a copy takes it, the rest in one copy | no sets of near-identical spheres                         |

The split of items is done on the finished step, for every group of copies of one side weapon
however they came to be there (one batch of the solver's, two of its stages on one weapon, a sphere
moved earlier), and is kept only when the simulator shows the build as strong at every step.

### The three variants

| Setting                     | Balanced                           | Earliest                                                          | Gilda max                                     |
| --------------------------- | ---------------------------------- | ----------------------------------------------------------------- | --------------------------------------------- |
| Idea                        | build as you play, little grinding | as strong as possible as early as possible, whatever the grinding | least ABS for the maxed weapon, any gilda     |
| Follows the story           | yes                                | yes                                                               | no: everything unlocked, you are in chapter 8 |
| ABS per chapter             | story + 30%                        | no limit                                                          | n/a                                           |
| Gilda per chapter           | story + 30%, priced by chapter     | no limit                                                          | no limit                                      |
| Items                       | everyday, with Knight Boots        | the same                                                          | everything sold by chapter 8, coins and gems  |
| Stats when leaving a weapon | rising floor, 30% → 80%            | the weapon's maximum, as far as the next weapon can hold them     | no floor                                      |
| Step timing                 | calm                               | each step when it unlocks                                         | n/a                                           |
| Route                       | one per weapon                     | the same route                                                    | searched                                      |

- **Earliest** today means "reach each weapon as soon as it unlocks", with the weapon left
  half-built (a soft 50% floor). It should mean each weapon at its maximum before the next
  build-up, except for stats the build-up would cut, with no limit on ABS or gilda: the grinding is
  the point, and the plan says how much.
- **Gilda max** changes only in taking chapter 8's shops, where the ability coins and the gems
  are sold. Gilda is free in this variant: it answers "what is the best build when money is no
  object", not "what is the least grinding". Measured on Island King, LEGEND and Grade Zero (solved
  to the end in seconds), the gems take over: 14,000–16,300 ABS instead of 33,000–45,400 and 6–7
  spheres instead of 19–22, for 920,000–1,400,000 gilda (Island King: 35 Diamonds, 20 Amethysts,
  9 Peridots), where the whole story pays 189,037. Its high levels on first weapons (LEGEND:
  Battle Wrench +20 for 3,664 ABS) are right for a player in chapter 8, where that is under one
  floor.

- **Ability coins.** Before chapter 8 only the Dark and Indestructible coins are sold (1,500 gilda
  each, from chapter 2). In the new plans Dark comes from a Soul Breaker sphere in chapter 5 and
  Durable from a Cubic Hammer in chapter 4 or 5 in eight of ten, and those side weapons carry 19–27
  items in most plans, so a coin rarely replaces one (Five-Star Armlet's Soul Breaker carries
  nothing; Griffon Fork's Cubic Hammer 5 items). What a coin can do is bring the ability a chapter
  or two earlier. With gilda priced by chapter the solver is to weigh coin against carrier itself
  (today a coin is only a fallback). Not measured yet.

- **The club is a special case.** Flamingo is the target because it is the best club at Spheda,
  not the end of its line (it builds up into Falcon and Albatross). Its plan is about the best way
  from a starter club to a maxed Flamingo with the eight abilities, not about a weapon used through
  the story, so the rule that the start weapon is had by chapter 2 does not apply to it: the solver
  compares Swan (invented from chapter 2 for 240 gilda, bought from chapter 3; it carries Fragile)
  and Turkey (invented or bought from chapter 4) and the plan starts when its club can be had. The
  club given at the Spheda introduction in chapter 3 is not taken as owned. The committed plan
  started from a Turkey it assumed owned; from Swan the plan finishes in chapter 5 as before, with
  five side weapons that carry only an ability (the club's stats fill quickly).

### The guide

- **A step's chapter is a recommendation**: when the step fits if you build as you play. A player
  who starts a plan in chapter 5 sees the steps for chapters 2–5 as things to do now, in order. The
  order of steps and what is unlocked stay real. Such a player gets a plan shaped for starting in
  chapter 2 (cheap side weapons early); a plan made for starting in chapter N is a planner-page
  feature for later.
- **Combined load**: with several plans switched on, what they ask for per chapter against what
  the story pays.

### A party plan

One weapon per type, all five equal in strength, for playing casually with heavy grinding from
chapter 7. Each weapon gets an equal share of every chapter's ABS and gilda up to chapter 6, then
the plan states how much grinding chapter 7 takes.

Five committed Balanced plans together (a sword, an armband, a wrench, a gun and a club) against
what the story pays:

| By the end of chapter | 2    | 3    | 4    | 5    | 6    | 7    | 8   |
| --------------------- | ---- | ---- | ---- | ---- | ---- | ---- | --- |
| ABS needed            | 519% | 192% | 149% | 177% | 132% | 128% | 55% |
| Gilda needed          | 521% | 216% | 149% | 192% | 129% | 152% | 95% |

In chapter 7 that is about 46,000 ABS (13 floors) and 62,000 gilda (29 floors' worth) more than the
story pays, so gilda is the resource a party plan has to be built around.

### What was measured

On the ten Balanced plans with a route, against the committed plans.

- **The whole-chain model does not finish.** Even with the bound on the ability cost (built, see
  "Tight bounds"), whole chains stop short: after ten minutes Island King is 13.6% and LEGEND 10.2%
  from the bound (25–40% before it), and their plans score worse than plans solved in four parts in
  86–106 seconds. So the committed 15-minute plans were nearer their best than the solver could
  show, and solving in parts is still the way.
- **Small differences below.** The runs in this section stopped within 1% of the objective (see
  "Stop rule", since changed). Differences of 1–3% ABS between two settings (cap schedules next to
  each other, cut layouts, lots of five, the level cap) are inside that and are not real
  differences; the larger ones are.
- **Solving in parts.** Each part starts from the weapon the part before ended with, with the ABS
  and gilda already spent and the chapter reached carried over; a wanted ability may be left for a
  later part at a fixed cost. A whole plan takes 3–8 minutes with ten running at once, and runs
  are repeatable to the ABS.
- **Cut layouts.** None wins for every weapon; the best of four per plan is 1.8% better in ABS than
  one layout for all. One layout broke Love outright, which the plan score caught.
- **Cost per sphere.** Without it: 3–9 more spheres a plan, 1,200–6,200 more ABS, more empty
  spheres.
- **Cap on spheres per step.** It removes the pile of small spheres in chapter 3 and stops the plan
  rushing its build-ups. A flat cap of 2 is too tight (about 100 Knight Boots, a chapter 8 finish).
  A cap on the last weapon pushes Attack onto boots (LEGEND and Supernova: about 120, and
  chapter 8), so the last weapon has none.
- **Cap schedules** (by the chapter a step is in: chapter 2 / 3–4 / 5–6 / 7 on; ten plans):

  | Schedule                  | Spheres | By chapter 3 | ABS     | Gilda by chapter 3 | Effort (floors) |
  | ------------------------- | ------- | ------------ | ------- | ------------------ | --------------- |
  | Committed plans           | 291     | 53           | 451,916 | 48,650             | 346.3           |
  | No cap                    | 192     | 58           | 424,450 | 46,030             | 345.5           |
  | Flat 3 (none on the last) | 181     | 52           | 401,140 | 40,460             | 325.9           |
  | 3 / 3 / 4 / none          | 184     | 54           | 405,140 | 41,310             | 341.3           |
  | Flat 4 (none on the last) | 187     | 54           | 408,120 | 41,500             | 335.4           |
  | 3 / 4 / 5 / none          | 188     | 52           | 410,514 | 42,020             | 329.0           |
  | 2 / 3 / 4 / none          | 191     | 64           | 411,669 | 51,810             | 350.7           |
  | 2 / 3 / 3 / none          | 182     | 54           | 415,536 | 44,100             | 348.5           |

  Any cap beats none by 3–6% ABS. Flat 3 has the least ABS and effort; flat 4 and "3 / 3 / 4 /
  none" score 1% better by the objective for 1–2% more ABS. A cap of 2 in chapter 2 costs the most
  effort and leaves more spheres and gilda in the first three chapters, not fewer: Poison and Steal
  each need a carrier there, so the stat sphere moves to chapter 3. Per weapon the best schedule
  differs (Supernova flat 3 by 3,000 ABS, Five-Star Armlet "3 / 3 / 4 / none" by 2,600).

- **The least level before a build-up is still needed.** Without it (seven weapons): 11.5% more
  ABS, worse on five (LEGEND and Supernova by 12,000), better only on Dark Cloud (2,150 less).
  The early levels are a cheap source of SP; with early ABS priced in full the solver skips them
  and pays for the SP later on costlier weapons.
- **The rising floor at 90%** instead of 80% (seven weapons): 4.6% more ABS (Island King 19%,
  Supernova 9%, the others within 3%). It stays at 80%.
- **A level cap of +7** on the way instead of +10 (six weapons): no measurable difference; no
  committed Balanced plan goes above +5 there. The cap becomes +7.
- **Earliest by its new meaning** (Island King, Grade Zero, LEGEND, Love; in parts, about a minute
  a plan): valid, finishing in chapter 7, four weapons deep in chapter 2 with 18,000–22,500 ABS of
  work there, where the story pays 2,666 (80–100 floors of chapter 2). 38–57 spheres against
  27–33; total ABS −10% to +54% on today's Earliest. That is taken literally: the plan states the
  grinding. The weapon before the last gets empty side weapons (five on Island King's Sword of
  Zeus): with every stat at its maximum a side weapon taken for Attack or an ability has nothing
  else to carry, and allowing Knight Boots on every weapon does not change it.
- **Finishing chapter.** Every route's last build-up unlocks in chapter 7, so nothing waits for
  chapter 8. Left free, the solver moves 2,300–8,900 ABS of the last step there, where a floor pays
  6,288 ABS against 3,512.
- **ABS weighted in full.** Early effort falls on every weapon tried at no ABS cost (Grade Zero
  33.2 → 26.2 floors).
- **Gilda by chapter.** A floor pays 267 gilda in chapter 2 and 2,144 in chapter 7. The plans spent
  2,500–3,900 in chapter 2, where the story has paid 3,024 in all. Priced by chapter, spending in
  chapters 2–3 roughly halves for 1,000–2,000 more ABS. Nearly all gilda goes on side weapons
  bought, not on the items in them.
- **Knight Boots.** Island King: 14% less ABS, 6 spheres on the last two weapons instead of 14.
  The plans use 0–107 boots on the last weapon (LEGEND and Supernova the most).

All of it together, committed → new over the ten plans:

| Over the ten plans | Committed | New     | With the best cut layout per plan |
| ------------------ | --------- | ------- | --------------------------------- |
| Spheres            | 291       | 182     | 177                               |
| ABS                | 451,916   | 402,631 | 395,463                           |
| Gilda              | 392,380   | 361,060 | 361,200                           |

Every plan is valid and finishes in chapter 7. Dark Cloud is the one clearly above its committed
plan (7% more ABS with its best layout); that plan uses four spheres in a step on the way, which the
cap forbids.

### Tried and dropped

- **Items in lots of five**: the same recipe then repeats through a plan, for 1.8% more ABS on
  average (Island King 4.7%). Wasteful where it isn't needed.
- **A cost or a limit on item types per sphere**: fewer small counts for little ABS, but slow
  (5–11 minutes a plan), and an ability carrier is left empty to save on its first type.
- **A cost for unused sphere SP**: the solver fills side weapons with Scrap of Metal, the cheapest
  item, far past what Lightning needs.
- **Side weapons at +5 or +10**: no gain, slower.
- **Look-ahead** (each part solved together with the next, only its own stages kept): the doubled
  parts don't finish, 1.2% more ABS, Love broken, three times slower. It also showed that with the
  calmer pacing a solver that sees far enough keeps the first weapon until chapter 5: if parts are
  ever made larger, the pacing weights need another look.
- **Attack items inside side weapons**: a sphere passes on a quarter of the side weapon's Attack
  unless it is the stronger weapon. On the way the main weapon is already at its Attack maximum;
  at the end it is far stronger than any side weapon one can buy (150 Attack at most).

### Open

Nothing that blocks building. To be fixed with it:

- **A stat cap counted over all copies together.** With a cap of 19 and +2 items, two copies of a
  side weapon are allowed 19 items where they hold 18; the last one's second point is lost. Once
  in the 177 spheres of the ten new plans (a True Battle Wrench with 10 Sturdy Cloth). The
  simulator applies the cap properly, so plans stay valid. The cap is to be counted per copy in
  whole items.

### Steps

1. Build solving in parts and the settled rules into the generator, Balanced first, then Earliest
   and Gilda max, with tests; move this section's text into the ones above.
2. Re-solve every built-in plan and review them.
3. The guide: the chapter as a recommendation, and the combined load.
4. The party plan.
5. Coins against carriers; a plan from chapter N on the planner page.
