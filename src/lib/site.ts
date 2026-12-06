/**
 * Where the app lives. Canonical links, link previews, the sitemap and robots.txt always name this
 * address, whichever host a build is for (a preview, the GitHub Pages copy), so search engines see
 * one site.
 */
export const SITE_ORIGIN = "https://georamaworkshop.net";

/**
 * Pages that are personal, or empty without saved data: kept out of search engines and the sitemap.
 * Paths without the deployment base and without a trailing slash.
 */
export const NOINDEX = ["/settings", "/guides/view", "/moving", "/404"];

const trim = (pathname: string) => pathname.replace(/\/+$/, "") || "/";

/** Whether search engines may list the page at a path (without the deployment base). */
export const isIndexed = (pathname: string) => !NOINDEX.includes(trim(pathname));

/** A page's one address (its path without the deployment base), as the host answers it: with a trailing slash. */
export const canonicalUrl = (pathname: string) => {
  const path = trim(pathname);
  return SITE_ORIGIN + (path === "/" ? "/" : `${path}/`);
};
