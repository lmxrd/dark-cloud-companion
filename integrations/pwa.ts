// Minimal offline support: after the build, write a service worker that precaches every output file
// except the pages of single database things (`/compendium/<kind>/<id>`, about 1,500 of them) and of the
// built-in plans (`/guides/<id>`, large: every step rendered): those are cached when first opened, or
// all at once from Settings ("Save all for offline").
import type { AstroIntegration } from "astro";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { SHELLS, shellFor } from "../src/lib/app/moved-paths.ts";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/**
 * The solver's wasm is emitted twice: once for the planner's worker, which uses it, and once more by
 * the main build, which nothing references. Every file is precached, so the stray copy would double
 * the 3.5 MB solver download: remove wasm files no script refers to.
 */
function dropUnusedWasm(dir: string) {
  if (!existsSync(dir)) return;
  const names = readdirSync(dir);
  const scripts = names
    .filter((n) => n.endsWith(".js"))
    .map((n) => readFileSync(join(dir, n), "utf8"));
  for (const n of names)
    if (n.endsWith(".wasm") && !scripts.some((s) => s.includes(n))) rmSync(join(dir, n));
}

/** Files the app never fetches: og.png is for link previews and robots.txt for crawlers. */
const NOT_CACHED = ["sw.js", "og.png", "robots.txt"];
/** Pages of single database things and of built-in plans, of any game (`dc2/compendium/<kind>/<id>`, `dc2/guides/<id>`). */
const isLazyPage = (file: string) =>
  /^[^/]+\/compendium\/[^/]+\/.+\/index\.html$/.test(file) ||
  /^[^/]+\/guides\/p\/[^/]+\/index\.html$/.test(file);

/**
 * @param options.home The path of the page shown when a page is opened offline that is not saved ("/dc2").
 */
export default function pwa({ home }: { home: string }): AstroIntegration {
  /** The deployment base path ("" when served from the root). */
  let base = "";
  return {
    name: "gw-pwa",
    hooks: {
      "astro:config:setup": ({ config }) => {
        base = config.base.replace(/\/+$/, "");
      },
      "astro:build:done": ({ dir }) => {
        const root = fileURLToPath(dir);
        dropUnusedWasm(join(root, "_astro"));
        const all = walk(root)
          .map((f) => relative(root, f).split(sep).join("/"))
          .filter((f) => !NOT_CACHED.includes(f) && !f.endsWith(".map"));
        // A page is cached under the URL the server answers for it: its directory, with the slash.
        const url = (f: string) =>
          `${base}/${f.endsWith("index.html") ? f.slice(0, -"index.html".length) : f}`;
        const pages = all.filter(isLazyPage);
        const pagesBytes = pages.reduce((n, f) => n + statSync(join(root, f)).size, 0);
        const hash = createHash("sha1");
        for (const f of all) hash.update(f).update(readFileSync(join(root, f)));
        const sw = readFileSync(new URL("./sw-template.js", import.meta.url), "utf8")
          .replace("__VERSION__", hash.digest("hex").slice(0, 12))
          .replace("__URLS__", JSON.stringify(all.filter((f) => !isLazyPage(f)).map(url)))
          .replace("__PAGES__", JSON.stringify(pages.map(url)))
          .replace("__PAGES_BYTES__", String(pagesBytes))
          .replace("__HOME__", `${base}${home}/`)
          // As functions: a string's `$` patterns would be read as replacement patterns.
          .replace("__SHELLS__", () => JSON.stringify(SHELLS))
          .replace("__SHELL_FOR__", () => shellFor.toString());
        writeFileSync(join(root, "sw.js"), sw);
      },
    },
  };
}
