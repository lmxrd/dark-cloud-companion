import type { Page } from "@playwright/test";

/** The base path the site is built for in these tests (`base` in astro.config.ts). */
export const rootPath = "/georama-workshop";
/** Where the game's pages are: the paths the tests name ("/db/weapons") are below it. */
export const basePath = `${rootPath}/dc2`;

/** The app's persisted state (localStorage), parsed. */
export const readState = (page: Page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem("dcc:state");
    return raw ? JSON.parse(raw) : null;
  });

export const activeProfile = async (page: Page) => {
  const s = await readState(page);
  return s.profiles[s.activeProfile];
};

/**
 * Navigate and wait until every Astro island has hydrated. Server-rendered content is visible before React takes
 * over, and interacting with it in that window loses events.
 */
export async function go(page: Page, url: string) {
  await page.goto(basePath + url);
  await hydrated(page);
}

/** Like `go`, for the pages that are not a game's: the front page ("/") and "/moving". */
export async function goRoot(page: Page, url: string) {
  await page.goto(rootPath + url);
  await hydrated(page);
}

/**
 * Every Astro island on the page has hydrated and shows the saved state (see `go`). Astro drops an
 * island's `ssr` attribute as soon as React has been told to hydrate it; React does the work, and
 * then renders again with what is stored in the browser, in tasks of its own after that. On a busy
 * machine a click or a choice made in between is undone by that second render, so this also waits
 * until the page has nothing left to do.
 */
async function hydrated(page: Page) {
  await page.waitForFunction(
    () => ![...document.querySelectorAll("astro-island")].some((i) => i.hasAttribute("ssr")),
  );
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        const idle = (then: () => void) => requestIdleCallback(then, { timeout: 2000 });
        idle(() => idle(done));
      }),
  );
}

/**
 * Reload and wait for the islands, like `go`. A bare `page.reload()` returns while the page is
 * still the server's markup: a click right after it can land before React listens and be lost
 * (that made "dashboard tabs and chapters are paths" fail now and then on a busy machine).
 */
export async function reload(page: Page) {
  await page.reload();
  await hydrated(page);
}

/** The planner's target-weapon dropdown (the weapons of the active type tab). */
export const targetPicker = (page: Page) => page.getByLabel("Choose the end weapon");
/** The planner's custom start-weapon dropdown (limited to the target's build-up ancestors). */
export const startPicker = (page: Page) => page.getByLabel("Choose the start weapon");
/** The planner's weapon-type tab strip (icon-only tabs on the left of the generator). */
export const typeTabs = (page: Page) => page.getByRole("tablist", { name: "Weapon type" });
