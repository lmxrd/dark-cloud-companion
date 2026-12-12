import { expect, test } from "@playwright/test";
import { activeProfile, go, reload } from "./helpers";

test.describe("home", () => {
  test("every chapter at a glance, and a chapter opens on the Tracking page", async ({ page }) => {
    await go(page, "/chapters");
    await page
      .locator("[data-slot=trace-collapsible-trigger]")
      .filter({ hasText: /^Brave Little Linda/ })
      .click();
    await page
      .getByRole("checkbox", { name: /Brave Little Linda/ })
      .first()
      .click();
    await go(page, "/");
    const matrix = page.getByRole("region", { name: "Collectables by chapter" });
    // A column's short name opens its full name.
    await matrix.getByRole("button", { name: "Scoops" }).click();
    await expect(matrix.getByRole("tooltip")).toHaveText("Scoops");
    // Chapter 1 has one scoop ticked.
    const row = matrix.getByRole("row").nth(1);
    await expect(row).toContainText(/1 \/ \d+/);
    await row.getByRole("link").click();
    await expect(page).toHaveURL(/\/chapters\/1\/?$/);
  });

  test("Continue tracking opens the chapter the player is in", async ({ page }) => {
    await go(page, "/");
    await page.getByRole("link", { name: "Continue tracking" }).click();
    await expect(page).toHaveURL(/\/chapters\/1\/?$/);
  });

  test("Getting started can be hidden, and shown again", async ({ page }) => {
    await go(page, "/");
    const setup = page.getByRole("region", { name: "Getting started" });
    await expect(setup).toBeVisible();
    await setup.getByRole("button", { name: "Hide" }).click();
    await expect(setup).toHaveCount(0);
    expect((await activeProfile(page)).dashboard.hideSetup).toBe(true);
    await reload(page);
    await expect(setup).toHaveCount(0);
    await page.getByRole("button", { name: "Show Getting started" }).click();
    await expect(setup).toBeVisible();
  });
});
