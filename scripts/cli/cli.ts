// The local command-line tool (`pnpm cli`): one root command, a module per command group under
// commands/. Built with @stdx/cli (commands, flags, help) on @std/cli.
import { defineCommand } from "@stdx/cli";
import { plans } from "./commands/plans.ts";

export const cli = defineCommand({
  name: "georama",
  version: "0.0.0",
  description: "Georama Workshop's local tools",
  helpOnEmpty: true,
  commands: [plans],
});
