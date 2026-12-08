import { atom } from "nanostores";
import { guide as guideSchema, type Guide } from "./types";

/** The guide open in the guide editor. */
export const $draft = atom<{ guide: Guide; persisted: boolean } | null>(null);

/** The editor's address: `?new` shows the creation form, `?edit=<id>` opens a guide. */
export const EDITOR_PATH = "/guides/edit";

const HANDOVER_KEY = "dcc:editor-draft";

/**
 * A guide handed to the editor on its own page (a generated plan, "Open in editor"): kept for the
 * tab until the editor takes it, never saved in the profile until the editor saves it.
 */
export function handOverDraft(g: Guide) {
  sessionStorage.setItem(HANDOVER_KEY, JSON.stringify(g));
}

/** The guide handed over to the editor, once: read and forgotten. Anything unreadable is dropped. */
export function takeHandedOverDraft(): Guide | undefined {
  const raw = sessionStorage.getItem(HANDOVER_KEY);
  sessionStorage.removeItem(HANDOVER_KEY);
  if (!raw) return undefined;
  try {
    const parsed = guideSchema.safeParse(JSON.parse(raw));
    return parsed.success ? (parsed.data as Guide) : undefined;
  } catch {
    return undefined;
  }
}
