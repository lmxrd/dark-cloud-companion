import planIds from "@/data/plan-ids.json";
import { GAME_PATH } from "./site";

/**
 * Where a page or file is, in two steps. The site may be served from a subpath (`base` in
 * astro.config.ts; "/" for the published site), and the game's pages are under the game's own path
 * below that (`GAME_PATH`, "/dc2"). The app's code names its pages without either ("/compendium/weapons").
 */
const deployBase = () => import.meta.env.BASE_URL.replace(/\/$/, "");

const strip = (pathname: string, prefix: string) => {
  if (!prefix || (pathname !== prefix && !pathname.startsWith(`${prefix}/`))) return pathname;
  return pathname.slice(prefix.length) || "/";
};

/** The address of something at the site's root: its files (the logo, the service worker) and the pages outside the games ("/moving"). */
export const withRoot = (path: string) => deployBase() + path;

/** The address of one of the game's pages ("/library"). */
export const withBase = (path: string) => deployBase() + GAME_PATH + path;

/** A pathname from the site's root: without the deployment base. */
export const stripRoot = (pathname: string) => strip(pathname, deployBase());

/** A pathname as the app names its pages: without the deployment base and the game's path. */
export const stripBase = (pathname: string) => strip(stripRoot(pathname), GAME_PATH);

const catalogue = new Set<string>(planIds);

/** Whether a guide is a built-in plan, which has a static page of its own (`/library/plans/<id>`). */
export const hasGuidePage = (id: string) => catalogue.has(id);

/**
 * A guide's page, as the app names its pages: a built-in plan's own page ("/library/plans/island-king-42c60d"),
 * the page for any other guide ("/library/view?id=…").
 */
export const guidePath = (id: string) =>
  id === STORY_ID
    ? STORY_PATH
    : catalogue.has(id)
      ? `/library/plans/${id}`
      : `/library/view?id=${encodeURIComponent(id)}`;

/** The story's id among the guides (`MAIN_GUIDE_ID`), and its page: Tracking, where it is shown. */
const STORY_ID = "main";
export const STORY_PATH = "/chapters";
