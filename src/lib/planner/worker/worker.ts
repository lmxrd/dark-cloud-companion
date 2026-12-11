/// <reference lib="webworker" />
import { setupLogging } from "@/lib/app/log";
import type { Guide } from "@/lib/guide/types";
import { resultToGuide, type GuideInfo } from "../to-guide/guide";
import { planWeapon, type PlanWeaponOptions } from "../plan-weapon";
import type { Template } from "../inputs/templates";
import { generateTemplates, type TemplateOptions } from "../inputs/templates";

/** What the planner page asks for: a weapon's plan, made into a guide with `guide`. */
export interface WeaponPlanRequest {
  options: Omit<PlanWeaponOptions, "onProgress">;
  guide: GuideInfo;
}
/** A plan as the page shows it: the guide, and how it went. */
export interface WeaponPlan {
  guide: Guide;
  /** The chapter the target is finished in (undefined: not finished). */
  finished?: number;
  /** Simulator errors in the plan as built. */
  errors: number;
  /** ABS and gilda spent beyond what the story pays by the last chapter. */
  grind: { abs: number; gilda: number };
}
export interface PlanProgress {
  done: number;
  total: number;
}

export type WorkerRequest =
  | { id: number; kind: "plan"; req: WeaponPlanRequest }
  | { id: number; kind: "templates"; opts: TemplateOptions };
export type WorkerResponse =
  | { id: number; progress: PlanProgress }
  | { id: number; result: WeaponPlan }
  | { id: number; templates: Template[] }
  | { id: number; error: string };

// A worker is a program of its own: its records go to the console like the page's.
void setupLogging(import.meta.env.DEV ? "info" : "warning");

const post = (m: WorkerResponse) => (self as unknown as Worker).postMessage(m);

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  try {
    if (msg.kind === "plan") {
      const r = await planWeapon({
        ...msg.req.options,
        onProgress: (done, total) => post({ id: msg.id, progress: { done, total } }),
      });
      const result: WeaponPlan = {
        guide: resultToGuide(r, msg.req.guide),
        ...(r.finished !== undefined ? { finished: r.finished } : {}),
        errors: r.errors.length,
        grind: r.grind,
      };
      post({ id: msg.id, result });
    } else {
      post({ id: msg.id, templates: await generateTemplates(msg.opts) });
    }
  } catch (err) {
    post({ id: msg.id, error: err instanceof Error ? err.message : String(err) });
  }
};
