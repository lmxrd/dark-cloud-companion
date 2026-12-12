// Built-in plans (built-in guides) are committed, one file per plan: the planner's in
// data/generated/plans/, made on purpose (`pnpm cli plans make <target> --builtin`, see
// docs/planning.md), and plans written by hand from a guide in data/manual/plans/ (JungleJim's
// Weapon FAQ recipes). Both are reviewed and committed, and are independent of the code from then
// on: builds and tests never make them again.
// Whenever Astro starts (dev, build, `astro sync`) and before the tests, the files are only
// assembled into src/data/plans.json (git-ignored), which the app reads.
import type { AstroIntegration } from "astro";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PLANS_OUT = join(ROOT, "src/data/plans.json");
/** Just the plans' ids, small enough for any page to know which guides have a page of their own. */
const IDS_OUT = join(ROOT, "src/data/plan-ids.json");
/** The planner's committed plans, one JSON file per plan. */
export const PLANS_DIR = join(ROOT, "data/generated/plans");
/** Plans written by hand from a guide (never solved), one JSON file per plan. */
export const MANUAL_PLANS_DIR = join(ROOT, "data/manual/plans");

const jsonFiles = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .sort()
        .map((f) => join(dir, f))
    : [];

/**
 * A plan's version: a short hash of its guide. A plan a user starts is copied into their profile
 * with the version it had then, so the app can tell when the built-in plan has changed since.
 */
export const planVersion = (guide: unknown): string =>
  createHash("sha256").update(JSON.stringify(guide)).digest("hex").slice(0, 8);

/** Writes src/data/plans.json from the committed plan files (the planner's, then the hand-written). */
export function assemblePlans(log: (m: string) => void = console.log): void {
  const plans = [...jsonFiles(PLANS_DIR), ...jsonFiles(MANUAL_PLANS_DIR)].map((f) =>
    JSON.parse(readFileSync(f, "utf8")),
  );
  // A plan's version is the hash of its guide as the file has it: in today's shape, as the app
  // reads it (plans.test.ts checks that the schema reads every one unchanged).
  const guides = plans.map((p) => p.guide);
  // Each plan's variant ("balanced", "gilda-max", "junglejim", any other), by guide id: the weapon
  // builds table has a column per variant. A plan without one is in no column.
  const variants = Object.fromEntries(
    plans.filter((p) => p.variant).map((p) => [p.guide.id, p.variant]),
  );
  const versions = Object.fromEntries(guides.map((g) => [g.id, planVersion(g)]));
  const json = JSON.stringify({ guides, variants, versions }, null, 2) + "\n";
  const ids = JSON.stringify(guides.map((g) => g.id)) + "\n";
  if (
    existsSync(PLANS_OUT) &&
    readFileSync(PLANS_OUT, "utf8") === json &&
    existsSync(IDS_OUT) &&
    readFileSync(IDS_OUT, "utf8") === ids
  )
    return;
  mkdirSync(dirname(PLANS_OUT), { recursive: true });
  writeFileSync(PLANS_OUT, json);
  writeFileSync(IDS_OUT, ids);
  log(`predefined plans: ${guides.length} assembled into src/data/plans.json`);
}

export default function plans(): AstroIntegration {
  return {
    name: "dcc-predefined-plans",
    hooks: {
      "astro:config:setup": ({ logger }) => assemblePlans((m) => logger.info(m)),
    },
  };
}
