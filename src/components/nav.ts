import {
  BookOpenIcon,
  HouseIcon,
  BookMarkedIcon,
  ListChecksIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";
import type { Translate } from "@/i18n";
import { TRACKING_PATH } from "@/components/tracking/route";
import { DB_KINDS, DB_LISTS, DB_PARENT, NAV_LISTS, type DbList } from "@/lib/db/routes";

type NavChild = {
  title: string;
  href: string;
  /** A count shown next to it (e.g. shopping lines left). */
  badge?: number;
  /** Marked on its own page only, not on the pages below it (My guides, not a built-in plan's page). */
  exact?: boolean;
};
export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  children?: NavChild[];
};

/** The Tools pages, under /tools/. */
const TOOL_PAGES = ["compare", "collections", "shopping", "spheres", "grind", "maps"] as const;
/** Pages under /guides/ for making a guide or plan (Guides' New menu), named in the breadcrumb;
 * /guides/edit, the editor of one the player has, is named Edit. */
const GUIDE_PAGES = ["generate", "create-plan", "create-guide"] as const;

/** The main sections: the sidebar on wide screens, the bottom tab bar on phones. */
export function mainNav(t: Translate): NavItem[] {
  return [
    { title: t("nav.home"), href: "/", icon: HouseIcon },
    { title: t("nav.tracking"), href: TRACKING_PATH, icon: ListChecksIcon },
    // Everything there is to follow: the player's guides, plans and collections, the story, and the
    // built-in plans.
    { title: t("nav.guides"), href: "/guides", icon: BookMarkedIcon },
    {
      title: t("nav.tools"),
      href: "/tools",
      icon: WrenchIcon,
      children: TOOL_PAGES.map((page) => ({
        title: t(`nav.${page}` as const),
        href: `/tools/${page}`,
      })),
    },
    {
      title: t("nav.db"),
      href: "/compendium",
      icon: BookOpenIcon,
      children: NAV_LISTS.map((page) => ({
        title: t(`nav.${page}` as const),
        href: `/compendium/${page}`,
      })),
    },
  ];
}

export const isActive = (href: string, pathname: string) => {
  const path = href.split("?")[0];
  return path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(`${path}/`);
};

/**
 * The sub-item to mark for the current page: the most specific path match, and for sub-items with a
 * query (`/tools/compare?plans=…`) only when the page's query matches too. `search` is only known in
 * the browser; pass "" on the server.
 */
export function activeChild(item: NavItem, pathname: string, search: string): string | undefined {
  pathname = dbNavPath(pathname);
  const path = (href: string) => href.split("?")[0];
  const matches = (item.children ?? []).filter((c) =>
    c.exact ? pathname.replace(/\/$/, "") === path(c.href) : isActive(c.href, pathname),
  );
  if (!matches.length) return undefined;
  const longest = Math.max(...matches.map((c) => path(c.href).length));
  const params = new URLSearchParams(search);
  return matches
    .filter((c) => path(c.href).length === longest)
    .find((c) => {
      const query = c.href.split("?")[1];
      return !query || [...new URLSearchParams(query)].every(([k, v]) => params.get(k) === v);
    })?.href;
}

/** A section is active on its own page and on any of its sub-pages. */
export const isSectionActive = (item: NavItem, pathname: string) =>
  isActive(item.href, pathname) || (item.children ?? []).some((c) => isActive(c.href, pathname));

export type Crumb = { label: string; href?: string };

/** The database list a /compendium path belongs to (`/compendium/towns/x` → `places`). */
function dbListOf(pathname: string): DbList | undefined {
  const [head, seg] = pathname.replace(/^\/|\/$/g, "").split("/");
  if (head !== "compendium" || !seg) return undefined;
  if ((DB_LISTS as readonly string[]).includes(seg)) return seg as DbList;
  return Object.values(DB_KINDS).find((k) => k.segment === seg)?.list;
}

/** A /compendium page's path as its list's (`/compendium/towns/x` → `/compendium/places/x`), for marking the menu. */
const dbNavPath = (pathname: string) => {
  const list = dbListOf(pathname);
  if (!list) return pathname;
  const parts = pathname.replace(/^\/|\/$/g, "").split("/");
  return "/" + ["compendium", DB_PARENT[list] ?? list, ...parts.slice(2)].join("/");
};

/**
 * Breadcrumb from the pathname: sub-pages get their section as the first crumb, and a detail page
 * (a weapon) gets its list page in between. `page` names the current page when the path can't.
 */
export function crumbsFor(
  t: Translate,
  pathname: string,
  page?: string,
  parents: Crumb[] = [],
): Crumb[] {
  const [head, sub, ...rest] = pathname.replace(/^\/|\/$/g, "").split("/");
  if (head === "compendium") {
    const home = { label: t("nav.db"), href: "/compendium" };
    const list = dbListOf(pathname);
    if (!sub || !list) return [{ label: t("nav.db") }];
    // A list under another (abilities under weapons) has its parent's crumb before its own.
    const parent = DB_PARENT[list];
    const top = parent
      ? [home, { label: t(`nav.${parent}` as const), href: `/compendium/${parent}` }]
      : [home];
    const listLabel = t(`nav.${list}` as const);
    return sub === list && !rest.length
      ? [...top, { label: listLabel }]
      : [
          ...top,
          { label: listLabel, href: `/compendium/${list}` },
          ...parents,
          { label: page ?? rest.at(-1) ?? sub },
        ];
  }
  if (!head) return [{ label: t("nav.home") }];
  if (`/${head}` === TRACKING_PATH) return [{ label: t("nav.tracking") }];

  const label =
    {
      guides: t("nav.guides"),
      tools: t("nav.tools"),
      settings: t("nav.settings"),
      about: t("nav.about"),
      help: t("nav.help"),
      moving: t("moving.title"),
      "404": t("notFound.title"),
    }[head] ?? head;

  // A map of the player's own (/tools/maps/<id>), named by the page once it has read it.
  if (head === "tools" && sub === "maps" && rest.length)
    return [
      { label, href: "/tools" },
      { label: t("nav.maps"), href: "/tools/maps" },
      { label: page ?? t("nav.map") },
    ];
  if (head === "tools" && sub)
    return (TOOL_PAGES as readonly string[]).includes(sub)
      ? [
          { label, href: "/tools" },
          { label: t(`nav.${sub as (typeof TOOL_PAGES)[number]}` as const) },
        ]
      : [{ label, href: "/tools" }];
  // A guide's or plan's page (/guides/g/<id>, /guides/p/<id>), its editor (/edit after either, or
  // /guides/edit), and the pages for making one.
  if (head === "guides" && sub)
    return [
      { label, href: "/guides" },
      {
        label:
          sub === "edit" || rest.at(-1) === "edit"
            ? t("nav.editor")
            : (GUIDE_PAGES as readonly string[]).includes(sub)
              ? t(`nav.${sub as (typeof GUIDE_PAGES)[number]}` as const)
              : (page ?? t("nav.guide")),
      },
    ];
  return [{ label }];
}
