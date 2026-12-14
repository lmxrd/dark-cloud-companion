// A plan seen as the steps it is shown and edited in (guide/types.ts), and saved back from them.
// Needs no game data, so the planner's worker can use it.
import type { Guide as View, Step } from "@/lib/guide/types";
import type { Note, Plan, PlanStep, Work } from "./schemas";

/** The id of the note a step's free text is kept in. */
export const TEXT_NOTE = "notes";

/** The weapon work of a shown step, if it has any. */
export function stepWork(s: Step): Work | undefined {
  if (s.build) return { kind: "build", stage: s.build };
  if (s.buildUp) return { kind: "buildUp", weaponId: s.buildUp.weaponId };
  if (s.prepare)
    return { kind: "prepare", weaponId: s.prepare.weaponId, recipes: s.prepare.recipes };
  return undefined;
}

export const isWorkStep = (s: Step) => !!stepWork(s);

function planStepView(s: PlanStep): Step {
  const notes = s.notes ?? [];
  const text = notes
    .filter((n) => !n.tickable && (n.text || n.title))
    .map((n) => (n.title ? `${n.title}\n${n.text}` : n.text))
    .join("\n\n");
  const refs = notes.flatMap((n) => n.refs ?? []);
  const w = s.work;
  return {
    id: s.id,
    title: s.title ?? "",
    notes: text,
    chapterId: s.chapterId,
    ...(s.sectionId ? { sectionId: s.sectionId } : {}),
    entries: [
      ...notes
        .filter((n) => n.tickable)
        .map((n) => ({ kind: "text" as const, id: n.id, text: n.text })),
      ...refs.map((ref) => ({ kind: "item" as const, ref })),
    ],
    ...(w.kind === "build"
      ? { build: w.stage }
      : w.kind === "buildUp"
        ? { buildUp: { weaponId: w.weaponId } }
        : { prepare: { weaponId: w.weaponId, recipes: w.recipes } }),
  };
}

/** A plan as it is shown: its steps' ticks are `p:<plan>:<step>[:<note>]`. */
export function planView(p: Plan, kind: View["kind"] = "custom"): View {
  return {
    id: p.id,
    title: p.title,
    ...(p.description ? { description: p.description } : {}),
    ...(p.author ? { author: p.author } : {}),
    kind,
    tick: `p:${p.id}`,
    source: "plan",
    build: p.start,
    steps: p.steps.map(planStepView),
    ...(p.createdAt !== undefined ? { createdAt: p.createdAt } : {}),
    ...(p.updatedAt !== undefined ? { updatedAt: p.updatedAt } : {}),
  };
}

/** The weapon the work steps finish on. */
export function workTarget(steps: Step[]): string | undefined {
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i];
    const id = s.build?.weaponId ?? s.buildUp?.weaponId;
    if (id) return id;
  }
  return undefined;
}

/**
 * A shown guide's work steps saved as a plan (none when it has no start weapon or no work steps).
 * A step's free text, checklist lines (each a tickable note, under the line's id, so its tick
 * stays `…:<step>:<line>`) and the game things it lists are kept as its notes.
 */
export function viewToPlan(
  v: View,
  opts: { id?: string; variant?: string } = {},
): Plan | undefined {
  const work = v.steps.filter(isWorkStep);
  const target = workTarget(work);
  if (!v.build || !work.length || !target) return undefined;
  let chapter = "1";
  const steps = work.map((s): PlanStep => {
    chapter = s.chapterId ?? chapter;
    const notes: Note[] = [
      ...(s.notes.trim() ? [{ id: TEXT_NOTE, text: s.notes }] : []),
      ...s.entries.flatMap((e): Note[] =>
        e.kind === "text" ? [{ id: e.id, text: e.text, tickable: true }] : [],
      ),
    ];
    const refs = s.entries.flatMap((e) => (e.kind === "text" ? [] : [e.ref]));
    if (refs.length) notes.push({ id: "refs", text: "", refs });
    return {
      id: s.id,
      ...(s.title ? { title: s.title } : {}),
      chapterId: chapter,
      ...(s.sectionId ? { sectionId: s.sectionId } : {}),
      work: stepWork(s)!,
      ...(notes.length ? { notes } : {}),
    };
  });
  const { acquire, ...start } = v.build;
  return {
    id: opts.id ?? v.id,
    title: v.title,
    ...(v.description ? { description: v.description } : {}),
    ...(v.author ? { author: v.author } : {}),
    target,
    ...(opts.variant ? { variant: opts.variant } : {}),
    start: { ...start, ...(acquire ? { acquire } : {}) },
    steps,
    ...(v.createdAt !== undefined ? { createdAt: v.createdAt } : {}),
    ...(v.updatedAt !== undefined ? { updatedAt: v.updatedAt } : {}),
  };
}
