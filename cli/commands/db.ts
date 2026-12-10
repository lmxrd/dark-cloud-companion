// `cli db`: the game database, drizzle/game.db (CONTRIBUTING.md, "Game data"): `check` its rules,
// `export` it into the app's data files in src/gamedata/ (dev, build, typecheck and the tests export
// it themselves), `ticks` the tick ids it brings into data/released-ticks.json.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { defineCommand } from "@stdx/cli";
import { DB_PATH, exportGameData, OUT_DIR } from "../../scripts/db/export.ts";
import { checkDatabase } from "../../scripts/db/rules.ts";
import { ticks } from "./ticks.ts";

const check = defineCommand({
  name: "check",
  description: "Check the game data for broken links and cross-row rules; fails on any problem",
  run({ stdout, stderr }) {
    const db = new DatabaseSync(DB_PATH, { readOnly: true });
    const problems = checkDatabase(db);
    db.close();
    if (problems.length) {
      stderr(`${problems.length} problem(s) in ${DB_PATH}:`);
      for (const p of problems) stderr(`  - ${p}`);
      return 1;
    }
    stdout(`${DB_PATH}: no problems`);
  },
});

const exportCommand = defineCommand({
  name: "export",
  description: "Write the app's data files in src/gamedata/ from the database",
  run({ stdout }) {
    const written = exportGameData();
    const bytes = written.reduce((n, p) => n + readFileSync(p).length, 0);
    stdout(`game data: ${written.length} files, ${Math.round(bytes / 1024)} KB in ${OUT_DIR}`);
  },
});

export const db = defineCommand({
  name: "db",
  description: "The game database: check it, export it for the app, list its new tick ids",
  commands: [check, exportCommand, ticks],
});
