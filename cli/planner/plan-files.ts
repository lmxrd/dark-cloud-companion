// The committed plan files in data/generated/plans/: <plan id>.json, a content file holding one plan
// (`{ app, kind: "content", version, plans: [plan] }`, the same file the app imports and exports).
// Plans written by hand are in data/manual/plans/, in the same form, never planned.
// A plan's id is its target weapon plus a short hash of its content when it was first generated
// (e.g. island-king-3f9a2c). It never changes afterwards: it is the plan's URL. The builtin-config.ts
// entry a plan is generated from is `<target>/<variant>` (`planKey`); a plan without a variant, or
// whose key is not configured, is a standalone plan, kept but never made again.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as z from "zod/mini";
import { ContentFile, contentFile, type Plan } from "../../src/lib/content/schemas.ts";
import { planView, viewToPlan } from "../../src/lib/content/plan-view.ts";
import { GuideV3 } from "../../src/lib/state/migrate/v3.ts";
import type { Guide } from "../../src/lib/guide/types.ts";
import { MANUAL_PLANS_DIR, PLANS_DIR } from "../../integrations/plans.ts";

/** A plan file read: its plan, and the plan as the app shows it (`guide`). */
export interface PlanFile {
  /** Readable name (the plan's title). */
  name: string;
  /**
   * Its column in the weapon builds table ("balanced", "gilda-max", "junglejim" or any other);
   * with the target, its builtin-config.ts entry. Absent for a standalone plan.
   */
  variant?: string;
  plan: Plan;
  guide: Guide;
}

export const asPlanFile = (plan: Plan): PlanFile => ({
  name: plan.title,
  ...(plan.variant ? { variant: plan.variant } : {}),
  plan,
  guide: planView(plan, "builtin"),
});

/** A plan file as it was before December 2026 (`{ name, variant, guide }`), read to compare with. */
const OldPlanFile = z.object({
  name: z.string(),
  variant: z.optional(z.string()),
  guide: GuideV3,
});

/**
 * A plan file's text read (`where` names it in the error when it isn't one). One in the old form,
 * as an older commit has it, is read too.
 */
export function parsePlanFile(text: string, where: string): PlanFile {
  const data: unknown = JSON.parse(text);
  const old = OldPlanFile.safeParse(data);
  if (old.success) {
    const { from: _from, collection: _collection, ...guide } = old.data.guide;
    const plan = viewToPlan(guide, old.data.variant ? { variant: old.data.variant } : {});
    if (plan) return asPlanFile(plan);
  }
  const parsed = ContentFile.safeParse(data);
  if (!parsed.success)
    throw new Error(`${where}: not a content file\n${z.prettifyError(parsed.error)}`);
  const plans = parsed.data.plans ?? [];
  if (plans.length !== 1 || parsed.data.guides?.length || parsed.data.collections?.length)
    throw new Error(`${where}: a plan file holds one plan and nothing else`);
  return asPlanFile(plans[0]);
}

/** The text of the file for `plan`. */
export const planFileText = (plan: Plan): string =>
  JSON.stringify(contentFile({ plans: [plan] }), null, 2) + "\n";

/** The plan file at `path`. */
export const readPlanFile = (path: string): PlanFile =>
  parsePlanFile(readFileSync(path, "utf8"), path);

export const planPath = (planId: string) => join(PLANS_DIR, `${planId}.json`);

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

/** A plan's target weapon: its id without the hash. */
export const planTarget = (file: PlanFile) => file.plan.id.replace(/-[0-9a-f]{6}$/, "");
/** The builtin-config.ts entry a plan file would be generated from (`<target>/<variant>`). */
export const planKey = (file: PlanFile): string | undefined =>
  file.variant ? `${planTarget(file)}/${file.variant}` : undefined;

/** A new plan id: the target weapon and the first 6 hex digits of the content's hash. */
export function newPlanId(targetId: string, content: unknown): string {
  const text = JSON.stringify({ ...(content as object), id: "" });
  return `${targetId}-${createHash("sha256").update(text).digest("hex").slice(0, 6)}`;
}
