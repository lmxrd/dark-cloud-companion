import { expect, test } from "@playwright/test";
import { basePath } from "./helpers";
import { builtinPlan } from "./plans";

// Pages that moved (MOVED in src/lib/app/moved-paths.ts). Netlify answers them with a 301; on any
// other host, as here, the 404 page sends the browser on, query and hash kept.
test.describe("old addresses lead to the pages that took their place", () => {
  for (const [from, to] of [
    ["/db/", /\/compendium\/?$/],
    ["/db/weapons/poison-wrench/", /\/compendium\/weapons\/poison-wrench\/?$/],
    ["/db/weapons?type=sword#list", /\/compendium\/weapons\/?\?type=sword#list$/],
    ["/tools/planner/?target=chronicle-2", /\/guides\/generate\/?\?target=chronicle-2$/],
    ["/tools/combine/?plans=a,b", /\/tools\/collections\/?\?plans=a,b$/],
    ["/guides/view/?id=main", /\/chapters\/?$/],
    [
      `/guides/${builtinPlan("island-king/balanced").id}/?view=map`,
      new RegExp(`/guides/p/${builtinPlan("island-king/balanced").id}/?\\?view=map$`),
    ],
  ] as const)
    test(from, async ({ page }) => {
      await page.goto(`${basePath}${from}`);
      await expect(page).toHaveURL(to);
    });
});
