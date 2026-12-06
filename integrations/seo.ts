// After the build, write sitemap.xml (every page search engines may list, at its canonical address)
// and robots.txt. It runs after the service worker is written (see astro.config.ts), so neither file
// is precached.
import type { AstroIntegration } from "astro";
import { writeFileSync } from "node:fs";
import { canonicalUrl, isIndexed, SITE_ORIGIN } from "../src/lib/site";

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The sitemap of the pages at these paths (without the deployment base). */
export function sitemap(paths: string[]): string {
  const urls = [...new Set(paths.filter(isIndexed).map(canonicalUrl))].sort();
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...urls.map((url) => `  <url><loc>${escapeXml(url)}</loc></url>`),
    `</urlset>`,
    ``,
  ].join("\n");
}

export const robots = () => `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`;

export default function seo(): AstroIntegration {
  return {
    name: "dcc-seo",
    hooks: {
      "astro:build:done": ({ dir, pages }) => {
        writeFileSync(new URL("sitemap.xml", dir), sitemap(pages.map((p) => `/${p.pathname}`)));
        writeFileSync(new URL("robots.txt", dir), robots());
      },
    },
  };
}
