import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCommand } from "@stdx/cli";
import { describe, expect, it } from "vitest";
import { MANUAL_PLANS_DIR } from "../integrations/plans.ts";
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
  it("groups every project tool under plans, db and site", async () => {
    const groups = {
      plans: ["make", "compare", "combined", "baseline", "tree"],
      db: ["check", "export", "ticks"],
      site: ["icons"],
    };
    expect((await run("--help")).out).toMatch(/plans[\s\S]*db[\s\S]*site/);
    for (const [group, commands] of Object.entries(groups)) {
      const r = await run(group, "--help");
      for (const c of commands) expect(r.out, `${group} ${c}`).toContain(c);
    }
  });

  it("checks the game database", async () => {
    const r = await run("db", "check");
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("no problems");
  });

  it("compares a plan with the last commit, and shows it as a tree", async () => {
    const c = await run("plans", "compare", "--all", "grade-zero/balanced");
    expect(c.code, c.err).toBe(0);
    expect(c.out).toContain("grade-zero/balanced");
    const t = await run("plans", "tree", "grade-zero/balanced");
    expect(t.code, t.err).toBe(0);
    expect(t.out).toContain("Chapter 2");
    // JungleJim's plans are written by hand and kept out of the repository: only where they are.
    if (existsSync(MANUAL_PLANS_DIR)) {
      const b = await run("plans", "baseline", "grade-zero");
      expect(b.code, b.err).toBe(0);
      expect(b.out).toContain("JungleJim");
    }
  });

  it("measures how a folder of Balanced plans combines", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cli-combined-"));
    try {
      for (const f of ["griffon-fork-9be0cd.json", "last-resort-57dc73.json"])
        writeFileSync(join(dir, f), readFileSync(join("data/generated/plans", f)));
      const r = await run("plans", "combined", "--from", dir);
      expect(r.code, r.err).toBe(0);
      expect(r.out).toContain("2 Balanced plans");
      expect(r.out).toContain("| 2 | 1 |");
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it("shows its help with no arguments", async () => {
    const r = await run();
    expect(r.code).toBe(0);
    expect(r.out).toContain("plans");
  });

  it("reports what a route needs and the plan, in the terminal and in Markdown files", async () => {
    const out = mkdtempSync(join(tmpdir(), "cli-"));
    // A late start on the built-in route, to be quick.
    const r = await run(
      "plans",
      "make",
      "island-king",
      "--builtin",
      "--from-chapter",
      "7",
      "--from-weapon",
      "sword-of-zeus",
      "--out",
      out,
      "--plans-dir",
      out,
    );
    expect(r.code).toBe(0);
    expect(r.out).toContain("Route: Sword of Zeus → Island King");
    expect(r.out).toMatch(/^Finished in chapter 7, .* valid/m);
    const name = "island-king-builtin-from-7-sword-of-zeus";
    expect(readFileSync(join(out, `${name}-needs.md`), "utf8")).toContain("## Abilities");
    expect(readFileSync(join(out, `${name}.md`), "utf8")).toContain("## By chapter");
    expect(readFileSync(join(out, `${name}-compared.md`), "utf8")).toContain(
      "## ABS spent by chapter",
    );
    // The plan also as a standalone plan, for the app.
    const file = readdirSync(out).find((f) => f.startsWith("island-king-cli-builtin-from-7-"));
    const plan = JSON.parse(readFileSync(join(out, file!), "utf8"));
    expect(plan.plans[0].id).toMatch(/^island-king-cli-builtin-from-7-sword-of-zeus-[0-9a-f]{6}$/);
    expect(plan.plans[0].variant).toBeUndefined();
    rmSync(out, { recursive: true });
  }, 300_000);

  it("reports an unknown weapon as a usage error, with the nearest ids", async () => {
    const r = await run("plans", "make", "island-kng");
    expect(r.code).toBe(2);
    expect(r.err).toContain("island-king");
  });

  it("checks the options before planning", async () => {
    const usage = async (...args: string[]) => {
      const r = await run("plans", "make", "island-king", ...args);
      expect(r.code, args.join(" ")).toBe(2);
      return r.err;
    };
    expect(await usage("--from-chapter", "9")).toContain("fromChapter");
    // A built-in plan's start weapon must be on its route.
    expect(await usage("--builtin", "--from-weapon", "bone-rapier")).toContain("long-sword");
    expect(await usage("--route", "long-sword,island-king")).toContain("does not build up into");
    expect(await usage("--from-weapon", "classic-gun")).toContain("no build-up path");
    expect(await usage("--from-stats", "at=999")).toContain("maximum");
    expect(await usage("--from-abilities", "flying")).toContain("flying");
    // Gilda max starts in chapter 8 unless told otherwise.
    expect(await usage("--variant", "gilda-max", "--to-chapter", "7")).toContain("toChapter");
    expect(await usage("--floor", "2")).toContain("--floor");
  });

  it("reports an unknown command as a usage error", async () => {
    const r = await run("plan");
    expect(r.code).toBe(2);
    expect(r.err).toContain("plans");
  });
});
