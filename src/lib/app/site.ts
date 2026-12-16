import { RETIRED_PLANS } from "../guide/compat/retired";

/**
 * Where the app lives. Canonical links, link previews, the sitemap and robots.txt always name this
 * address, whichever host a build is for (a preview, the GitHub Pages copy), so search engines see
 * one site.
 */
export const SITE_ORIGIN = "https://georamaworkshop.net";

/**
 * Each game's companion lives under a path of its own, so others can stand beside it (`/dc`, `/rg`).
 * So far there is one: Dark Chronicle (Dark Cloud 2).
 */
export const GAME_PATH = "/dc2";

/**
 * Pages that are personal, or empty without saved data: kept out of search engines and the sitemap.
 * Paths from the site's root: without the deployment base and without a trailing slash.
 */
export const NOINDEX = [
  `${GAME_PATH}/settings`,
  // The Tracking page on the chapter the player is in: each chapter has a page of its own.
  `${GAME_PATH}/chapters`,
  // The old progress overview, which sends the browser on to the home page.
  `${GAME_PATH}/overview`,
  `${GAME_PATH}/guides/view`,
  // The old dashboard's "By guide" tab, which sends the browser on to the Tracking page.
  `${GAME_PATH}/by-guide`,
  // The editor of the player's own guides and plans (/guides/edit), and its old addresses.
  `${GAME_PATH}/tools/editor`,
  `${GAME_PATH}/tools/planner/editor`,
  `${GAME_PATH}/guides/edit`,
  // The page that shows a map of the player's own (/tools/maps/<id>).
  `${GAME_PATH}/tools/maps/edit`,
  // Combine plans' old addresses, which send the browser on to /tools/collections.
  `${GAME_PATH}/tools/planner/combine`,
  `${GAME_PATH}/guides/combine`,
  // Retired built-in plans' pages, which send the browser on to the plan that took their place.
  ...Object.keys(RETIRED_PLANS).map((id) => `${GAME_PATH}/guides/p/${id}`),
  "/moving",
  "/404",
];

const trim = (pathname: string) => pathname.replace(/\/+$/, "") || "/";

/** Whether search engines may list the page at a path (from the site's root). */
export const isIndexed = (pathname: string) => !NOINDEX.includes(trim(pathname));

/** A page's one address (its path from the site's root), as the host answers it: with a trailing slash. */
export const canonicalUrl = (pathname: string) => {
  const path = trim(pathname);
  return SITE_ORIGIN + (path === "/" ? "/" : `${path}/`);
};
