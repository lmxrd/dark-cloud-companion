// The local command-line tool (`pnpm cli`): one root command, a module per command under
// commands/. Built with @stdx/cli (commands, flags, help) on @std/cli.
import { defineCommand, runCommand } from "@stdx/cli";
import { setupScriptLogging } from "../scripts/log.ts";
import { baseline } from "./commands/baseline.ts";
import { combined } from "./commands/combined.ts";
import { compare } from "./commands/compare.ts";
import { db } from "./commands/db.ts";
import { icons } from "./commands/icons.ts";
import { plans } from "./commands/plans.ts";
import { ticks } from "./commands/ticks.ts";
import { tree } from "./commands/tree.ts";

export const cli = defineCommand({
  name: "cli",
  version: "0.0.0",
  description: "Georama Workshop's local tools",
  helpOnEmpty: true,
  commands: [plans, compare, combined, baseline, tree, db, ticks, icons],
});

if (import.meta.main) {
  // Logs go to standard error, from LOG_LEVEL up (info by default; debug for every solve).
  await setupScriptLogging("info");
  // runCommandExit exits through Deno, which Node doesn't have.
  const code = await runCommand(cli, process.argv.slice(2), {
    // @stdx/cli reads flags' environment variables through Deno unless given `env`.
    env: (name) => process.env[name],
  });
  process.exit(code);
}
