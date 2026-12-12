/**
 * The Tracking page's addresses: `/chapters` follows the current chapter, `/chapters/<id>` shows
 * one chapter, so that a reload or a link lands on the same chapter.
 */

/** The Tracking page. */
export const TRACKING_PATH = "/chapters";

/** The path of a chapter's page, or of the Tracking page itself (following progress) for none. */
export const chapterPath = (chapter: string | null) =>
  chapter ? `${TRACKING_PATH}/${chapter}` : TRACKING_PATH;

/** The chapter a base-less pathname shows; none (following progress) for any other or unknown. */
export function parseChapterPath(
  pathname: string,
  isChapter: (id: string) => boolean,
): string | null {
  const [head, sub] = pathname.replace(/^\/|\/$/g, "").split("/");
  return head === "chapters" && sub && isChapter(sub) ? sub : null;
}
