import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import gamedata from "./integrations/gamedata";
import plans from "./integrations/plans";
import pwa from "./integrations/pwa.mjs";
import seo from "./integrations/seo";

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

// https://docs.astro.build/en/reference/configuration/
export default defineConfig({
  site: site,
  // The site is served from the repo subpath on GitHub Pages.
  base: base,
  output: "static",
  // seo() comes after pwa(): the files it writes are for crawlers and stay out of the offline cache.
  integrations: [react(), gamedata(), plans(), pwa(), seo()],
  vite: {
    plugins: [tailwindcss()],
  },
});
