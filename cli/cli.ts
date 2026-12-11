// The local command-line tool (`pnpm cli`): one root command, a module per command under
// commands/. Built with @stdx/cli (commands, flags, help) on @std/cli.
import { defineCommand, runCommand } from "@stdx/cli";
import * as z from "zod/mini";
import { en } from "zod/locales";
import { setupScriptLogging } from "../scripts/log.ts";
import { db } from "./commands/db.ts";
import { plans } from "./commands/plans.ts";
import { site } from "./commands/site.ts";

export const cli = defineCommand({
  name: "cli",
  version: "0.0.0",
  description: "Georama Workshop's local tools",
  helpOnEmpty: true,
  commands: [plans, db, site],
});

if (import.meta.main) {
  // Logs go to standard error, from LOG_LEVEL up (info by default; debug for every solve).
  await setupScriptLogging("info");
  // zod mini has no messages of its own: English ones, for a plans config that doesn't read.
  z.config(en());
  // runCommandExit exits through Deno, which Node doesn't have.
  const code = await runCommand(cli, process.argv.slice(2), {
    // @stdx/cli reads flags' environment variables through Deno unless given `env`.
    env: (name) => process.env[name],
  });
  process.exit(code);
}
