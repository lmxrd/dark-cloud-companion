import { expect, test } from "@playwright/test";
import { activeProfile, go, goRoot, readState } from "./helpers";

// The page that brings saved progress over from the app's old address. This build is not the copy
// at the old address, so it shows the loading side and no "moved" bar.
test("the moving page loads a progress file saved at the old address", async ({ page }) => {
  await go(page, "/chapters");
  // (The first unfinished line starts open: the first floor, with its medals.)
  await page
    .getByRole("checkbox", { name: /^Time:/ })
    .first()
    .click();
  await expect.poll(async () => Object.keys((await activeProfile(page)).checks)).toHaveLength(1);
  const saved = await activeProfile(page);
  // The copy at the old address saves version 3 files: no plans or collections, the switches as
  // a list of ids.
  const { plans: _p, collections: _c, followed: _f, ...old } = saved;
  const file = {
    app: "dark-chronicle-companion",
    version: 3,
    profiles: [{ ...old, guides: [], activeGuides: ["main"] }],
  };

  // A browser that has never been to the new address.
  await page.evaluate(() => localStorage.clear());
  await goRoot(page, "/moving");
  await expect(page.getByRole("complementary", { name: "The site has moved" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open the old site" })).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({
    name: "georama-workshop-progress.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  // Nothing is added before the person says so.
  await expect(page.getByText(`Arrived: ${saved.name}`)).toBeVisible();
  expect(Object.keys((await readState(page))?.profiles ?? {})).not.toContain(saved.id);
  await page.getByRole("button", { name: "Add to this browser" }).click();
  await expect(page.getByRole("status")).toHaveText("Import complete.");
  const state = await readState(page);
  expect(state.activeProfile).toBe(saved.id);
  expect(state.profiles[saved.id].checks).toEqual(saved.checks);
  // The empty profile the first visit started with is gone: only what was brought is here.
  expect(Object.keys(state.profiles)).toEqual([saved.id]);

  await page.getByRole("link", { name: "Go to the home page" }).click();
  await expect(page.getByRole("link", { name: "Continue tracking" })).toBeVisible();
  await go(page, "/chapters");
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(1);
});
