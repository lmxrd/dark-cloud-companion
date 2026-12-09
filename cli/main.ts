// Entry point of `pnpm cli` (run with vite-node, so the app's "@/…" imports resolve).
import { runCommand } from "@stdx/cli";
import { cli } from "./cli.ts";

// @stdx/cli reads flags' environment variables through Deno unless given `env`.
process.exitCode = await runCommand(cli, process.argv.slice(2), {
  env: (name) => process.env[name],
});
