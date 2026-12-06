// Adds every tick id the app can record today to data/released-ticks.json, the list of ids users
// may have progress stored under (see src/lib/ticks.test.ts). Run it when the game data gains
// something to tick; every push to main is a release, so the list is complete in every commit.
//   pnpm ticks:released            add the new ids
//   pnpm ticks:released --check    say what would be added, write nothing
// Never removes an id: one that is gone from the app stays listed, and the test then asks for a
// rename (TICK_RENAMES) or a retirement (TICK_RETIRED) in src/lib/gamedata/ticks.ts.
import { readFileSync, writeFileSync } from "node:fs";
import { exportGameData } from "./db/export.ts";

const check = process.argv.includes("--check");
const file = new URL("../data/released-ticks.json", import.meta.url);

// The ids come from the exported game data: make it first, as the tests do.
exportGameData();
const { allTickIds } = await import("../src/lib/all-ticks.ts");

const released: string[] = JSON.parse(readFileSync(file, "utf8"));
const known = new Set(released);
const added = allTickIds().filter((id) => !known.has(id));

for (const id of added) console.log(`  ${id}`);
console.log(
  `released tick ids: ${released.length}, new: ${added.length}${check && added.length ? " (not written: --check)" : ""}`,
);
if (!check && added.length)
  writeFileSync(file, JSON.stringify([...released, ...added].sort(), null, 2) + "\n");
