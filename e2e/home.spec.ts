import { expect, test } from "@playwright/test";
import { activeProfile, go, reload, testProfile } from "./helpers";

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
    await expect(row.getByRole("link", { name: /Scoops: 1 \/ \d+$/ })).toBeVisible();
    await row.getByRole("link", { name: /^Open chapter/ }).click();
    await expect(page).toHaveURL(/\/chapters\/1\/?$/);
  });

  test("a cell opens its chapter on the Tracking page with only its kind shown", async ({
    page,
  }) => {
    await go(page, "/");
    const matrix = page.getByRole("region", { name: "Collectables by chapter" });
    await matrix.getByRole("link", { name: /^2\. .*, Scoops: \d+ \/ \d+$/ }).click();
    await expect(page).toHaveURL(/\/chapters\/2\/?\?cat=scoop$/);
    await expect(page.getByRole("button", { name: /^Scoops/, pressed: true })).toBeVisible();
  });

  test("chapters behind the player with something missable left are marked", async ({ page }) => {
    const state = {
      version: 4,
      activeProfile: "p1",
      profiles: {
        p1: testProfile("p1", "Playthrough 1", {
          dashboard: { view: "chapter", currentChapter: "3" },
        }),
      },
    };
    await page.addInitScript((s) => localStorage.setItem("gw:state", JSON.stringify(s)), state);
    await go(page, "/");
    const matrix = page.getByRole("region", { name: "Collectables by chapter" });
    const rows = matrix.getByRole("row");
    await expect(rows.nth(1).getByRole("link").first()).toHaveAccessibleName(
      /something missable still open/,
    );
    // The chapter the player is in is not marked: what is left there is on its card.
    await expect(rows.nth(3).getByRole("link").first()).not.toHaveAccessibleName(
      /something missable/,
    );
    const card = page.getByRole("region", { name: /The Sage of the Stars/ });
    await expect(card.getByRole("link", { name: /missable items still open/ })).toBeVisible();
    await card.getByRole("link", { name: /^Scoops \d+ left$/ }).click();
    await expect(page).toHaveURL(/\/chapters\/3\/?\?cat=scoop$/);
  });

  test("a guide opens its steps on the Tracking page, and its book its own page", async ({
    page,
  }) => {
    await go(page, "/");
    const guides = page.getByRole("region", { name: "Guides you follow" });
    await guides.getByRole("link", { name: /^The story/ }).click();
    await expect(page).toHaveURL(/\/chapters\/1\/?\?guide=main$/);
    await go(page, "/");
    // The story's own page is the Tracking page.
    await guides.getByRole("link", { name: "Open The story" }).click();
    await expect(page).toHaveURL(/\/chapters\/?$/);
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
