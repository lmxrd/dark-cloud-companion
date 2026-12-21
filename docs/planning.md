# Weapon planning and the built-in plans

How the weapon planner works, how the built-in plans are made, and the measurements behind its
rules. The code is in `src/lib/planner/` (entry point `planWeapon`, `plan-weapon.ts`); the CLI
(`pnpm cli plans`) and the planner page (in a worker) run the same code.

## What a plan is

A plan takes one weapon along a build-up route to a target: each step the work on one weapon in one
chapter (levels, items synthed onto it, side weapons levelled, filled and synthed as spheres), and a
build-up step from each weapon into the next. The simulator (`simulate.ts`) is the source of truth
for the rules: every plan is checked by it, and a built-in plan is only written from a plan it
agrees with.

A plan is shown as a guide (`resultToGuide`, `guide.ts`): its steps placed on the story, in the
chapter the planner chose and at the section where what each step uses can first be had.

## Building up, as the game does it

The rules the planner and the simulator follow when a weapon is built up into the next one
(`buildUp`, `buildUpRequirements` in `src/lib/weapons/mechanics.ts`, from JungleJim's Weapon FAQ and
checked against its worked example in `mechanics.test.ts`):

- **The bonus.** Each stat gains a tenth of the new weapon's base value for it, rounded down
  (`buildUpBonus`): Drill Wrench's base Attack of 16 and Smash of 10 add 1 each, so a Battle Wrench
  at Attack 20, Flame 19, Smash 19 and Beast 19 becomes a Drill Wrench at 21, 19, 20 and 19.
  Durability gains nothing (its build-up base is 0) and keeps what the weapon had. Every stat is
  then capped at the new weapon's maximum. The bonus grows with the new weapon's base stats, so it
  shows most on Attack and on the later weapons.
- **The requirement.** Each stat must be at least the new weapon's base minus that bonus, so that
  the bonus lifts it to the new weapon's base or past it. Some build-ups also need certain enemies
  killed with the weapon (`requiresKills`). The "needs" marks on a plan's stat bars are this
  requirement.
- **What carries over.** The stats (with the bonus), the SP left and the abilities, merged with the
  new weapon's own: an ability cancels its opposite (`OPPOSITES`) rather than both being kept, and
  one already there doesn't stack. The level goes back to +0, with no ABS stored toward the next.

So a plan's stats after a build-up step include the bonus, and the planner counts on it: a weapon
is brought only as far as the requirement, not to the new weapon's base.

## Kinds of plan

The variant is the switch at the top (`VARIANT_RULES`, `variants.ts`): each has its rules and its
defaults (chapters, items, the floor, the schedule, route search, gilda, the abilities, the ally
bonus and the step solve's setup), so a target and a variant make a solid plan, and every other
option of `planWeapon` overrides a default. By default the target is finished maxed, all its
stats, durability among them (`endStats`; the planner's point sums leave durability out, and
`build.ts` plans it on its own, with its own row), with the eight abilities every plan carries (`DEFAULT_ABILITIES`). A plan written by
hand, as JungleJim's, has a variant of its own in the app but no rules: the planner never makes it.

- **Balanced** (`variant: "balanced"`, the default): follows the story. Work starts in chapter 2
  (no ally-dependent work before; a later start with `fromChapter`), each chapter spends only what
  the story has paid by then, gilda included, and the target is finished by the end chapter (7 for
  the built-in plans, `toChapter`). Bought everyday items only (one +2 item per stat, Power Crystal
  for Attack).
- **Gilda max** (`variant: "gilda-max"`): the least ABS when money is no object, then the least
  effort; gilda free (it only breaks ties, `gildaFree`, `leastAbs`). Every item sold that adds
  stats (`all`: of them the best each chapter's shops sell, no clothing, which doesn't stack).
  Every build-up chain to the target is planned and the best kept (`searchRoutes`, `allChains`).
  By default in chapter 8, where the coins and the gems are sold, the ABS ground from the start
  (`grind`). Over several chapters (`fromChapter`, `toChapter`) each chapter spends what the story
  pays and ends with a weapon strong enough for the next chapter's first floor (the schedule), as
  in a Balanced plan, without the floor. Its step solve is its own (`GILDA_MAX_SOLVE`: SP on the
  last weapon not charged for, the abilities placed before a build-up), measured on its eleven
  plans: 103,923 ABS against 138,439 with Balanced's setup. Measured against these defaults
  (2026-12-11): no level cap 1% more ABS, no ally 9% more, no abilities 3% less. In chapter 8
  every item sold gives the same plans as crystals and gems; it matters for a plan that starts
  earlier. Over several chapters a Gilda max plan can still cost more ABS than the Balanced plan
  (Legend, chapters 2 to 7: 48,744 with the floor against 47,616): with gilda free it pays in
  gilda early where Balanced levels and banks SP, and needs more levels later; the builder works a
  chapter at a time, so it doesn't see that.

## How a plan is made

1. **What the route needs** (`needs.ts`): from the target, maxed, back along the route. Each
   build-up's requirement is the least the weapon before must reach; build-ups that need kills fix
   the earliest chapter they can happen in.
2. **When things can be had** (`dates.ts`): the earliest chapter of every weapon on the route,
   every side weapon for a sphere, every item and coin.
3. **Building it** (`build.ts`, `buildPlan`): chapter by chapter, a step per weapon held, each a
   small HiGHS solve of its levels, items and spheres together. The next requirement is met at any
   cost; points that last to the goal are bought at a price in ABS (`POINT_PRICE`). Side weapons are
   filled for what the weapon needs, the cheapest each step, from a catalogue of side weapons
   levelled and left empty (`templates.ts`; one built up from a cheaper one, such as a True Battle
   Wrench, is costed by a small solve of its chain, `solve.ts`). Abilities come from the sources in
   `ABILITY_SOURCES` (a sphere of a side weapon that carries the ability, or its coin), never where a
   later build-up would cancel them.

The builder is deterministic: each step's solve has a work limit (`SOLVE_LIMIT`) and a fixed seed,
not a time limit, so the same options always give the same plan. It makes a plan once, the one
way the variant's rules give, not the best of several (asked for in December 2026): with the
variant's setup of the step solve (`SolveSetup`: in Balanced plans, `SOLVE_SETUP`, the abilities due
placed before the solve and SP on the last weapon free in the chapter it is finished in; Gilda max's
its own, `GILDA_MAX_SOLVE`) and coins as soon as sold, a first pass with the usual
levelling and then the plan with its levels looked ahead (`runsPerPlan` counts the passes). The
best of several setups and late coins (`runs`, removed 2026-12-11) was never best everywhere,
measured 2026-12-11: filling one sphere at a time on the last weapon won for most of the ten
Balanced plans but made Island King from a Sword of Zeus in chapter 7 cost 300,464 ABS against
49,296. One run costs the Balanced plans about 6% more ABS than the best of 48; a built-in plan
takes 5–15 s.

**Balanced plans' setup** (2026-12-11). Of the sixteen setups, one run each, the abilities placed
first with SP on the last weapon free (`0010`) cost the least: 518,666 ABS for the eleven Balanced
plans against 530,937 with the abilities in the solve (`0100`, the setup before), 29% of the sets
fitting at 30% grinding against 27%, but Flamingo 50% dearer: holding its last weapon from chapter
4 of 5, every ability landed on it, which then levelled for their SP. Two rules fix that: the
abilities are chosen in the solve when the schedule holds the last weapon before the last chapter,
and the last weapon's SP is free only in the chapter it is finished by (neither alone gave
Flamingo back its 22,416). With both, 507,354 ABS, effort 433 against 449, 31% of the sets fitting
at 30% (sets of five 26% against 16%), every chapter end as strong; late starts (five weapons from
chapters 3 to 7) 9.3% cheaper, the dearest Island King from chapter 3, 8% more. A plan within one chapter (a start in the chapter it is finished by) keeps the setup
before, abilities in the solve and the last weapon's SP charged: Island King from Sword of Zeus in
chapter 7 cost 55,064 ABS otherwise, against under 50,000. Late starts choose their weapon as
before, but the cheapest start got cheaper: Grade Zero from chapter 5 now starts on Battle Wrench
(27,560 ABS) rather than Poison Wrench (32,552, outside `START_ALLOWANCE`), as it is bought far too
weak for chapter 5's first floor; Last Resort from chapter 6 still keeps Wild Cat over the cheapest,
Star Breaker.

**Search over the setups, tried and dropped** (2026-12-11; one run kept, as asked): rollouts chose
the step solve's setup chapter by chapter by finishing the plan each of the sixteen ways (about ninety
builds a plan, 1–3½ minutes) and kept the best: 481,588 ABS over the eleven Balanced plans against
530,937, 36% of the sets fitting the story against 27%. That is the best of many runs again, so the
plans stay one run. A route-wide LP's prices in the step solve (one run, steered by the old whole-route
solve's prices without its integer work) made every measure worse (550,131 ABS, 25% fitting): its
relaxed plan, built from fractions of many side weapons, is not one the step-wise builder can follow.

Two work steps on one weapon at one section that the guide's merge of stages keeps apart (`asStrong`:
the weapon as strong right after the joined step) are joined by the guide's last pass
(`joinSameSection`, `src/lib/planner/to-guide/join.ts`) by Combine plans' rule (the whole plan ends as good for
no more ABS), so that a plan fitted on its own is the plan as made.

### Rules

- **Spreading the work** (`RULE`): every chapter spends the same share of its ABS pay, the smallest
  share that finishes by the end chapter.
  With the route schedule (Balanced plans), the plan's line says so instead (`SCHEDULE_RULE`):
  each chapter ends on a weapon strong enough for the next chapter's first floor, and only the rest
  is spread this way. Rising cost was tried again with the schedule (2026-12-11): within the share
  it changed almost nothing (515,803 ABS against 513,868, 31% of sets fitting either way); allowed
  past the share it cost 4,000 ABS more and a point of fitting sets. The quiet chapters it was
  meant to fill come from the route (the weapon held is near its cap and its next build-up not yet
  open), so it stays off.
- **Rising cost** (`rising`, `risingFloor`; not with the route schedule): each chapter costs at
  least what the one before did.
  Chapter 6, short and just before 7, costs at least chapter 4's and three quarters of chapter 5's.
  What a chapter would leave goes into stats or levels on the weapon held.
- **A floor for the weapon held** (`floor`; `BALANCED_FLOOR`, a third, in Balanced plans): its
  least stats at the end of each chapter but the last, as a share of its own maximum. Its Attack is
  also at least what the next chapter calls for, up to the weapon's own maximum: the Attack at
  which the median enemy of its first floor takes at most four of its full combos (`GOAL_COMBOS`;
  three until 2026-12-11, `attackGoal` in `schedule.ts`, `medianHits`; elements left out). Four
  combos lowered the goals by about 8% (chapter 4's first floor from 41 to 38 for a sword), not a
  quarter: enemies' defence takes a share of each hit. The plans came out 0.2% cheaper, as strong
  at every chapter end measured at three combos. It was asked for to make chapter 3 lighter (the
  plans spent 71% of its ABS pay on average, 15% from chapter 5), which it did not: that is the
  floor below, every stat of a weapon just built up into raised to a third of its maximum in a
  chapter that pays 8,582 ABS. Without the floor, chapter 3 took 53% and chapter 2 42% (93% with
  it), but the work moved to chapters 5 to 7 and 29% of the sets fitted against 31% (68% of the sets
  of four against 87%); with a sixth, 26%. The first floor, not the whole chapter, and the
  median, not the average (both asked for 2026-12-11): a weapon is good enough for a chapter when it
  manages the chapter's start, and it grows through the chapter; a few tough enemies don't set the
  goal. Against the average: the same plans but Supernova's, 2,600 ABS cheaper, and 31% of the sets
  of plans fitting the story against 30%. A weapon whose maximum falls short of that builds up into the next one
  at the chapter's end.
- **The route schedule** (`schedule`, `milestones` in `schedule.ts`; Balanced plans): the weapon
  held at the end of each chapter but the last is set before the plan is built: the first on the
  route whose maximum Attack meets the next chapter's goal and that can be had by then (its
  build-ups' kills), or the furthest that can. The chapter reaches it, and the Attack goal, whatever
  the story has paid by then, grinding there if it must (a late start from chapter 6 still ends
  chapter 6 with a weapon fit for chapter 7); the rest of the work is spread by each chapter's pay
  as before, with no rising cost. Design and measurements in `.local/planner/route-schedule.md`.
  Measured over the ten Balanced plans (2026-12-11), one run each:

  | Plans                                          |     ABS | Ground before ch. 7 | Beyond three combos after ch. 2–6 | Sets that fit |
  | ---------------------------------------------- | ------: | ------------------: | --------------------------------- | ------------: |
  | 2026-12-10 (no Attack goal, best of runs)      | 462,215 |                   0 | 40/29/11/6/11%                    |           41% |
  | Attack goal on the whole chapter, best of runs | 488,658 |                   0 | 32/4/3/5/10%                      |           34% |
  | Attack goal on the whole chapter, one run      | 531,587 |                   0 | 32/3/3/6/10%                      |           27% |
  | Schedule, the whole chapter                    | 518,051 |               3,074 | 29/4/1/4/10%                      |           31% |
  | Schedule, the first floor's average            | 516,502 |                 245 | 40/8/3/5/11%                      |           30% |
  | Schedule, the first floor's median (the plans) | 513,868 |                 245 |                                   |           31% |

  ("Beyond three combos" here is over the whole next chapter, the plan measure until 2026-12-11.
  Measured on the next chapter's first floor, as now, the same rows read 7/10/5/6/0%, 3/0/0/6/0%,
  0/0/0/6/0%, 0/0/0/6/0%, 7/0/0/6/0% and 7/0/0/6/0%: in the plans, Grade Zero and LEGEND end
  chapter 2 with a Battle Wrench that leaves a third of chapter 3's first floor beyond three combos,
  and Last Resort and Sigma Bazooka end chapter 5 with a Dark Viper that leaves 30% of chapter 6's;
  the goal is the median enemy, the measure counts each.) Two rules that only moved build-ups earlier, without a schedule, fitted about as many sets
  (35% levelling for SP first, 32% building up at once) and were far weaker (25% and 18% beyond
  three combos after chapter 3).

- **Levelling the weapons on the way** (`lookahead`): a first plan levels each weapon to +4 before
  its build-up; its levels are then moved onto the route's cheapest levels, as JungleJim banks SP on
  the early weapons. That is done twice, the second time from the first lookahead plan's own
  levels, and the better plan kept (`LOOKAHEAD_PASSES`): the first plan's levels can be a poor
  guide (measured 2026-12-13: Supernova from Bell Trigger +3 held with no SP in chapter 4, 81,221
  → 73,073 ABS; no Balanced or Gilda max plan dearer, Legend 4% cheaper). A held start weapon's
  levels are its own: only the levels a plan adds to it are moved.
- **Caps**: weapons on the way kept to +6 (`maxLevel`, `--max-level`, a group's `maxLevel` in
  `builtin-config.ts`; `MAX_WAY_LEVEL`), a soft cap (`BEYOND_CAP`): when the levels are spread over
  the route a level past it is priced at twice its SP's ABS, so SP is banked there only where that
  is still cheaper, and in the last chapter a weapon short of what it needs levels past it rather
  than the plan not finishing (measured 2026-12-11: 1% less ABS over the Balanced plans, 27% of
  their sets fitting the story against 26%, and late starts a quarter to a third cheaper; prices
  1.5 and 1.25 dearer); the last with no cap but the game's (+99); a few spheres a step, more in later
  chapters (`sphereCap`), any number in the last chapter of a plan that cannot finish otherwise;
  Power Crystal (Attack alone) on the last weapon only.
- **Coins** (`coinsFrom`): an ability's coin costs 1,500 gilda, half of what the story has paid
  by the end of chapter 2, and bought then it leaves little for the items and spheres that make the
  weapon strong early. A plan buys them as soon as sold (`coinsFrom` sets a later chapter; Combine
  plans moves them within what the story pays). Measured over the ten Balanced plans (December 2026):
  coins from chapter 4 for all made the weapon 49% stronger at the end of chapter 2 for 5% more
  ABS, but plans went both ways (Sigma Bazooka 13% cheaper, Love 18% dearer), and coins from
  chapter 3 were no better than either. Combine plans can then bring a coin forward where a chapter
  has gilda left (`coinsAhead`).
- **Donny's coins** (`recruitLate`, `soldIn`): Woody Tailor's Dark and Indestructible Coins, the only
  coins sold before chapter 8, are sold only until Donny is recruited (recruiting him takes one of
  each), and no shop sells them after. By default a plan takes him to be recruited as soon as he can
  be, in chapter 2, and never buys them: Dark and Durable come from spheres (Soul Breaker, Cubic
  Hammer). `recruitLate` (the planner page's "Recruit Donny late", `--recruit-late`) recruits him
  late, so a plan may buy them from chapter 2 to 4 (`LATE_RECRUIT_CHAPTER`, as the shop guides list
  them), and a step that synths one says to buy it before recruiting him.
- **A later start** (`fromChapter`, `start`): no work before it, the start weapon as held, and only
  what the story pays from that chapter on. With no start weapon and no route, the start weapon is
  chosen (`startChains`): the longest chain from each weapon that can be bought or invented by then
  is planned and bought in that chapter. Of the plans within 5% of the least ABS
  (`START_ALLOWANCE`), the one whose start weapon is strongest where it starts is kept: its Attack as
  bought against what the start chapter's first floor calls for (`startStrength`), then the least
  ABS. The cheapest start is often far too weak for the chapter (Classic Gun from chapter 6: 6% of
  that Attack), while the ends of chapters hardly differ, since the schedule holds every start weapon
  to its goals. Measured 2026-12-11 on ten final weapons from chapters 3 to 7: the start weapon
  changes in 21 of 50, for 1.1% more ABS in all, its strength 0.46 → 0.57 on average (Grade Zero from
  chapter 3 on a Smash Wrench, 1.00, for 3.4% more than a Battle Wrench, 0.42; 3%: 0.6% more ABS,
  0.54; 10%: 2.9%, 0.66). 3–8 chains a plan, 10–30 s. A start in chapter 8 finishes there, with any coin on
  sale.
- **Gilda held at the start** (`startGilda`, the planner page's Start budget, `--start-gilda`): spent
  on top of what the story pays. Built chapter by chapter, a plan could spend it on early points
  that cost more ABS later (Sargatanas from chapter 3 on crystals: 19,992 ABS with none, 28,784
  with 10,000; Island King on crystals from the beginning: 42,736 with none, 44,720 with 20,000),
  so a plan that spends it is also planned without it and the better kept (`withoutStartGilda`):
  a plan within the story's gilda fits with more. With it each run takes about twice as long. When
  the start weapon is chosen, every chain is planned without it, and only those within
  `START_ALLOWANCE` of the least ABS with it, to choose among. Measured 2026-12-21 on ten plans
  with 10,000 to 20,000 gilda, against planning every chain with it: three as fast, the others
  1.5–3.6 times faster (Island King from chapter 6 on crystals, 13 chains: 21.4 s → 6.0 s, the
  same plan); six the same plan, two cheaper (Island King from chapter 5: 43,056 → 41,208 ABS;
  from chapter 4: 44,088 → 43,800), Grade Zero from chapter 5 40 ABS dearer for 11,310 gilda less.
  Plans on everyday items never spend it.

### Measured and dropped

- A greedy builder in place of the step solve: 15–20% dearer.
- Rule A (a floor by chapter against the final weapon's maximum) in place of the even share: as
  cheap (325,875 against 326,179 ABS over seven weapons), the same strength and ability timing,
  20% more earning effort.
- Other ways of levelling the weapons on the way (`bank`, `pass`, `pass-unneeded`): `bank` is
  cheaper for Supernova alone, the others no better than levelling to +4.
- A floor for the weapon held of none, a quarter and a half: a third keeps the weapon usable through
  the story for little more ABS.
- A side weapon made with as few kinds of items as possible (`clean`): no gain.
- Side weapons made ahead of the step that synths them: left to Combine plans, which suggests them
  for one plan or several, never part of a plan.

## Guides from plans

`resultToGuide` turns a plan into a guide (`stagesToGuide`, `src/lib/planner/to-guide/from-stages.ts`) and runs
the guide passes (`src/lib/guide/`):

- `splitStepsEarly` (`split.ts`): what can be done earlier on a weapon moves into an earlier step,
  where the cost still rises and the simulator agrees.
- `tidySpheres` (`tidy.ts`): the copies of one side weapon in a step share their items again
  (`packFills`, `fills.ts`), and a step's side weapons swap items so each holds fewer kinds.
- `levelsForItems` (`levels.ts`): a side weapon built up from a cheaper one is levelled instead of
  given items for that build-up where that costs less by the story's weights (`effortWeights`,
  `gildaWeights` in `story.ts`).
- `dropIdleSteps` (`idle.ts`): steps that do nothing are dropped.
- `placeOnSections` and `splitWithinChapters` (`sections.ts`, `split.ts`): each step to the section
  after which what it uses can be had, and what of a step can be had earlier in its chapter into a
  step there.

## Combining plans

Combine plans (`combinePlans`, `src/lib/plans/combine/combined.ts`) fits one or more plans to the story,
chapter by chapter, within what the story pays and the grinding the player accepts: the steps in
order, the plans taking turns, a step that fits only in part split, an ability's coin placed last
and moved to the plan's next work step while it can't be paid. It never plans again; the simulator
checks every change.

**Whose turn it is** (`turns`). While a chapter's pay lasts, a weapon short of the Attack the next
chapter's first floor calls for (the planner's goal, `firstFloorGoal`) goes first, the closest to it
first, so that as many weapons as can be are strong enough by the chapter's end; the others then by
how far through their plans they are (the least first). Until 2026-12-11 it was by that share
alone, every weapon as far through its plan as the others (`turns: "share"`), which, once several
plans were combined, left most weapons short of the next floor: over every set of the Balanced
plans at 10% grinding, 55% of the plans' chapter ends against 36% now (sets of three 20% against 9%,
of four 35% against 18%, of five 48% against 29%), with the same sets fitting (19%). The furthest
short first was worse (63%): it spread the pay so that each weapon ended just short. A weapon far
behind may wait a chapter or two while the others are made strong (in a set of eight, Last
Resort's Attack stays at 13 through chapters 3 to 5).

**Using what a chapter leaves over.** One switch on the page, "Use what a chapter leaves over" (on
unless the URL has `?ahead=off`; an experiment), turns on three passes; `combinePlans` takes them
one by one:

- **Coins ahead** (`coinsAhead`): a coin of a later step goes into the plan's last work step of a
  chapter that has gilda the story has paid and no step has used, the earliest chapter first; not
  before the coin is sold, and not where a build-up in between would cancel its ability (the
  simulator must give as good a build).
- **Levelling ahead** (`levelAhead`): the weapons held in a chapter with ABS the story has paid and
  no step has used get the levels of their next step, a level at a time in turns, as a step of
  their own marked with the chapter the plan has them in ("ahead of chapter 4").
- **Side weapons made ahead** (`makeAhead`): what a chapter has left when nothing else fits buys
  and levels the first side weapon of a plan's next step, in a prepare step; its last items and the
  synthing wait with the step.

Each uses only what the story has paid by every chapter up to the work's own (never the grinding
buffer) and no chapter the player has left; no other step moves.

## Items

The planner only uses items that can be bought (`itemAvailability` in `sources.ts`). The item sets
(`candidates.ts`): `everyday` (Balanced), `crystals`, `gems` (sold from chapter 8 only, so a story
plan uses them only there) and `all` (Gilda max's: every item sold that adds stats but clothing,
of them only those no other item sold as early beats in every stat and price). The planner page
lets a player tick any.

## Built-in plans

A Balanced and a Gilda max plan for every final weapon (`src/lib/plans/builtin-config.ts`: the
Balanced plans' routes, mostly the weapon guide's, and the abilities every plan's weapon ends with).
Each is a committed file in `data/generated/plans/`, independent of the code once made: builds and
tests never make plans again, they only assemble the files into `src/data/plans.json`.

```sh
pnpm cli plans make island-king --builtin                      # its Balanced plan, in place of the file
pnpm cli plans make island-king --builtin --variant gilda-max  # its Gilda max plan
pnpm cli plans make island-king --builtin --check              # compare only, write no plan
```

A `--builtin` run with no flag that changes the built-in options replaces the target's plan in the
tree (same guide id) when the simulator agrees with it. Any other run writes a standalone plan
beside them, to look at in the app, not for committing. The reports (what the route needs, the plan,
the plan compared with the committed one and JungleJim's) go to `.local/planner/`.

Flamingo's Balanced plan (`builtin-config.ts`: Turkey → Flamingo, finished by chapter 5) follows the
same rules as every other: a club fights like any weapon with the stats for it. Until 2026-12-11
it was the way up (`wayUp`), built in one pass with all the story had paid, the abilities on
Flamingo only, no floor and no durability goal: 15,864 ABS. By the Balanced rules it costs 22,416
ABS (of the difference, the floor about 3,000, maxed durability about 1,200, the rest the
chapter-by-chapter spread with the schedule), for a club as strong as the other plans' weapons at
the end of each chapter. Counted in with the other Balanced plans (`pnpm cli plans combined`, which
left it out as the way up), 26% of the 2,047 sets fit the story with it against 27% with the way up.

The Earliest plans were retired in December 2026 (`src/lib/guide/compat/retired.ts`).

### Judging a plan run

A plan that replaces a released one is what everyone who starts it from then on follows (copies already
started keep the plan as it was), so replace one only for a clear gain. `pnpm cli plans compare` compares the changed plan files with the last
commit by ABS, gilda, earning effort, grinding, strength at the end of each chapter and when the
abilities arrive (`src/lib/plans/measure.ts`); `pnpm cli plans baseline` sets every plan against
JungleJim's recipe for its weapon. Review the guides in the app (or with
`pnpm cli plans tree <target>/<variant>`) before committing them.

Strength is the share of the enemies of the next chapter's first floor (each as often as it is
met there; the first floor alone since 2026-12-11, as the Attack goal: a weapon is strong enough
for a chapter when it manages the chapter's start) that take more than three of the weapon's full
combos of plain hits from the weapon held at the end
of each chapter (`beyondCombos` in `src/lib/weapons/damage.ts`; less is stronger; an enemy it
cannot hurt counts as beyond). A combo is the weapon's `combo` hits (4 to 6 for wrenches and
swords), 5 for guns and armbands, which have none. It uses the game's damage formula as
DragonBlood87 measured it with a memory editor (GameFAQs, Dark Cloud 2 board, "The effects of
durability", 2016; `damage.test.ts` checks its worked examples): ⌈(Attack − Defense) × the weapon
kind's effectiveness⌉ × (1 + the sum over the eight element and monster stats of stat × 2/255 ×
(the enemy's effectiveness − 100%)), with each enemy's numbers from the bestiary. Attack is the
base the other stats multiply, so a weapon low in Attack barely hurts a chapter's tougher enemies
whatever its elements: the old measure, the eight element stats added up, left Attack out and
missed that (Grade Zero's Balanced plan ended chapter 2 on a True Battle Wrench at Attack 20, which
cannot hurt a fifth of chapter 3's enemies). A share is used rather than the average number of
hits, which those enemies dominate. The formula leaves out what changes from swing to swing (the
combo's own multipliers, charging, a gun's distance) and the abilities, so it compares weapons at a
point of the story, not exact hits.

The planner's Attack goal (the median enemy of the next chapter's first floor within four combos)
uses the same formula, worked out once for each chapter, damage kind and combo length when the game
data is exported (`firstFloorGoals` in `src/lib/weapons/hits.ts`, written to `attackGoals.json`,
read by `src/lib/weapons/goals.ts`): the planner runs in the browser, and the table is 2.6 KB where
the bestiary is 225 KB. `damage.test.ts` checks the table against the bestiary for every weapon.

What Balanced plans are for comes first in judging them: a fun playthrough, any set of them
followed together (Combine plans), every weapon maxed by the end of chapter 7. In order: finished
by chapter 7; combinable; the held weapon decent in every chapter, with its abilities early; little
busywork; then the least ABS and gilda. `pnpm cli plans combined` (`cli/commands/combined.ts`, `cli/planner/combined.ts`;
`--from <folder>` for a run kept aside) fits every set of the Balanced plans, one to all ten (1,023
sets), as the app does (what a chapter leaves over used) with 10% grinding (`--grind 30` for the
app's default; 10% since 2026-12-11, asked for: the 30% the app allows hid how much the plans
crowd each other), and reports, by the size of the set, how many fit (done by chapter 7, no chapter
grinding more than allowed), how much ABS they grind, and how strong the weapons are once fitted:
the share of the plans' chapter ends (2 to 6) whose weapon falls short of the Attack the planner's
goal asks for the next chapter's first floor, fitted together and each plan alone. Combine plans
moves a step that can't be paid yet to a later chapter, so a plan's weapon in a set is weaker than
alone: on the plans of 2026-12-11 (the step solve `0010` and the four-combo goal), 4% of chapter ends short alone, 8% in sets of two, 20% of
three, 35% of four, 48% of five, 55% over all sets at 10% grinding (46% at 30%), while 19% of the sets
fit at 10% (31% at 30%). Before that, measured at 30% on the plans of 2026-12-11: every set of up to three fits but two
in a hundred, 63% of the sets of four, 2% of those of five, none larger (30% of all sets; 41% on
the plans of 2026-12-10, before the Attack goal, the schedule and one run).

What limits combining is the plans' total ABS. Each plan spreads its work over the chapters (`RULE`),
so a set fits while its ABS stays under what the story pays by chapter 7 with the grinding allowed
(about 213,000 ABS; a plan costs about 46,000). Gilda never held a step back: with no limit on gilda
in Combine plans every set came out the same (and selling items makes up gilda easily). So ABS stays
the planner's score, with the early bonus. Scoring by earning effort instead (an ABS in chapter 2
is five times the fighting of one in chapter 4) moved work into the late chapters, where the plans
then collided: 4% more ABS and 37% of sets fitting, so it was not kept (2026-12-10).

### Against the old solver (December 2026)

The built-in plans were made by a MILP solver over a whole route until December 2026. Against its
plans, the new planner's Balanced plans spend 19% more ABS and 3% more gilda but never grind, with a
weapon 44% weaker at the end of chapter 2 and 31–45% stronger in chapters 3 and 4; its Gilda max
plans spend 13–74% less ABS on shorter routes, for up to a fifth more gilda. The solver took 6–8
minutes a plan, the new planner 10–30 s, so that it also runs in the browser.

## The planner page

Generate a plan (`/guides/generate`, in Guides' New menu) runs `planWeapon` in a worker (`worker.ts`, `client.ts`: `runPlanner`): a target,
where the player is now (start weapon, level, stats, abilities and chapter), the end stats
(durability one of them) and abilities, Balanced or Gilda max, and the item sets. The result is the player's own
guide, saved under Guides.
