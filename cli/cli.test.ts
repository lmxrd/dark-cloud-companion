import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

  it("reports what a route needs and a greedy plan per rule, in the terminal and in Markdown files", async () => {
    const out = mkdtempSync(join(tmpdir(), "cli-"));
    const r = await run("plans", "island-king", "--out", out, "--plans-dir", out);
    expect(r.code).toBe(0);
    expect(r.out).toContain("Cross Heinder");
    expect(r.out).toMatch(/greedy C +finished in ch\. 7/);
    expect(readFileSync(join(out, "island-king-needs.md"), "utf8")).toContain("## Abilities");
    expect(readFileSync(join(out, "island-king-solve-C.md"), "utf8")).toContain("## By chapter");
    expect(readFileSync(join(out, "island-king-compared.md"), "utf8")).toContain(
      "## ABS spent by chapter",
    );
    // Each plan also as a standalone plan, for the app.
    const name = readdirSync(out).find((f) => f.startsWith("island-king-cli-solve-c-"));
    const plan = JSON.parse(readFileSync(join(out, name!), "utf8"));
    expect(plan.guide.id).toMatch(/^island-king-cli-solve-c-[0-9a-f]{6}$/);
    expect(plan.spec).toBeUndefined();
    rmSync(out, { recursive: true });
  }, 300_000);

  it("reports a weapon without a Balanced route as a usage error, listing the weapons", async () => {
    const r = await run("plans", "nope");
    expect(r.code).toBe(2);
    expect(r.err).toContain("island-king");
  });

  it("takes a start only on the route and in a chapter it can finish by", async () => {
    expect((await run("plans", "island-king", "--from-chapter", "9")).code).toBe(2);
    const off = await run(
      "plans",
      "island-king",
      "--from-chapter",
      "3",
      "--from-weapon",
      "bone-rapier",
    );
    expect(off.code).toBe(2);
    expect(off.err).toContain("long-sword");
    expect((await run("plans", "island-king", "--from-weapon", "sax")).code).toBe(2);
    expect((await run("plans", "island-king", "--from-level", "3")).code).toBe(2);
    const stats = await run(
      "plans",
      "island-king",
      "--from-chapter",
      "5",
      "--from-stats",
      "at=999",
    );
    expect(stats.code).toBe(2);
    expect(stats.err).toContain("maximum");
    const ab = await run(
      "plans",
      "island-king",
      "--from-chapter",
      "5",
      "--from-abilities",
      "flying",
    );
    expect(ab.code).toBe(2);
    const write = await run("plans", "island-king", "--from-chapter", "5", "--write", "solve-C");
    expect(write.code).toBe(2);
    expect(write.err).toContain("--write");
  });

  it("reports an unknown command as a usage error", async () => {
    const r = await run("plan");
    expect(r.code).toBe(2);
    expect(r.err).toContain("plans");
  });
});
