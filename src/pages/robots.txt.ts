import type { APIRoute } from "astro";
import { SITE_ORIGIN } from "@/lib/site/site";

// The sitemap is written by @astrojs/sitemap (astro.config.ts).
export const GET: APIRoute = () =>
  new Response(`User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap-index.xml\n`);
