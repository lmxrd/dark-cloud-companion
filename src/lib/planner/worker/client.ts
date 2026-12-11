import { guide as guideSchema } from "@/lib/guide/types";
import type { Template } from "../inputs/templates";
import type { TemplateOptions } from "../inputs/templates";
import type {
  PlanProgress,
  WeaponPlan,
  WeaponPlanRequest,
  WorkerRequest,
  WorkerResponse,
} from "./worker";

let worker: Worker | undefined;
let nextId = 1;
interface Pending {
  resolve: (r: never) => void;
  reject: (e: Error) => void;
  onProgress?: (p: PlanProgress) => void;
}
const pending = new Map<number, Pending>();

/** Rejects everything in flight and drops the worker, so the next request starts a fresh one. */
function failAll(error: Error) {
  worker?.terminate();
  worker = undefined;
  for (const p of pending.values()) p.reject(error);
  pending.clear();
}

/** Error message when the worker (or the solver it loads) can't run, e.g. offline with a file missing. */
export const WORKER_FAILED = "worker-failed";

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    // Without these a failed load leaves every request pending forever ("Calculating…" never ends).
    worker.onerror = (e) => {
      e.preventDefault();
      failAll(new Error(WORKER_FAILED));
    };
    worker.onmessageerror = () => failAll(new Error(WORKER_FAILED));
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const m = e.data;
      const p = pending.get(m.id);
      if (!p) return;
      if ("progress" in m) {
        p.onProgress?.(m.progress);
        return;
      }
      pending.delete(m.id);
      if ("result" in m) p.resolve(m.result as never);
      else if ("templates" in m) p.resolve(m.templates as never);
      else p.reject(new Error(m.error));
    };
  }
  return worker;
}

type RequestBody = WorkerRequest extends infer U
  ? U extends { id: number }
    ? Omit<U, "id">
    : never
  : never;

function send<T>(msg: RequestBody, onProgress?: (p: PlanProgress) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve: resolve as (r: never) => void, reject, onProgress });
    try {
      getWorker().postMessage({ ...msg, id } as WorkerRequest);
    } catch {
      // Workers unsupported, or the script URL is blocked.
      failAll(new Error(WORKER_FAILED));
    }
  });
}

/** Plans a weapon off the main thread (`planWeapon`), reporting its runs as progress. */
export const runPlanner = async (
  req: WeaponPlanRequest,
  onProgress?: (p: PlanProgress) => void,
): Promise<WeaponPlan> => {
  const plan = await send<WeaponPlan>({ kind: "plan", req }, onProgress);
  // The worker doesn't load zod: the guide is checked here, as any guide that reaches the app.
  return { ...plan, guide: guideSchema.parse(plan.guide) };
};

/** Sphere-weapon templates for an option set (cached in the worker), e.g. for the guide editor. */
export const loadTemplates = (opts: TemplateOptions) =>
  send<Template[]>({ kind: "templates", opts });

/** Drops the worker (e.g. to cancel a long solve); pending promises reject. */
export function cancelPlanner() {
  failAll(new Error("cancelled"));
}
