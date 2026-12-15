/**
 * Pages that moved within a game's pages, as paths from the game's home. The build writes them as
 * Netlify redirects (`_redirects`, a 301 each, which search engines follow), and the 404 page sends
 * the browser on by the same table on any other host, query and hash kept.
 *
 * `exact` moves the page itself, `below` the pages under it (`/db/weapons/x` → `/compendium/weapons/x`).
 * The first rule that matches wins. Pages that still exist at an old path (`/guides/combine`, which
 * sends the browser on itself) are served as they are: Netlify serves a file before a redirect.
 */
export type Move = { from: string; to: string; exact?: true; below?: true };

export const MOVED: readonly Move[] = [
  // The Database is the Compendium.
  { from: "/db", to: "/compendium", exact: true, below: true },
  // Guides is the Library; a built-in plan's page is under its plans.
  { from: "/guides/view", to: "/library/view", exact: true },
  { from: "/guides", to: "/library", exact: true },
  { from: "/guides", to: "/library/plans", below: true },
  // The Planner is Generate plans.
  { from: "/tools/planner", to: "/tools/generate", exact: true },
];

/**
 * Where a page at `path` (from the game's home, a trailing slash or not) moved to, by `moves`; null
 * if it did not. Self-contained (no imports, no other names of this module): the 404 page runs its
 * source inline.
 */
export function movedTo(path: string, moves: readonly Move[]): string | null {
  const p = path.replace(/\/+$/, "") || "/";
  for (const m of moves) {
    if (m.exact && p === m.from) return m.to;
    if (m.below && p.startsWith(m.from + "/")) return m.to + p.slice(m.from.length);
  }
  return null;
}

/** The Netlify `_redirects` lines for `moves`, for the game's pages under `root` ("/dc2"). */
export const netlifyRedirects = (root: string, moves: readonly Move[] = MOVED) =>
  moves
    .flatMap((m) => [
      ...(m.exact ? [`${root}${m.from}  ${root}${m.to}  301`] : []),
      ...(m.below ? [`${root}${m.from}/*  ${root}${m.to}/:splat  301`] : []),
    ])
    .join("\n") + "\n";
