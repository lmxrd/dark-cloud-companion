import type { Page } from "@playwright/test";

/** Where the game's pages are: the paths the tests name ("/compendium/weapons") are below it. */
export const basePath = "/dc2";

/** The app's persisted state (localStorage), parsed. */
export const readState = (page: Page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem("gw:state");
    return raw ? JSON.parse(raw) : null;
  });

/**
 * A profile as the app stores a new one, for tests that put a state in the browser themselves;
 * `more` replaces or adds fields.
 */
export const testProfile = (
  id = "p1",
  name = "Playthrough 1",
  more: Record<string, unknown> = {},
) => ({
  id,
  name,
  createdAt: 1,
  checks: {},
  view: { hideDone: false, hidePostgame: false, showFacts: true },
  guides: [],
  plans: [],
  collections: [],
  followed: [{ kind: "story", on: true }],
  dashboard: { view: "chapter", currentChapter: null },
  shopping: { goals: [], have: {}, invent: [], group: "stops" },
  ...more,
});

/**
 * A profile as version 3 stored it (before guides, plans and collections were stored apart), for
 * the tests of reading old data; `more` replaces or adds fields.
 */
export const testProfileV3 = (
  id = "p1",
  name = "Playthrough 1",
  more: Record<string, unknown> = {},
) => {
  const { plans: _p, collections: _c, followed: _f, ...rest } = testProfile(id, name);
  return { ...rest, activeGuides: ["main"], ...more };
};

/** The ids of what a profile follows and has switched on, in order ("main" for the story). */
export const followedOn = (p: { followed: { kind: string; id?: string; on: boolean }[] }) =>
  p.followed.filter((f) => f.on).map((f) => (f.kind === "story" ? "main" : f.id!));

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
  await page.goto(url);
  await hydrated(page);
}

/**
 * Every Astro island on the page has hydrated and shows the saved state (see `go`). Astro drops an
 * island's `ssr` attribute as soon as React has been told to hydrate it; React does the work, and
 * then renders again with what is stored in the browser, in tasks of its own after that. On a busy
 * machine a click or a choice made in between is undone by that second render, so this also waits
 * until the page has nothing left to do.
 */
export async function hydrated(page: Page) {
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

/**
 * Starts a built-in plan from its page and waits for the copy's page that Start goes on to, so that
 * the next navigation doesn't race it.
 */
export async function startPlan(page: Page, id: string) {
  await go(page, `/guides/p/${id}`);
  await page.getByRole("button", { name: "Start this plan" }).click();
  // The copy's page, /guides/p/<copy id>: shown by /guides/view, which the 404 page sends the browser
  // to here (Netlify serves it at the address), and which puts the address back.
  await page.waitForFunction(
    (id) =>
      /\/guides\/p\/[^/]+\/?$/.test(location.pathname) &&
      !location.pathname.includes(id) &&
      !document.title.startsWith("Page not found") &&
      !!document.querySelector("main h1"),
    id,
  );
  await hydrated(page);
}
