// Pages served by the dev server only, for working on the app's own content (the map editor, listed
// under Tools in the dev server): they are never part of a build, so they are never published or
// tested as pages of the site.
import type { AstroIntegration } from "astro";

/** @param options.game The game's path from the site's root ("/dc2"). */
export default function devPages({ game }: { game: string }): AstroIntegration {
  return {
    name: "gw-dev-pages",
    hooks: {
      "astro:config:setup": ({ command, injectRoute }) => {
        if (command !== "dev") return;
        injectRoute({
          pattern: `${game}/tools/map-editor`,
          entrypoint: "./src/dev/map-editor.astro",
          prerender: true,
        });
        // Trials of map editor libraries (src/dev/spikes/), to compare them.
        injectRoute({
          pattern: `${game}/tools/map-editor/try/[lib]/[town]`,
          entrypoint: "./src/dev/spikes/spike.astro",
          prerender: true,
        });
      },
    },
  };
}
