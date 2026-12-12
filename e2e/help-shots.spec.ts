// Takes the help page's screenshots (src/assets/help/, a light and a dark one of each). Not part of
// the test run: take them again after a change to what they show, and commit them.
//   pnpm help:shots
import { test, type Page } from "@playwright/test";
import { join } from "node:path";
import { go } from "./helpers";
import { builtinPlan } from "./plans";

test.skip(!process.env.HELP_SHOTS, "only with pnpm help:shots");
test.use({ viewport: { width: 1040, height: 760 }, deviceScaleFactor: 2 });

const OUT = join(import.meta.dirname, "../src/assets/help");
/** The most of the page a screenshot shows (CSS pixels). */
const HEIGHT = 520;

interface Shot {
  name: string;
  path: () => string;
  /** The part of the page to show; the screenshot starts at its top. */
  from: (page: Page) => ReturnType<Page["locator"]>;
  /** Room to leave around that part (CSS pixels), where it has no padding of its own. */
  margin?: number;
  /** What to do before going to the page. */
  setup?: (page: Page) => Promise<void>;
}
const startPlan = async (page: Page) => {
  await go(page, `/guides/${builtinPlan("island-king/balanced").id}`);
  await page.getByRole("button", { name: "Start this plan" }).click();
};
const shots: Shot[] = [
  // The home page with a weapon plan on.
  { name: "home", path: () => "/", from: (page) => page.locator("main"), setup: startPlan },
  {
    name: "dashboard",
    // Chapter 2 with a weapon plan on: its steps among the story's moments, its cost beside them.
    path: () => "/chapters/2",
    from: (page) => page.locator("main"),
    setup: startPlan,
  },
  {
    name: "builds",
    path: () => "/guides",
    from: (page) => page.getByRole("region", { name: "Weapon builds" }),
    margin: 12,
  },
  {
    name: "plan",
    path: () => `/guides/${builtinPlan("island-king/balanced").id}`,
    from: (page) => page.locator("main"),
  },
];

for (const theme of ["light", "dark"] as const)
  for (const shot of shots)
    test(`${shot.name}, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await shot.setup?.(page);
      await go(page, shot.path());
      const part = shot.from(page);
      // To the top of the view, clear of the bars that stay in place while scrolling.
      await part.evaluate((el) => {
        (el as HTMLElement).style.scrollMarginTop = "76px";
        el.scrollIntoView({ block: "start" });
      });
      await page.evaluate(() => document.fonts.ready);
      const box = (await part.boundingBox())!;
      const m = shot.margin ?? 0;
      await page.screenshot({
        path: join(OUT, `${shot.name}-${theme}.png`),
        clip: {
          x: box.x - m,
          y: box.y - m,
          width: box.width + 2 * m,
          height: Math.min(HEIGHT, box.height) + m,
        },
      });
    });
