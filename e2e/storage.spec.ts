import { expect, test, type Page } from "@playwright/test";
import { activeProfile, followedOn, go, readState, testProfile, testProfileV3 } from "./helpers";
import { releasedPlan } from "./plans";

const KEY = "gw:state";

/**
 * Store `value` once (not again on later navigations, which would hide what the app wrote), under
 * `key`: the app's, or `dcc:state`, where it stored as Dark Chronicle Companion.
 */
const seed = (page: Page, value: string, key = KEY) =>
  page.addInitScript(
    ([k, v]) => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem(k, v);
    },
    [key, value],
  );

// (The dashboard's first unfinished line starts open: the first floor, with its medals.)
const tickSomething = (page: Page) =>
  page
    .getByRole("checkbox", { name: /^Time:/ })
    .first()
    .click();

test.describe("stored data problems", () => {
  test("unreadable data is kept as a backup and explained", async ({ page }) => {
    await seed(page, "{ not json");
    await go(page, "/chapters");
    await expect(page.getByRole("alert")).toContainText("couldn't be read");
    const backups = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith("gw:state:backup-")),
    );
    expect(backups).toHaveLength(1);
    expect(await page.evaluate((k) => localStorage.getItem(k), backups[0])).toBe("{ not json");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download the backup" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("georama-workshop-unreadable-backup.json");
  });

  test("data from a newer version is never written over", async ({ page }) => {
    const newer = JSON.stringify({ version: 99, something: "new" });
    await seed(page, newer);
    await go(page, "/chapters");
    await expect(page.getByRole("alert")).toContainText("newer version");
    await tickSomething(page);
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(newer);
  });

  test("a newer version written by another tab stops this tab from saving", async ({ page }) => {
    await go(page, "/chapters");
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
    await go(page, "/chapters");
    await tickSomething(page);
    const box = page.getByRole("checkbox", { name: /^Time:/ }).first();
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
    await go(page, "/chapters");
    await tickSomething(page);
    await expect(page.getByRole("alert")).toContainText("can't be saved");
  });

  test("a missing active profile is repaired, keeping the profiles", async ({ page }) => {
    const p = testProfile("p1", "Kept");
    await seed(page, JSON.stringify({ version: 4, activeProfile: "gone", profiles: { p1: p } }));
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
      p1: testProfileV3("p1", "Playthrough 1", {
        checks: Object.fromEntries(done.map((s) => [`g:${released.id}:${s.id}`, true])),
        activeGuides: ["main", released.id],
        shopping: {
          goals: [
            { id: "g1", kind: "build", guideId: released.id, stepIds: [released.steps[2].id] },
          ],
          have: {},
          invent: [],
          group: "stops",
        },
      }),
    },
  });

  test("keeps the plan it followed as a plan of its own, and the old data as a backup", async ({
    page,
  }) => {
    // Stored under the key it had then: moved to the app's own before the app reads it.
    await seed(page, saved, "dcc:state");
    await go(page, "/library");
    // The plan is now the profile's own, still on the dashboard.
    const mine = page.getByRole("region", { name: "Your guides and plans" });
    await expect(mine.getByRole("link", { name: new RegExp(released.title) })).toBeVisible();
    await expect(mine.getByRole("switch", { name: `Follow: ${released.title}` })).toBeChecked();

    const state = await readState(page);
    expect(state.version).toBe(4);
    const p = state.profiles[state.activeProfile];
    expect(p.guides).toEqual([]);
    expect(p.plans).toHaveLength(1);
    const copy = p.plans[0];
    expect(copy.id).not.toBe(released.id);
    expect(copy.steps.map((s: { id: string }) => s.id)).toEqual(released.steps.map((s) => s.id));
    expect(followedOn(p)).toEqual(["main", copy.id]);
    expect(Object.keys(p.checks).sort()).toEqual(done.map((s) => `p:${copy.id}:${s.id}`).sort());
    expect(p.shopping.goals[0].planId).toBe(copy.id);
    // The data as it was is kept beside it.
    const backups = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith("gw:state:backup-")),
    );
    expect(backups).toHaveLength(1);
    expect(await page.evaluate((k) => localStorage.getItem(k), backups[0])).toBe(saved);
    expect(
      await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("dcc:"))),
    ).toEqual([]);

    // Its steps are ticked as they were.
    await mine.getByRole("link", { name: new RegExp(released.title) }).click();
    await expect(page.getByText(/^2 \/ \d+ stages$/)).toBeVisible();
    // Loading again copies nothing more.
    await go(page, "/library");
    expect((await activeProfile(page)).plans).toHaveLength(1);
  });
});
