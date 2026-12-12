/**
 * The dashboard's addresses: `/` follows the current chapter, `/chapters/<id>` shows one chapter,
 * so that a reload or a link lands on the same chapter; `/overview` is every chapter at a glance.
 */

/** Top-level path segments that belong to the dashboard (besides "/"). */
export const DASHBOARD_SEGMENTS = ["overview", "chapters"] as const;

/** The path of a chapter's page, or of the dashboard itself (following progress) for none. */
export const chapterPath = (chapter: string | null) => (chapter ? `/chapters/${chapter}` : "/");

/** The chapter a base-less pathname shows; none (following progress) for any other or unknown. */
export function parseChapterPath(
  pathname: string,
  isChapter: (id: string) => boolean,
): string | null {
  const [head, sub] = pathname.replace(/^\/|\/$/g, "").split("/");
  return head === "chapters" && sub && isChapter(sub) ? sub : null;
}
