# Georama Workshop

An unofficial companion web app for **Dark Chronicle (Dark Cloud 2)**, made to be used on a phone while playing. It is a static site: everything you track stays in your browser, and it works offline once loaded.

It is published at <https://georamaworkshop.net/>.

## Features

- **Home** – your playthrough at a glance: the chapter you are in, a short list to set up a new playthrough, the guides you follow, every chapter's collectables and the tools you use most.
- **Tracking** – follow your playthrough one chapter at a time: each chapter is one timeline of its moments in the story's order (dungeon floors, what comes between them, and your weapon plans' steps where they fit), with its collectables (scoops, photo ideas, inventions, power-ups, Georama, recruits, badges), medals, floor facts and missable warnings. Your guides sit beside it, each shown on its own with a tap, with what your weapon plans cost against the story. Progress counts only what you switched on; the story is on by default.
- **Guides** – everything you can follow: the story, built-in weapon guides and your own guides, plans and collections. There are two built-in guides per final weapon: a **Balanced** guide that follows the story (each step placed in the chapter it can be done, with the ally to bring, what each sphere passes on and the enemies a build-up needs) and a **Gilda max** guide with the best path when money is no object (everything on sale at the end of the game, gems and coins too). A weapon guide also shows as a map of its steps with each step's stats, or a detailed map of every sphere and item that goes in. Start a built-in weapon guide to follow it: that makes your own copy, which stays as it is when the app's guides are updated. Write your own guides (notes placed on the story) and weapon plans, follow several plans together as a collection, and export any guide, plan or collection, built-in ones too, as one JSON file to import elsewhere.
  - **New** – **Generate a plan**: a weapon plan from any start weapon to any end weapon (existing or custom), the way the built-in plans are made: along the story, chapter by chapter, within what the story pays, finished by the chapter you pick; or Gilda max, the least ABS when money is no object, every item on sale and every build-up route tried, in chapter 8 or over the chapters you pick. Save the result as a guide or edit it.
  - **Write a plan** and **Write a guide** by hand; Edit in a guide's or plan's menu changes one of your own; **Make a collection** opens Collections.
- **Tools**
  - **Compare plans** – weapon plans side by side.
  - **Collections** – guides and weapon plans followed together with one switch, the plans fitted to the story or kept as written.
  - **Shopping list** – add inventions, Georama parts, build steps or items and get one list of what to buy, grouped by shop.
  - **Synth sphere calculator** – what a filled sphere passes on.
- **Compendium** – a page for every weapon, item, enemy, monster, Ridepod part, shop, person, fish, invention, photo, Georama part, town, dungeon, floor and ability, linked to each other; lists to browse and compare them, and build-up maps; the Ridepod build calculator (the core a set of parts needs and the XP it costs) the Monsters page (each badge's level, evolutions and rewards) and the Spheda tracker; and a search across everything.
- **Profiles** – several playthroughs side by side, with JSON export and import.

## Offline and your data

Your progress, guides and settings are stored in your browser (`localStorage`) and never leave it; export a profile from Settings to back it up or move it. After the first visit the app works offline. Database pages are saved when you open them; Settings → Offline database saves all of them at once.

## Run it yourself

```sh
pnpm install
pnpm dev
```

Node 26 (the LTS release) and pnpm 12. Setting up, the checks and how the game data and built-in plans are maintained: [CONTRIBUTING.md](CONTRIBUTING.md).

### Deploying

`pnpm build` writes a static site to `dist/`; any static host works. Set `PUBLIC_SITE_URL` to the final URL: its path becomes the site's base (a Netlify production build takes its address from Netlify). The Dark Chronicle pages are under `/dc2`; the root leads there while it is the only game. Canonical links, link previews and `robots.txt` always name the app's own address (`SITE_ORIGIN` in `src/lib/app/site.ts`), whatever host a build is for; change it when you publish a copy of your own. The sitemap (`sitemap-index.xml`, by `@astrojs/sitemap`) is written by builds that know their address. Recommended headers: `Cache-Control: no-cache` for `sw.js`, long-lived caching for `_astro/*` (hashed file names), and `application/wasm` for the planner's solver file.

## Documentation

- [CONTRIBUTING.md](CONTRIBUTING.md) – setup, commands, checks and workflows.
- [AGENTS.md](AGENTS.md) – where things are in the code, the conventions that keep it working, and known pitfalls (written for coding agents, useful for anyone changing the code).
- [docs/planning.md](docs/planning.md) – how the weapon planner and the built-in plans work, and the measurements behind their rules.

## Credits and legal

Unofficial fan project, not affiliated with Level-5 or Sony Interactive Entertainment. Dark Cloud 2 / Dark Chronicle is © Level-5 / Sony Interactive Entertainment. The game data was cross-checked against the _Dark Cloud 2 Walkthrough_ v1.20 by Sky Render and the _Dark Cloud 2 Weapon FAQ_ v3.1 by JungleJim; none of their prose is reproduced. Licence: see [LICENSE](LICENSE).
