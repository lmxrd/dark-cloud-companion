# Contributing

Thanks for helping. Issues and pull requests are welcome: wrong or missing game data, bugs, and improvements to the guides, planner or database pages.

Read [README.md](README.md) for what the app does. Before changing code, read [AGENTS.md](AGENTS.md): it maps the code and lists the conventions every change has to keep (stored data, hydration, URL state, strings). How the planner works is in [docs/planning.md](docs/planning.md).

## Setup

Node 26 (the LTS release; `.nvmrc` names it for version managers, CI and Netlify) and pnpm 12 (`packageManager` in `package.json` names the exact version, and pnpm 11 or newer switches to it by itself).

```sh
pnpm install
pnpm dev
```

For readable diffs of the game database, run once:

```sh
git config diff.sqlite.textconv "echo .dump | sqlite3"
```

## Commands

```sh
pnpm dev              # dev server
pnpm build            # static site in dist/ (also writes the service worker)
pnpm preview          # serve dist/
pnpm fmt              # format (oxfmt); pnpm fix also applies lint fixes
pnpm check            # format check, lint (oxlint) and type check
pnpm typecheck        # type check only: tsc for the TypeScript files, astro-check for the .astro files
pnpm test             # unit tests (Vitest): logic, planner, game-data rules
pnpm e2e              # end-to-end tests (Playwright, Chromium desktop and phone); builds and serves the site itself
pnpm test:all         # check, test and e2e
pnpm build && pnpm lighthouse   # Lighthouse CI on a few pages of the built site (lighthouserc.mjs)
pnpm db:studio        # edit the game data (Drizzle Studio)
pnpm db:generate      # write a migration after changing src/db/schema.ts
pnpm db:migrate       # apply new migrations to drizzle/game.db
pnpm db:check         # broken links and cross-row rules in the game data
pnpm db:export        # write src/gamedata/ from the database (dev, build, typecheck and test do this themselves)
pnpm ticks:released   # add new tick ids to data/released-ticks.json (--check to preview)
pnpm plans            # generate built-in plans (see below)
pnpm plans:retouch    # tidy the committed plans' steps without solving them again (--check to preview)
pnpm cli              # the local command-line tool (cli/): pnpm cli plans <weapon> runs its planner (planWeapon; --builtin plans as the built-in Balanced plan does and replaces it in data/generated/plans/, --check to only report; reports to .local/planner/; LOG_LEVEL=debug logs every solve)
pnpm help:shots       # retake the help page's screenshots (src/assets/help/); commit them
```

`pnpm e2e` needs a Chromium for Playwright the first time: `pnpm exec playwright install chromium`.

## Before you open a pull request

- Run `pnpm check` and `pnpm test`. Also run `pnpm e2e` when you changed UI, routing, stored data, the service worker or the planner, and `pnpm build && pnpm lighthouse` when you changed page markup, titles or descriptions, or colours. Lighthouse CI uses Playwright's Chromium and fails when a page's SEO score is below 100 or its accessibility below 95; performance and best practices only warn. The reports (HTML and JSON) are in `.lighthouseci/reports/`.
- When a change alters what the help page (`/help`) describes or shows, update its text (`help.*` in `src/i18n/en.ts`) and retake its screenshots with `pnpm help:shots`.
- CI (`.github/workflows/ci.yml`) runs the same checks as four jobs side by side (format, lint and types; unit tests; end-to-end tests; Lighthouse, whose reports are kept as the run's `lighthouse-reports` artifact); a newer push to a pull request cancels the run before it. The site is published by Netlify, which builds the `main` branch itself.
- A unit test that runs a story solve takes its time limit: give it a file of its own (as `src/lib/planner/plan-story.test.ts`), since Vitest runs files side by side and the tests in one file one after another.
- In end-to-end tests open pages with `go()` and reload with `reload()` (`e2e/helpers.ts`): both wait until the page's islands answer clicks.
- Keep a pull request to one change, and say in its description what you could not verify (for example, something not checked in the game).
- Commit messages: one line saying what changed, in plain words.

## Game data

All game data lives in one SQLite database, `drizzle/game.db`, which is committed. The app never reads it directly: `pnpm db:export` writes JSON files into `src/gamedata/` (git-ignored), and dev, build, typecheck and test run it for you.

- Edit data with `pnpm db:studio`, then run `pnpm db:check` and `pnpm test`.
- Only facts go in: names, numbers, recipes, locations. No guide prose or advice, and nothing that can be calculated from other data.
- Notes are written in our own words, from the facts: where a photo is taken, what a scoop is a photo of, where a power-up lies. Never copy a guide's wording, never mention a guide ("the guides differ on…"), and never use a guide's own labels (its map codes, its names for parts of the walkthrough). Say only what is certain; where the sources disagree, leave the point out and raise it in the pull request. The game's own text (item, weapon and ability descriptions, the Scoop Memo) is kept as the game has it.
- Places are named by what the game calls them: a shop, a lab, the Time Gate. A section between the dungeon floors is named in the game's terms too ("Arriving in Sindain", "Rebuilding Veniccio").
- A thing is filed where it can first be had, never where a walkthrough happens to get it: the main walkthrough's order comes from the data alone. A recruit where recruiting opens; recruiting in Palm Brinks opens with the first Geostone, and a recruit who asks for a thing is filed where that thing can first be had; a Georama goal on the floor whose Geostone reveals it (`revealed_section_id` on the goal or its task); a monster badge no earlier than the Badge Box; a photo of a Georama part (`requires_georama_part_id`) on the first floor whose Geostone gives the part, or where building the town starts if that is later (a part the town starts with needs neither); a photo of something a Georama task restores (`after_georama_task_id`, a shop or lab in a future area, say) where the task can first be done, i.e. where the last of its goals and of the tasks it needs is; an invention where the photos of one of its recipes are all first in hand; a photo taken on the way to the next chapter at the start of that chapter. `towns.georama_section_id` is where building a town starts, which also opens the Time Gate to its future area: the app lists nothing in a future area before it (`lib/data.ts`). Story sections are points in the story, not visits: put a thing in the first one it can be had in.
- `pnpm db:check` enforces these where the data can tell (a thing in its section's chapter, part photos, inventions), and `src/lib/guide/main.test.ts` the rest (future areas, restored things). A power-up that is there earlier but should be left until later, because taking it then loses something (a Fruit of Eden in Starlight Temple, before Looking for the Wind Gem), keeps its placement and gets `take_after_section_id`: the walkthrough shows it where it is first there with a warning and nothing to tick, and ticks it after that section.
- Only a Geostone reveal in the town's own chapter places a goal (`georamaGoalSections` in `scripts/db/export.ts`). This is an exception made for Sindain: the fence around Firbits' House and a resident in a Straw House are revealed on chapter 6 floors (Scary Tree, Looking for the Earth Gem), but can be done in chapter 2. They are listed after I'm a Pixie, whose Geostone gives both parts, and the Golden Eggs (and with them the Golden Egg scoop, Gold Paint, Parn and Julia) after Grotesque Spider Lady.
- To change the schema, edit `src/db/schema.ts` (every column gets a doc comment), run `pnpm db:generate` and `pnpm db:migrate`, and commit the migration and `game.db` together. A test fails if they drift apart.
- If two sources disagree, say which you followed and why in the pull request.
- Progress is stored under ids from the data (a medal, a photo, an invention). `data/released-ticks.json` lists every id the app has been released with, and a test fails when one is missing from the app or from the list. Something new to tick: run `pnpm ticks:released` and commit the file. An id that changed or went away: add it to `TICK_RENAMES` or `TICK_RETIRED` in `src/lib/gamedata/ticks.ts`, so nobody loses a tick.

## Built-in plans

The built-in weapon guides are plans made by the planner, committed in `data/generated/plans/`. Builds and tests never re-solve them, so a planner change does not change them by itself. A user follows a plan by starting it, which copies it into their profile; re-solving a plan never changes those copies (they show that a newer version exists), so re-solving is safe, but each replaced plan shows that notice to the people following it.

```sh
pnpm plans                         # generate the missing plans
pnpm plans <target>/<variant>      # re-solve one plan (keys are in scripts/planner/plans.config.ts)
pnpm plans --all                   # re-solve every plan
pnpm plans:compare                 # the changed plans against the last commit: cost, effort, strength by chapter, abilities
pnpm plans:baseline [<target>…]    # every plan against JungleJim's recipe for its weapon
```

A plan file is `{ name, variant, guide, solution? }`. Its `variant` is any name and gives it its column in the weapon builds table (Balanced and Gilda max first, the others after, under their name in the strings, `guides.kind.<variant>`, or as written); with the plan's target it is also its key in `scripts/planner/plans.config.ts` (`<target>/<variant>`), when it has one there. The solver's plans are in `data/generated/plans/`. Plans written by hand from a guide are in `data/manual/plans/` and are edited as files, never solved: so far JungleJim's (variant `junglejim`), the recipes of JungleJim's Weapon FAQ (v3.1, section 7; Island King from v2.4, which still has the recipes 7.2 and 7.3 it uses) written down step by step as the FAQ gives them, the baseline the other plans are measured against (`pnpm plans:baseline`; the CLI planner sets its plans beside them too). Items a recipe wins at Spheda are marked `found` and cost no gilda. The tests check plan files for their form only (`plans.test.ts`: the schema, the ids, a file for every configured plan); the simulator checks the solver's plans when they are made, and a plan it disagrees with (a hand-written one, say) is still shown, with a warning on its page.

A Balanced plan is solved in parts of its route, once for each way of cutting the route (up to four runs), and the best run is kept. Options: `--runs n` (at most n runs per plan), `--jobs n` (solves at once, default 4; more at once leaves each one far less done in its time limit), `--replace` (ignore the committed plan after a change of rules) and `--new` (keep the old guide and add a new one). A plan file only changes when a run beats the committed plan. A run that fails does not stop the rest: the failed runs are listed at the end, and the command exits with 1 when a plan got no valid new plan. Solving takes minutes per plan. A re-solved plan replaces a released one only for a clear gain: run `pnpm plans:compare` and read "Judging a plan run" in [docs/planning.md](docs/planning.md) before committing any (a plan that wins by a hair on the solver's own score can be weaker to play, and everyone following a copy is told a newer version exists). Review the guides in the app before committing them (or in the terminal: `pnpm exec tsx scripts/planner/plan-tree.ts <target>/<variant>` prints a plan as a tree); what "better" means is in [docs/planning.md](docs/planning.md).

## Planner benchmarks

```sh
pnpm exec tsx scripts/planner/bench.ts profile
pnpm exec tsx scripts/planner/bench.ts start <weaponId> [root|optimal]
pnpm exec tsx scripts/planner/bench-time-limits.ts [--limits 300,150] [--variant balanced] [--out runs.jsonl]
```

`profile` times the heaviest realistic requests (every final weapon from its line's root weapon); `bench-time-limits.ts` compares the built-in plans at several solver time limits, solved as the generator solves them (every cut layout of a plan, four runs at once) and scored the same way; it takes hours for all plans, and with `--out` it can be stopped and continued. Re-run them after touching the solver settings.

## What not to commit

- `.local/` (git-ignored): the source guides and working notes. Never commit text from the guides.
- Generated files: `src/gamedata/`, `src/data/plans.json`, `dist/`, test reports.
