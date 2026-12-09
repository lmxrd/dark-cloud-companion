// The local command-line tool (`pnpm cli`): one root command, a module per command under
// commands/. Built with @stdx/cli (commands, flags, help) on @std/cli.
import { defineCommand, runCommand } from "@stdx/cli";
import { plans } from "./commands/plans.ts";

export const cli = defineCommand({
  name: "georama",
  version: "0.0.0",
  description: "Georama Workshop's local tools",
  helpOnEmpty: true,
  commands: [plans],
});

// vite-node (`pnpm cli`) leaves import.meta.main undefined: there, run unless under Vitest.
if (import.meta.main ?? !process.env.VITEST) {
  // runCommandExit exits through Deno, which Node doesn't have.
  process.exitCode = await runCommand(cli, process.argv.slice(2), {
    // @stdx/cli reads flags' environment variables through Deno unless given `env`.
    env: (name) => process.env[name],
  });
}
