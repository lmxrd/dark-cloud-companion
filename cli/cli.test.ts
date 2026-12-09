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

  it("shows the plans command's options", async () => {
    const r = await run("plans", "--help");
    expect(r.code).toBe(0);
    for (const flag of ["--all", "--new", "--replace", "--runs", "--jobs"])
      expect(r.out).toContain(flag);
  });

  it("refuses a count that isn't a whole number before solving anything", async () => {
    const r = await run("plans", "--jobs", "two");
    expect(r.code).toBe(2);
    expect(r.err).toContain("--jobs");
  });

  it("reports an unknown plan as a usage error, listing the plans", async () => {
    const r = await run("plans", "nope/balanced");
    expect(r.code).toBe(2);
    expect(r.err).toContain("island-king/balanced");
  });

  it("reports an unknown command as a usage error", async () => {
    const r = await run("plan");
    expect(r.code).toBe(2);
    expect(r.err).toContain("plans");
  });
});
