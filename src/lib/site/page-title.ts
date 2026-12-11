import type { Translate } from "@/i18n";

/**
 * A page's full title as the browser tab and search results show it: the page's own title, the
 * game and the app ("Island King · Dark Cloud 2 (Dark Chronicle) · Georama Workshop"); the game's
 * home, which has none, is titled for the game. Used by `Layout.astro` and by islands whose tabs
 * change the path without loading a page (`usePageTitle`).
 */
export const pageTitle = (t: Translate, title?: string) =>
  title
    ? `${title} · ${t("app.game")} · ${t("app.name")}`
    : `${t("seo.homeTitle")} · ${t("app.name")}`;
