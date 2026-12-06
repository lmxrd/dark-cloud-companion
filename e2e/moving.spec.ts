import { expect, test } from "@playwright/test";
import { activeProfile, go, readState } from "./helpers";

// The page that brings saved progress over from the app's old address. This build is not the copy
// at the old address, so it shows the loading side and no "moved" bar.
test("the moving page loads a progress file saved at the old address", async ({ page }) => {
  await go(page, "/");
  await page.getByRole("checkbox").first().click();
  await expect.poll(async () => Object.keys((await activeProfile(page)).checks)).toHaveLength(1);
  const saved = await activeProfile(page);
  const file = { app: "dark-chronicle-companion", version: 3, profiles: [saved] };

  // A browser that has never been to the new address.
  await page.evaluate(() => localStorage.clear());
  await go(page, "/moving");
  await expect(page.getByRole("complementary", { name: "The site has moved" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open the old site" })).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({
    name: "georama-workshop-progress.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await expect(page.getByRole("status")).toHaveText("Import complete.");
  const state = await readState(page);
  expect(state.activeProfile).toBe(saved.id);
  expect(state.profiles[saved.id].checks).toEqual(saved.checks);

  await page.getByRole("link", { name: "Go to the dashboard" }).click();
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(1);
});
