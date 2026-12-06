// Predefined plans (built-in guides) are committed, one file per plan, in data/generated/plans/.
// They are generated on purpose (`pnpm plans`, see scripts/planner/predefined.ts), reviewed and
// committed, and are independent of the code from then on: builds and tests never re-solve them.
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
/** The committed plans, one JSON file per plan. */
export const PLANS_DIR = join(ROOT, "data/generated/plans");

/**
 * A plan's version: a short hash of its guide. A plan a user starts is copied into their profile
 * with the version it had then, so the app can tell when the built-in plan has changed since.
 */
export const planVersion = (guide: unknown): string =>
  createHash("sha256").update(JSON.stringify(guide)).digest("hex").slice(0, 8);

/** Writes src/data/plans.json from the committed plan files (in file-name order). */
export function assemblePlans(log: (m: string) => void = console.log): void {
  const files = existsSync(PLANS_DIR)
    ? readdirSync(PLANS_DIR)
        .filter((f) => f.endsWith(".json"))
        .sort()
    : [];
  const plans = files.map((f) => JSON.parse(readFileSync(join(PLANS_DIR, f), "utf8")));
  const guides = plans.map((p) => p.guide);
  // Each configured plan's variant ("balanced", "earliest", "gilda-max", from its <target>/<variant>
  // config key), by guide id: the guides table groups by it rather than by the title's wording.
  const variants = Object.fromEntries(
    plans.filter((p) => p.spec).map((p) => [p.guide.id, p.spec.split("/")[1]]),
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
