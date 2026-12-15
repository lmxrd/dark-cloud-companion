// The game's pages that moved (MOVED in src/lib/app/moved-paths.ts), written after the build as
// Netlify redirects (`_redirects`, a 301 each). It runs after pwa(): Netlify never serves the file,
// so it must stay out of the offline cache.
import type { AstroIntegration } from "astro";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { netlifyRedirects } from "../src/lib/app/moved-paths.ts";

/** @param options.game The game's path from the site's root ("/dc2"). */
export default function redirects({ game }: { game: string }): AstroIntegration {
  /** The deployment base path ("" when served from the root). */
  let base = "";
  return {
    name: "gw-redirects",
    hooks: {
      "astro:config:setup": ({ config }) => {
        base = config.base.replace(/\/+$/, "");
      },
      "astro:build:done": ({ dir }) => {
        writeFileSync(join(fileURLToPath(dir), "_redirects"), netlifyRedirects(`${base}${game}`));
      },
    },
  };
}
