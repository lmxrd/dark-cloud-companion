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

/** The address of one of the game's pages ("/guides"). */
export const withBase = (path: string) => deployBase() + GAME_PATH + path;

/** A pathname from the site's root: without the deployment base. */
export const stripRoot = (pathname: string) => strip(pathname, deployBase());

/** A pathname as the app names its pages: without the deployment base and the game's path. */
export const stripBase = (pathname: string) => strip(stripRoot(pathname), GAME_PATH);

const catalogue = new Set<string>(planIds);

/** Whether a guide is a built-in plan, which has a static page of its own (`/guides/p/<id>`). */
export const hasGuidePage = (id: string) => catalogue.has(id);

/** What names a guide's page: its id, and whether it is a plan (weapon work) or a guide (notes). */
export type Addressed = {
  id: string;
  source?: "story" | "guide" | "plan";
  build?: unknown;
  steps?: readonly { build?: unknown; buildUp?: unknown; prepare?: unknown }[];
};

/** Whether a guide as shown is a plan: one weapon's work, at `/guides/p/<id>`. */
export const isPlanLike = (g: Addressed) =>
  catalogue.has(g.id) ||
  g.source === "plan" ||
  !!g.build ||
  !!g.steps?.some((s) => s.build || s.buildUp || s.prepare);

/**
 * A guide's page, as the app names its pages: a plan's at `/guides/p/<id>` (a built-in plan's
 * rendered on the server, the player's own shown by the browser), a guide's at `/guides/g/<id>`, the
 * story's on Tracking. Add `/edit` for the editor (`editHref`).
 */
export const guidePath = (g: Addressed) =>
  g.id === STORY_ID
    ? STORY_PATH
    : `/guides/${isPlanLike(g) ? "p" : "g"}/${encodeURIComponent(g.id)}`;

/**
 * The guide or plan a page's path names (from the game's home): `/guides/g/<id>`, `/guides/p/<id>`,
 * with `/edit` for the editor; undefined for any other path.
 */
export function guideAt(path: string): { id: string; plan: boolean; edit: boolean } | undefined {
  const m = /^\/guides\/([gp])\/([^/]+)(\/edit)?\/?$/.exec(path);
  return m ? { id: decodeURIComponent(m[2]), plan: m[1] === "p", edit: !!m[3] } : undefined;
}

/** The story's id among the guides (`MAIN_GUIDE_ID`), and its page: Tracking, where it is shown. */
const STORY_ID = "main";
export const STORY_PATH = "/chapters";
