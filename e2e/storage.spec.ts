import { expect, test, type Page } from "@playwright/test";
import { activeProfile, go, readState } from "./helpers";
import { builtinPlan, releasedPlan } from "./plans";

const KEY = "dcc:state";

/** Store `value` once (not again on later navigations, which would hide what the app wrote). */
const seed = (page: Page, value: string) =>
  page.addInitScript(
    ([key, v]) => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem(key, v);
    },
    [KEY, value],
  );

const tickSomething = (page: Page) =>
  page
    .getByRole("checkbox", { name: /Brave Little Linda/ })
    .first()
    .click();

test.describe("stored data problems", () => {
  test("unreadable data is kept as a backup and explained", async ({ page }) => {
    await seed(page, "{ not json");
    await go(page, "/");
    await expect(page.getByRole("alert")).toContainText("couldn't be read");
    const backups = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith("dcc:state:backup-")),
    );
    expect(backups).toHaveLength(1);
    expect(await page.evaluate((k) => localStorage.getItem(k), backups[0])).toBe("{ not json");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download the backup" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("dcc-unreadable-backup.json");
  });

  test("data from a newer version is never written over", async ({ page }) => {
    const newer = JSON.stringify({ version: 99, something: "new" });
    await seed(page, newer);
    await go(page, "/");
    await expect(page.getByRole("alert")).toContainText("newer version");
    await tickSomething(page);
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(newer);
  });

  test("a newer version written by another tab stops this tab from saving", async ({ page }) => {
    await go(page, "/");
    const newer = JSON.stringify({ version: 99 });
    await page.evaluate(
      ([key, v]) => {
        localStorage.setItem(key, v);
        window.dispatchEvent(new StorageEvent("storage", { key, newValue: v }));
      },
      [KEY, newer],
    );
    await expect(page.getByRole("alert")).toContainText("newer version");
    await tickSomething(page);
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(newer);
  });

  test("what another tab saved is taken over, not written back", async ({ page }) => {
    await go(page, "/");
    await tickSomething(page);
    const box = page.getByRole("checkbox", { name: /Brave Little Linda/ }).first();
    await expect(box).toBeChecked();
    // The other tab's state: without the tick, and in a text of its own (indented).
    const state = await readState(page);
    state.profiles[state.activeProfile].checks = {};
    const other = JSON.stringify(state, null, 1);
    await page.evaluate(
      ([key, v]) => {
        localStorage.setItem(key, v);
        window.dispatchEvent(new StorageEvent("storage", { key, newValue: v }));
      },
      [KEY, other],
    );
    await expect(box).not.toBeChecked();
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(other);
    // This tab still saves its own changes.
    await tickSomething(page);
    await expect(box).toBeChecked();
    expect(Object.keys((await activeProfile(page)).checks)).toHaveLength(1);
  });

  test("a failed save is reported", async ({ page }) => {
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException("full", "QuotaExceededError");
      };
    });
    await go(page, "/");
    await tickSomething(page);
    await expect(page.getByRole("alert")).toContainText("can't be saved");
  });

  test("a missing active profile is repaired, keeping the profiles", async ({ page }) => {
    const p = {
      id: "p1",
      name: "Kept",
      createdAt: 1,
      checks: {},
      view: { hideDone: false, hidePostgame: false, showFacts: true, buyableOnly: true },
      activeGuides: ["main"],
      guides: [],
      dashboard: { view: "chapter", currentChapter: null },
      shopping: { goals: [], have: {}, invent: [], group: "stops" },
    };
    await seed(page, JSON.stringify({ version: 3, activeProfile: "gone", profiles: { p1: p } }));
    await go(page, "/settings");
    await expect(page.getByRole("button", { name: "Switch to Kept" })).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
});

test.describe("a profile saved by the first release", () => {
  // That release followed built-in plans in place: the switch, the step ticks and the shopping
  // goals pointed at the built-in plan's id.
  const released = releasedPlan("island-king/balanced");
  const done = released.steps.slice(0, 2);
  const saved = JSON.stringify({
    version: 3,
    activeProfile: "p1",
    profiles: {
      p1: {
        id: "p1",
        name: "Playthrough 1",
        createdAt: 1,
        checks: Object.fromEntries(done.map((s) => [`g:${released.id}:${s.id}`, true])),
        view: { hideDone: false, hidePostgame: false, showFacts: true, buyableOnly: true },
        activeGuides: ["main", released.id],
        guides: [],
        dashboard: { view: "chapter", currentChapter: null },
        shopping: {
          goals: [
            { id: "g1", kind: "build", guideId: released.id, stepIds: [released.steps[2].id] },
          ],
          have: {},
          invent: [],
          group: "stops",
        },
      },
    },
  });

  test("keeps the plan it followed as a guide of its own, with a pointer to the new version", async ({
    page,
  }) => {
    await seed(page, saved);
    await go(page, "/guides");
    // The plan is now the profile's own guide, still on the dashboard, marked as having a newer version.
    const mine = page.getByRole("region", { name: "My guides" });
    await expect(mine.getByRole("link", { name: new RegExp(released.title) })).toBeVisible();
    await expect(mine.getByText("Newer version available")).toBeVisible();
    await expect(
      mine.getByRole("switch", { name: `Show on dashboard: ${released.title}` }),
    ).toBeChecked();

    const p = await activeProfile(page);
    expect(p.guides).toHaveLength(1);
    const copy = p.guides[0];
    expect(copy.from.id).toBe(released.id);
    expect(copy.steps.map((s: { id: string }) => s.id)).toEqual(released.steps.map((s) => s.id));
    expect(p.activeGuides).toEqual(["main", copy.id]);
    expect(Object.keys(p.checks).sort()).toEqual(done.map((s) => `g:${copy.id}:${s.id}`).sort());
    expect(p.shopping.goals[0].guideId).toBe(copy.id);

    // Its steps are ticked as they were, and it says a newer version exists.
    await mine.getByRole("link", { name: new RegExp(released.title) }).click();
    await expect(page.getByText(/^2 \/ \d+ stages$/)).toBeVisible();
    await expect(page.getByText("A newer version of this plan is available.")).toBeVisible();
    // The new version is the built-in plan, to start alongside.
    await page.getByRole("link", { name: "See the new version" }).click();
    await expect(page.getByRole("button", { name: "Start this plan" })).toBeVisible();
    expect(new URL(page.url()).searchParams.get("id")).toBe(builtinPlan("island-king/balanced").id);
    // Loading again copies nothing more.
    await go(page, "/guides");
    expect((await activeProfile(page)).guides).toHaveLength(1);
  });
});
