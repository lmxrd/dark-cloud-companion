// The committed plan files in data/generated/plans/: <guide id>.json with { name, variant, guide }.
// Plans written by hand are in data/manual/plans/ ({ name, variant, guide }), never planned.
// A guide's id is its target weapon plus a short hash of its content when it was first generated
// (e.g. island-king-3f9a2c). It never changes afterwards: it is the plan's URL, and the copies
// users have started of it refer to it (with the version they were made from, see `planVersion` in
// integrations/plans.ts; making a plan again changes its version, not its id). The plans.config.ts
// entry a plan is generated from is `<target>/<variant>` (`planKey`); a file without a variant, or
// whose key is not configured, is a standalone guide, kept but never made again.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as z from "zod/mini";
import { guide, type Guide } from "../../src/lib/guide/types.ts";
import { MANUAL_PLANS_DIR, PLANS_DIR } from "../../integrations/plans.ts";

export const planFile = z.strictObject({
  /** Readable name (the guide's title). */
  name: z.string().check(z.minLength(1)),
  /**
   * Its column in the weapon builds table ("balanced", "gilda-max", "junglejim" or any other);
   * with the target, its plans.config.ts entry. Absent for a standalone guide.
   */
  variant: z.optional(z.string().check(z.regex(/^[a-z0-9-]+$/))),
  guide,
});
export type PlanFile = z.infer<typeof planFile>;

/** A plan file's text read (`where` names it in the error when it isn't one). */
export function parsePlanFile(text: string, where: string): PlanFile {
  const parsed = planFile.safeParse(JSON.parse(text));
  if (!parsed.success)
    throw new Error(`${where}: not a plan file\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

/** The plan file at `path`. */
export const readPlanFile = (path: string): PlanFile =>
  parsePlanFile(readFileSync(path, "utf8"), path);

export const planPath = (guideId: string) => join(PLANS_DIR, `${guideId}.json`);

const readDir = (dir: string): PlanFile[] =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .sort()
        .map((f) => readPlanFile(join(dir, f)))
    : [];

/** The generated plan files (data/generated/plans/), by file name order. */
export const readPlanFiles = (): PlanFile[] => readDir(PLANS_DIR);
/** Every committed plan file: the generated ones, then the hand-written ones (data/manual/plans/). */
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
