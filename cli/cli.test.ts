import { runCommand } from "@stdx/cli";
import { describe, expect, it } from "vitest";
import { cli } from "./cli.ts";

/** Runs the CLI with `args`, capturing what it writes. */
async function run(...args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCommand(cli, args, {
    stdout: (s) => out.push(s),
    stderr: (s) => err.push(s),
    env: () => undefined,
  });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

describe("the cli", () => {
  it("shows its help with no arguments", async () => {
    const r = await run();
    expect(r.code).toBe(0);
    expect(r.out).toContain("plans");
  });

  it("lists the built-in plans, or one weapon's", async () => {
    const all = await run("plans", "list");
    expect(all.code).toBe(0);
    expect(all.out).toContain("island-king/balanced");
    const one = await run("plans", "list", "island-king");
    expect(one.out.split("\n").every((l) => l.startsWith("island-king/"))).toBe(true);
  });

  it("reports an unknown command as a usage error", async () => {
    const r = await run("plan");
    expect(r.code).toBe(2);
    expect(r.err).toContain("plans");
  });
});
