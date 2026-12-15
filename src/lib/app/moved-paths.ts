/**
 * Pages that moved within a game's pages, as paths from the game's home. The build writes them as
 * Netlify redirects (`_redirects`, a 301 each, which search engines follow), and the 404 page sends
 * the browser on by the same table on any other host, query and hash kept.
 *
 * `exact` moves the page itself, `below` the pages under it (`/db/weapons/x` → `/compendium/weapons/x`),
 * `child` the pages one level under it (`/guides/x` → `/guides/p/x`, not `/guides/g/x`).
 * The first rule that matches wins. Pages that still exist at an old path (`/guides/combine`, which
 * sends the browser on itself; `/guides/view`) are served as they are: Netlify serves a file before a
 * redirect, and the 404 page is only shown for a page that does not exist.
 */
export type Move = { from: string; to: string; exact?: true; below?: true; child?: true };

export const MOVED: readonly Move[] = [
  // The Database is the Compendium.
  { from: "/db", to: "/compendium", exact: true, below: true },
  // The Planner is Generate plans, and Combine plans is Collections.
  { from: "/tools/planner", to: "/guides/generate", exact: true },
  { from: "/tools/combine", to: "/tools/collections", exact: true },
  // A built-in plan's page was /guides/<id>; plans are under /guides/p/ beside the guides' /guides/g/.
  { from: "/guides", to: "/guides/p", child: true },
];

/**
 * Pages only the browser can show: the player's own guides, plans and maps, by the id in their
 * address (`/guides/g/<id>`, `/guides/p/<id>`, `/edit` after either, `/tools/maps/<id>`), and the page that shows each, which
 * reads the id from the address. Netlify serves that page at the address (a rewrite, `200`); a
 * built-in plan's page, a file, is served first. Elsewhere the 404 page sends the browser to it with
 * `?id=<id>`, and the page puts the address back; offline, the service worker serves it.
 */
export const SHELLS = [
  { from: "/guides/g/:id/edit", to: "/guides/edit" },
  { from: "/guides/p/:id/edit", to: "/guides/edit" },
  { from: "/guides/g/:id", to: "/guides/view" },
  { from: "/guides/p/:id", to: "/guides/view" },
  { from: "/tools/maps/:id", to: "/tools/maps/edit" },
] as const;
export type Shell = { from: string; to: string };

/**
 * The page that shows `path` (from the game's home) and the id in it, by `shells`; null for any
 * other path. Self-contained, like `movedTo`: the 404 page and the service worker run its source.
 */
export function shellFor(
  path: string,
  shells: readonly Shell[],
): { to: string; id: string } | null {
  for (const s of shells) {
    const m = new RegExp(`^${s.from.replace(":id", "([^/]+)")}/?$`).exec(path);
    if (m) return { to: s.to, id: decodeURIComponent(m[1]) };
  }
  return null;
}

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
    if (m.child && p.startsWith(m.from + "/") && !p.slice(m.from.length + 1).includes("/"))
      return m.to + p.slice(m.from.length);
  }
  return null;
}

/**
 * The Netlify `_redirects` lines for `moves` (a 301 each) and `shells` (a rewrite each), for the
 * game's pages under `root` ("/dc2").
 */
export const netlifyRedirects = (
  root: string,
  moves: readonly Move[] = MOVED,
  shells: readonly Shell[] = SHELLS,
) =>
  [
    ...moves.flatMap((m) => [
      ...(m.exact ? [`${root}${m.from}  ${root}${m.to}  301`] : []),
      ...(m.below ? [`${root}${m.from}/*  ${root}${m.to}/:splat  301`] : []),
      ...(m.child ? [`${root}${m.from}/:id  ${root}${m.to}/:id  301`] : []),
    ]),
    ...shells.map((s) => `${root}${s.from}  ${root}${s.to}/  200`),
  ].join("\n") + "\n";
