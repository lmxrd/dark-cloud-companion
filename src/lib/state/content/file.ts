import * as z from "zod/mini";
import { guide, titleWith, type Guide } from "@/lib/guide/types";

const CONTENT_VERSION = 3;

/** Shareable guides only (no progress). Distinct from a profile export, which also carries ticks. */
export const contentFile = z.object({
  app: z.literal("dark-chronicle-companion"),
  kind: z.literal("content"),
  version: z.literal(CONTENT_VERSION),
  guides: z.array(z.extend(guide, { kind: z.literal("custom") })).check(z.maxLength(200)),
});
export type ContentFile = z.infer<typeof contentFile>;

export function buildContentExport(guides: Guide[]): ContentFile {
  return {
    app: "dark-chronicle-companion",
    kind: "content",
    version: CONTENT_VERSION,
    guides: guides.filter((g) => g.kind === "custom") as ContentFile["guides"],
  };
}

export interface MergeSummary {
  added: number;
  copied: number;
  skipped: number;
}

const sameContent = (a: Guide, b: Guide) => {
  const strip = (g: Guide) =>
    JSON.stringify(g, (k, v) => (k === "createdAt" || k === "updatedAt" ? undefined : v));
  return strip(a) === strip(b);
};

/**
 * Same id + same content is skipped; same id + different content is kept as a copy with a fresh id.
 * A guide whose id is `reserved` (a built-in guide's) gets a fresh id first: it would be hidden
 * behind the built-in one, and deleting it would clear the built-in guide's ticks.
 */
export function mergeGuides(
  existing: Guide[],
  incoming: Guide[],
  makeId: (old: string) => string,
  reserved: (id: string) => boolean = () => false,
) {
  const list = [...existing];
  const summary: MergeSummary = { added: 0, copied: 0, skipped: 0 };
  for (const original of incoming) {
    const g = reserved(original.id) ? { ...original, id: makeId(original.id) } : original;
    const clash = list.find((x) => x.id === g.id);
    if (!clash) {
      list.push(g);
      summary.added++;
    } else if (sameContent(clash, g)) {
      summary.skipped++;
    } else {
      list.push({ ...g, id: makeId(g.id), title: titleWith(g.title, " (imported)") });
      summary.copied++;
    }
  }
  return { guides: list, summary };
}
