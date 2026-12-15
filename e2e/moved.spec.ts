import { expect, test } from "@playwright/test";
import { basePath } from "./helpers";
import { builtinPlan } from "./plans";

// Pages that moved (MOVED in src/lib/app/moved-paths.ts). Netlify answers them with a 301; on any
// other host, as here, the 404 page sends the browser on, query and hash kept.
test.describe("old addresses lead to the pages that took their place", () => {
  const plan = builtinPlan("island-king/balanced").id;
  for (const [from, to] of [
    ["/guides/", /\/library\/?$/],
    ["/guides/?q=zero", /\/library\/?\?q=zero$/],
    [`/guides/${plan}/?view=map`, new RegExp(`/library/plans/${plan}/?\\?view=map$`)],
    ["/db/", /\/compendium\/?$/],
    ["/db/weapons/poison-wrench/", /\/compendium\/weapons\/poison-wrench\/?$/],
    ["/db/weapons?type=sword#list", /\/compendium\/weapons\/?\?type=sword#list$/],
    ["/tools/planner/?target=chronicle-2", /\/tools\/generate\/?\?target=chronicle-2$/],
    ["/guides/view/?id=main", /\/chapters\/?$/],
  ] as const)
    test(from, async ({ page }) => {
      await page.goto(`${basePath}${from}`);
      await expect(page).toHaveURL(to);
    });
});
