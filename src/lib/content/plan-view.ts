// A plan seen as the steps it is shown and edited in (guide/types.ts), and saved back from them.
// Needs no game data, so the planner's worker can use it.
import type { Guide as View, Step } from "@/lib/guide/types";
import type { Note, Plan, PlanStep, Work } from "./schemas";

/** The id of the note a step's free text is kept in. */
export const TEXT_NOTE = "notes";
/** The ids of the notes that hold the game things a step lists, and the story sections. */
const REFS_NOTE = "refs";
const SECTIONS_NOTE = "sections";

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
  const refs = notes.filter((n) => n.id !== SECTIONS_NOTE).flatMap((n) => n.refs ?? []);
  const sections = notes.find((n) => n.id === SECTIONS_NOTE)?.refs ?? [];
  // (A tickable note with a title, a sub-step of an older guide, shows both.)
  const line = (n: Note) => (n.title ? (n.text ? `${n.title}: ${n.text}` : n.title) : n.text);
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
        .map((n) => ({ kind: "text" as const, id: n.id, text: line(n) })),
      ...sections.map((ref) => ({ kind: "section" as const, ref })),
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
 * stays `…:<step>:<line>`), the game things and story sections it lists and its sub-steps (from
 * older guides: each a note, tickable when it had a tick of its own, `…:<step>:<sub-step>`, its
 * lines notes of their own) are kept as its notes.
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
    const lines = (entries: Step["entries"]) =>
      entries.flatMap((e): Note[] =>
        e.kind === "text" ? [{ id: e.id, text: e.text, tickable: true }] : [],
      );
    const subs = s.substeps ?? [];
    const notes: Note[] = [
      ...(s.notes.trim() ? [{ id: TEXT_NOTE, text: s.notes }] : []),
      ...lines(s.entries),
      ...subs.flatMap((sub): Note[] => [
        {
          id: sub.id,
          ...(sub.title ? { title: sub.title } : {}),
          text: sub.notes,
          // (A sub-step with a checklist is ticked by its lines.)
          ...(sub.entries.length ? {} : { tickable: true }),
        },
        ...lines(sub.entries),
      ]),
    ];
    const all = [...s.entries, ...subs.flatMap((sub) => sub.entries)];
    const refs = all.flatMap((e) => (e.kind === "item" ? [e.ref] : []));
    const sections = all.flatMap((e) => (e.kind === "section" ? [e.ref] : []));
    if (sections.length) notes.push({ id: SECTIONS_NOTE, text: "", refs: sections });
    if (refs.length) notes.push({ id: REFS_NOTE, text: "", refs });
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
