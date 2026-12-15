import { expect, test } from "@playwright/test";
import { basePath, go, reload } from "./helpers";

/** Views live in the URL: a reload, Back or a shared link lands on the same view. */
test.describe("navigation state in the URL", () => {
  test("the dashboard's chapter is the path, its filters the query", async ({ page }) => {
    await go(page, "/chapters");
    await page.getByRole("button", { name: "Next chapter" }).click();
    await expect(page).toHaveURL(/\/chapters\/2$/);
    await page
      .getByRole("group", { name: "Show", exact: true })
      .getByRole("button", { name: /^Scoops/ })
      .click();
    await expect(page).toHaveURL(/\/chapters\/2\?cat=scoop$/);
    await reload(page);
    await expect(
      page.getByRole("heading", { name: "Resurrection of the Great Elder", level: 2 }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("group", { name: "Show", exact: true })
        .getByRole("button", { name: /^Scoops/ }),
    ).toHaveAttribute("aria-pressed", "true");
    // Another chapter keeps the chip.
    await page.getByRole("button", { name: "Next chapter" }).click();
    await expect(page).toHaveURL(/\/chapters\/3\?cat=scoop$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/chapters\/2\?cat=scoop$/);
  });

  test("weapon filters survive a reload", async ({ page }) => {
    await go(page, "/compendium/weapons");
    const type = page.getByRole("group", { name: "Type" });
    const sort = page.getByRole("group", { name: "Sort" });
    await type.getByRole("button", { name: "Swords" }).click();
    await page.getByRole("button", { name: "Finals", exact: true }).click();
    await sort.getByRole("button", { name: "ABS", exact: true }).click();
    await sort.getByRole("button", { name: "Lowest first" }).click();
    await page.getByLabel("Search weapons").fill("blade");
    await expect(page).toHaveURL(/q=blade/);
    expect(new URL(page.url()).searchParams.get("type")).toBe("sword");
    await reload(page);
    await expect(type.getByRole("button", { name: "Swords" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: "Finals", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(sort.getByRole("button", { name: "ABS", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(sort.getByRole("button", { name: "Highest first" })).toBeVisible();
    await expect(page.getByLabel("Search weapons")).toHaveValue("blade");
  });

  test("combine plans' old address under the planner leads to it under Tools", async ({ page }) => {
    await page.goto(`${basePath}/tools/planner/combine?buffer=50`);
    await expect(page).toHaveURL(new RegExp(`${basePath}/tools/collections/?\\?buffer=50$`));
    await expect(page.getByRole("heading", { name: "Collections", level: 1 })).toBeVisible();
  });

  test("a weapon page's plan link picks the target, then leaves the URL clean", async ({
    page,
  }) => {
    await go(page, "/guides/generate?target=chronicle-2");
    await expect(page.getByLabel("Choose the end weapon")).toHaveValue("chronicle-2");
    await expect(page).toHaveURL(/\/guides\/generate$/);
  });

  test("a tracker jump is kept in the hash", async ({ page }) => {
    await go(page, "/compendium/spheda");
    const nav = page.getByRole("navigation", { name: "Jump to a group" });
    const chip = nav.getByRole("button").last();
    await chip.click();
    const hash = new URL(page.url()).hash;
    expect(hash).not.toBe("");
    await reload(page);
    const group = page.locator(`[id="group-${decodeURIComponent(hash.slice(1))}"]`);
    await expect(group.getByRole("button").first()).toHaveAttribute("aria-expanded", "true");
  });

  test("gated views stay hidden until their state is applied, with a fallback", async ({
    page,
  }) => {
    // Without scripts the island never applies the query; the CSS fallback shows it after 1.5s.
    await page.route(/\/_astro\/.*\.js$/, (r) => r.abort());
    await page.goto(`${basePath}/compendium/weapons?type=sword`);
    const gate = page.locator("[data-gate]").first();
    await expect(gate).toBeHidden({ timeout: 1000 });
    await expect(gate).toBeVisible({ timeout: 5000 });
  });
});
