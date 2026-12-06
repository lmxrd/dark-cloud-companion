import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import gamedata from "./integrations/gamedata";
import plans from "./integrations/plans";
import pwa from "./integrations/pwa.mjs";
import { FRONT_PAGE } from "./src/lib/games";
import { GAME_PATH, isIndexed } from "./src/lib/site";

function getSiteInfo(): { site: string | undefined; base: string | undefined } {
  // Netlify's production build knows its own address (URL); previews and local builds have none.
  const address =
    process.env.PUBLIC_SITE_URL ??
    (process.env.NETLIFY === "true" && process.env.CONTEXT === "production"
      ? process.env.URL
      : undefined);
  if (!address) {
    return { site: undefined, base: undefined };
  }

  const url = new URL(address);

  return { site: url.href, base: url.pathname };
}

const { site, base } = getSiteInfo();
/** A page's path from the site's root, whatever base path the build is for. */
const fromRoot = (page: string) =>
  new URL(page).pathname.slice((base ?? "").replace(/\/$/, "").length);

// https://docs.astro.build/en/reference/configuration/
export default defineConfig({
  site: site,
  // A base path only when the build is given an address that has one (the end-to-end tests).
  base: base,
  output: "static",
  // sitemap() comes after pwa(): the files it writes are for crawlers and stay out of the offline
  // cache. It lists the pages search engines may show (`NOINDEX` in src/lib/site.ts), and only in a
  // build that knows its address.
  integrations: [
    react(),
    gamedata(),
    plans(),
    pwa({ home: GAME_PATH }),
    sitemap({
      // The root is listed only when it is a page of its own, not while it leads to the one game.
      filter: (page) => isIndexed(fromRoot(page)) && (FRONT_PAGE || fromRoot(page) !== "/"),
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
