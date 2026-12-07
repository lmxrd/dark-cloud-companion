import { expect, test } from "@playwright/test";
import { go, testProfile } from "./helpers";
import { builtinPlan } from "./plans";

test.describe("sidebar shell", () => {
  test("section sub-items link to their pages", async ({ page }) => {
    await go(page, "/");
    await page.getByRole("link", { name: "Spheda" }).click();
    await expect(page).toHaveURL(/\/spheda/);
    await expect(page.getByRole("heading", { name: "Spheda", level: 1 })).toBeVisible();
  });

  test("a medium-sized window never scrolls sideways, with the sidebar open or closed", async ({
    page,
  }) => {
    // The dashboard's category chips scroll in a row of their own; they once widened the page.
    await page.setViewportSize({ width: 900, height: 800 });
    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    for (const path of ["/", `/guides/${builtinPlan("island-king/balanced").id}`]) {
      await go(page, path);
      expect(await overflow(), path).toBeLessThanOrEqual(0);
      await page.locator("header").getByRole("button", { name: "Toggle Sidebar" }).click();
      expect(await overflow(), `${path}, sidebar closed`).toBeLessThanOrEqual(0);
    }
  });

  test("the collapsed rail opens sub-pages through the section dropdown", async ({ page }) => {
    await go(page, "/");
    // The header trigger (not the identically-labelled drag rail) toggles the sidebar.
    await page.locator("header").getByRole("button", { name: "Toggle Sidebar" }).click();
    await page.getByRole("button", { name: "Database" }).click();
    await page.getByRole("menuitem", { name: "Spheda" }).click();
    await expect(page).toHaveURL(/\/spheda/);
    await expect(page.getByRole("heading", { name: "Spheda", level: 1 })).toBeVisible();
  });

  test("the help button opens the help page, whose sections lead into the app", async ({
    page,
  }) => {
    await go(page, "/");
    await page.locator('[data-slot="sidebar"]').getByRole("link", { name: "Help" }).click();
    await expect(page.getByRole("heading", { name: "How to use the app", level: 1 })).toBeVisible();
    // A plan's Start button links to its section here.
    await page
      .getByRole("navigation", { name: "On this page" })
      .getByRole("link", {
        name: "Follow a weapon plan",
      })
      .click();
    await expect(page).toHaveURL(/\/help#plans$/);
    const plans = page.getByRole("region", { name: "Follow a weapon plan" });
    await expect(plans.getByRole("table")).toContainText("Balanced");
    await expect(plans.getByRole("listitem").filter({ hasText: "Start this plan" })).toBeVisible();
    await expect(plans.getByRole("img").first()).toBeVisible();
    await plans.getByRole("link", { name: /See the weapon plans/ }).click();
    await expect(page.getByRole("heading", { name: "Guides", level: 1 })).toBeVisible();
  });

  test("the active sub-item is marked", async ({ page }) => {
    await go(page, "/db/items");
    // Scoped to the sidebar: the breadcrumb names the current page too.
    const sidebar = page.locator('[data-slot="sidebar"]');
    await expect(sidebar.getByRole("link", { name: "Items" })).toHaveAttribute("data-active", "");
  });

  test("the profile menu opens and switches profiles", async ({ page }) => {
    const profile = (id: string, name: string, createdAt: number) =>
      testProfile(id, name, { createdAt });
    await page.addInitScript(
      (s) => {
        if (!localStorage.getItem("dcc:state"))
          localStorage.setItem("dcc:state", JSON.stringify(s));
      },
      {
        version: 3,
        activeProfile: "p1",
        profiles: { p1: profile("p1", "Alpha", 1), p2: profile("p2", "Beta", 2) },
      },
    );
    await go(page, "/");
    const trigger = page.locator('[data-slot="sidebar-footer"] [data-sidebar="menu-button"]');
    await expect(trigger).toContainText("Alpha");
    await trigger.click();
    await page.getByRole("menuitem", { name: "Beta" }).click();
    await expect(trigger).toContainText("Beta");
  });

  test("the breadcrumb shows the full database path and leads to its home", async ({ page }) => {
    await go(page, "/db/weapons/poison-wrench");
    const crumbs = page.getByRole("navigation", { name: "breadcrumb" });
    await expect(crumbs).toContainText("Database");
    await expect(crumbs).toContainText("Poison Wrench");
    await crumbs.getByRole("link", { name: "Weapons" }).click();
    await expect(page.getByRole("heading", { name: "Weapons", level: 1 })).toBeVisible();
    await crumbs.getByRole("link", { name: "Database" }).click();
    await expect(page.getByRole("heading", { name: "Database", level: 1 })).toBeVisible();
    // The hub's tracker tiles show progress; the phone tab bar stays hidden on desktop.
    await expect(page.getByRole("progressbar", { name: "Spheda" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main sections" })).toBeHidden();
  });

  test("a guide page marks at most one Guides sub-item", async ({ page }) => {
    const sidebar = page.locator('[data-slot="sidebar"]');
    await go(page, `/guides/${builtinPlan("grade-zero/balanced").id}`);
    await expect(sidebar.locator('[data-slot="sidebar-menu-sub-button"][data-active]')).toHaveCount(
      0,
    );
    await go(page, "/guides/view?id=main");
    await expect(sidebar.getByRole("link", { name: "Main walkthrough" })).toHaveAttribute(
      "data-active",
      "",
    );
    await expect(sidebar.getByRole("link", { name: "My guides" })).not.toHaveAttribute(
      "data-active",
    );
  });

  test("the sidebar's theme button follows a change made in Settings and switches back", async ({
    page,
  }) => {
    await go(page, "/settings");
    await page
      .getByRole("radiogroup", { name: "Appearance" })
      .getByRole("radio", { name: "Dark" })
      .click();
    const footer = page.locator('[data-slot="sidebar-footer"]');
    await footer.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe("light");
    await expect(footer.getByRole("link", { name: "Source code on GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/lmxrd/dark-cloud-companion",
    );
  });
});
