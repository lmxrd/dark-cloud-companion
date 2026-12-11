// `cli db ticks`: adds every tick id the app can record today to data/released-ticks.json, the list
// of ids users may have progress stored under (see src/lib/gamedata/checklist/all-ticks.test.ts). Run it when the game
// data gains something to tick; every push to main is a release, so the list is complete in every
// commit. Never removes an id: one that is gone from the app stays listed, and the test then asks
// for a rename (TICK_RENAMES) or a retirement (TICK_RETIRED) in src/lib/gamedata/checklist/ticks.ts.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCommand } from "@stdx/cli";
import { ROOT } from "../../integrations/plans.ts";
import { exportGameData } from "../../scripts/db/export.ts";

export const ticks = defineCommand({
  name: "ticks",
  description: "Add the tick ids the app can record today to data/released-ticks.json",
  examples: ["cli db ticks", "cli db ticks --check"],
  flags: { check: { type: "boolean", description: "Say what would be added, write nothing" } },
  async run({ flags, stdout }) {
    const file = join(ROOT, "data/released-ticks.json");
    // The ids come from the exported game data: make it first, as the tests do.
    exportGameData();
    const { allTickIds } = await import("@/lib/gamedata/checklist/all-ticks");
    const released: string[] = JSON.parse(readFileSync(file, "utf8"));
    const known = new Set(released);
    const added = allTickIds().filter((id) => !known.has(id));
    for (const id of added) stdout(`  ${id}`);
    stdout(
      `released tick ids: ${released.length}, new: ${added.length}${flags.check && added.length ? " (not written: --check)" : ""}`,
    );
    if (!flags.check && added.length)
      writeFileSync(file, JSON.stringify([...released, ...added].sort(), null, 2) + "\n");
  },
});
