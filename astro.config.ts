import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import devPages from "./integrations/dev-pages";
import gamedata from "./integrations/gamedata";
import plans from "./integrations/plans";
import pwa from "./integrations/pwa";
import redirects from "./integrations/redirects";
import { FRONT_PAGE } from "./src/lib/app/games";
import { GAME_PATH, isIndexed } from "./src/lib/app/site";

// The address the build is for: given (`PUBLIC_SITE_URL`), or Netlify's own in its production
// build (`URL`). Previews and local builds have none, and write no sitemap.
const { env } = process;
const address =
  env.PUBLIC_SITE_URL ??
  (env.NETLIFY === "true" && env.CONTEXT === "production" ? env.URL : undefined);
const url = address ? new URL(address) : undefined;
// An address with a path puts the whole site under that path (nothing published has one).
const base = url?.pathname;

/** A page's path from the site's root, whatever base path the build is for. */
const fromRoot = (page: string) =>
  new URL(page).pathname.slice((base ?? "").replace(/\/$/, "").length);

// https://docs.astro.build/en/reference/configuration/
export default defineConfig({
  site: url?.href,
  base,
  // sitemap() and redirects() come after pwa(): the files they write are for crawlers and the host,
  // and stay out of the offline cache. The sitemap lists the pages search engines may show
  // (`NOINDEX` in src/lib/app/site.ts).
  integrations: [
    react(),
    gamedata(),
    devPages({ game: GAME_PATH }),
    plans(),
    pwa({ home: GAME_PATH }),
    redirects({ game: GAME_PATH }),
    sitemap({
      // The root is listed only when it is a page of its own, not while it leads to the one game.
      filter: (page) => isIndexed(fromRoot(page)) && (FRONT_PAGE || fromRoot(page) !== "/"),
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
