// A guide's notes seen as the steps they are shown and edited in (guide/types.ts), and saved back.
import { sectionById } from "@/lib/gamedata/checklist/data";
import { knownSectionIds } from "@/lib/guide/refs";
import { hasOwnTick } from "@/lib/guide/view/progress";
import type { Entry, Guide as View, Step } from "@/lib/guide/types";
import type { Guide, GuideNote, Place } from "./schemas";

const refEntry = (ref: string): Entry =>
  knownSectionIds.has(ref) ? { kind: "section", ref } : { kind: "item", ref };

function placeOf(
  at: Place | undefined,
): Pick<Step, "chapterId" | "sectionId" | "onSection" | "beforeSection"> {
  if (!at) return {};
  if ("chapterId" in at) return { chapterId: at.chapterId };
  const sectionId =
    "sectionId" in at
      ? at.sectionId
      : "beforeSectionId" in at
        ? at.beforeSectionId
        : at.afterSectionId;
  const chapterId = sectionById.get(sectionId)?.chapterId;
  return {
    ...(chapterId ? { chapterId } : {}),
    sectionId,
    ...("sectionId" in at ? { onSection: true as const } : {}),
    ...("beforeSectionId" in at ? { beforeSection: true as const } : {}),
  };
}

/** A guide as it is shown: a step per note, ticked as `n:<guide>:<note>` when it is tickable. */
export function guideView(g: Guide, kind: View["kind"] = "custom"): View {
  return {
    id: g.id,
    title: g.title,
    ...(g.description ? { description: g.description } : {}),
    ...(g.author ? { author: g.author } : {}),
    kind,
    tick: `n:${g.id}`,
    source: "guide",
    steps: g.notes.map((n): Step => ({
      id: n.id,
      title: n.title ?? "",
      notes: n.text,
      ...(n.blocks?.length ? { blocks: n.blocks } : {}),
      ...placeOf(n.at),
      entries: (n.refs ?? []).map(refEntry),
      ownTick: !!n.tickable,
    })),
    ...(g.createdAt !== undefined ? { createdAt: g.createdAt } : {}),
    ...(g.updatedAt !== undefined ? { updatedAt: g.updatedAt } : {}),
  };
}

function placeFor(s: Step): Place | undefined {
  if (s.sectionId)
    return s.onSection
      ? { sectionId: s.sectionId }
      : s.beforeSection
        ? { beforeSectionId: s.sectionId }
        : { afterSectionId: s.sectionId };
  return s.chapterId ? { chapterId: s.chapterId } : undefined;
}

export interface SavedGuide {
  guide: Guide;
  /** Old tick id → new, for the ticks of the steps saved (`<old tick>:<step>…` → `n:<guide>:<note>`). */
  ticks: Map<string, string>;
}

/**
 * A shown guide's steps (work steps left out) saved as notes, a note per step and one more per
 * checklist line and sub-step (`<step>.<line>`, `<step>.<sub-step>`), each placed where its step
 * is. A step's game things go on its own note, which is tickable when the step had a tick of its
 * own. `ticks` says where each old tick goes.
 */
export function viewToGuide(v: View, opts: { id?: string; oldTick?: string } = {}): SavedGuide {
  const id = opts.id ?? v.id;
  const old = opts.oldTick ?? v.tick ?? `g:${v.id}`;
  const ticks = new Map<string, string>();
  const notes: GuideNote[] = [];
  for (const s of v.steps) {
    if (s.build || s.buildUp || s.prepare) continue;
    const at = placeFor(s);
    const placed = at ? { at } : {};
    const refs = s.entries.flatMap((e) => (e.kind === "text" ? [] : [e.ref]));
    const own = hasOwnTick(s);
    const blocks = (s.blocks ?? []).filter((b) => b.text.trim());
    if (s.title || s.notes || blocks.length || refs.length || own) {
      notes.push({
        id: s.id,
        ...(s.title ? { title: s.title } : {}),
        text: s.notes,
        ...(blocks.length ? { blocks } : {}),
        ...(refs.length ? { refs } : {}),
        ...(own ? { tickable: true as const } : {}),
        ...placed,
      });
      if (own) ticks.set(`${old}:${s.id}`, `n:${id}:${s.id}`);
    }
    const line = (e: Entry) => {
      if (e.kind !== "text") return;
      const noteId = `${s.id}.${e.id}`;
      notes.push({ id: noteId, text: e.text, tickable: true, ...placed });
      ticks.set(`${old}:${s.id}:${e.id}`, `n:${id}:${noteId}`);
    };
    s.entries.forEach(line);
    for (const sub of s.substeps ?? []) {
      const subRefs = sub.entries.flatMap((e) => (e.kind === "text" ? [] : [e.ref]));
      const noteId = `${s.id}.${sub.id}`;
      const subOwn = sub.entries.length === 0;
      notes.push({
        id: noteId,
        ...(sub.title ? { title: sub.title } : {}),
        text: sub.notes,
        ...(subRefs.length ? { refs: subRefs } : {}),
        ...(subOwn ? { tickable: true as const } : {}),
        ...placed,
      });
      if (subOwn) ticks.set(`${old}:${s.id}:${sub.id}`, `n:${id}:${noteId}`);
      sub.entries.forEach(line);
    }
  }
  return {
    guide: {
      id,
      title: v.title,
      ...(v.description ? { description: v.description } : {}),
      ...(v.author ? { author: v.author } : {}),
      notes,
      ...(v.createdAt !== undefined ? { createdAt: v.createdAt } : {}),
      ...(v.updatedAt !== undefined ? { updatedAt: v.updatedAt } : {}),
    },
    ticks,
  };
}
