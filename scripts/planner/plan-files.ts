// The solver's committed plan files in data/generated/plans/: <guide id>.json with { name,
// variant, guide, solution } (solution: the solver's values, the next generation's starting
// point). Plans written by hand are in data/manual/plans/ ({ name, variant, guide }), never solved.
// A guide's id is its target weapon plus a short hash of its content when it was first generated
// (e.g. island-king-3f9a2c). It never changes afterwards: it is the plan's URL, and the copies
// users have started of it refer to it (with the version they were made from, see `planVersion` in
// integrations/plans.ts; re-solving a plan changes its version, not its id). The plans.config.ts
// entry a plan is generated from is `<target>/<variant>` (`planKey`); a file without a variant, or
// whose key is not configured, is a standalone guide, kept but never re-solved.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Guide } from "../../src/lib/guide/types.ts";
import type { SavedSolution } from "../../src/lib/planner/plan.ts";
import { MANUAL_PLANS_DIR, PLANS_DIR } from "../../integrations/plans.ts";

export interface PlanFile {
  /** Readable name (the guide's title). */
  name: string;
  /**
   * Its column in the weapon builds table ("balanced", "gilda-max", "junglejim" or any other);
   * with the target, its plans.config.ts entry. Absent for a standalone guide.
   */
  variant?: string;
  guide: Guide;
  /** The solver's values the guide was made from: the next generation starts from them. */
  solution?: SavedSolution;
}

export const planPath = (guideId: string) => join(PLANS_DIR, `${guideId}.json`);

const readDir = (dir: string): PlanFile[] =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .sort()
        .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as PlanFile)
    : [];

/** The solver's committed plan files (data/generated/plans/), by file name order. */
export const readPlanFiles = (): PlanFile[] => readDir(PLANS_DIR);
/** Every committed plan file: the solver's, then the hand-written ones (data/manual/plans/). */
export const readAllPlanFiles = (): PlanFile[] => [
  ...readDir(PLANS_DIR),
  ...readDir(MANUAL_PLANS_DIR),
];

/** A plan's target weapon: its guide id without the hash. */
export const planTarget = (file: PlanFile) => file.guide.id.replace(/-[0-9a-f]{6}$/, "");
/** The plans.config.ts entry a plan file would be generated from (`<target>/<variant>`). */
export const planKey = (file: PlanFile): string | undefined =>
  file.variant ? `${planTarget(file)}/${file.variant}` : undefined;

/** A new guide id: the target weapon and the first 6 hex digits of the content's hash. */
export function newGuideId(targetId: string, guide: Guide): string {
  const content = JSON.stringify({ ...guide, id: "" });
  return `${targetId}-${createHash("sha256").update(content).digest("hex").slice(0, 6)}`;
}
