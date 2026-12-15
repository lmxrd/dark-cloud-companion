import { expect, test, type Page } from "@playwright/test";
import { go, startPlan } from "./helpers";
import { builtinPlan } from "./plans";

const pages = [
  "/",
  "/library",
  "/tools/generate",
  "/compendium",
  "/tools/shopping",
  "/compendium/weapons",
  "/compendium/weapons/poison-wrench",
  "/compendium/items",
  "/compendium/bestiary",
  "/compendium/shops",
  "/compendium/fishing",
  "/compendium/people",
  "/compendium/ridepod",
  "/compendium/monsters",
  "/compendium/spheda",
  "/compendium/places",
  "/compendium/inventions",
  "/compendium/georama",
  "/compendium/abilities",
  "/compendium/trophies",
  "/compendium/weapons?view=table",
  "/compendium/weapons/build-up-chart?type=sword",
  `/library/plans/${builtinPlan("island-king/balanced").id}?view=detailed`,
  "/compendium/items/treasure-chest-key",
  "/compendium/bestiary/arthur",
  "/compendium/floors/frightening-forest",
  "/compendium/monsters/aquatic/geron",
  "/compendium/shops/milanes-weapon-shop",
  "/compendium/people/rufio",
  "/settings",
  "/about",
  "/help",
  "/tools/combine",
];

test.describe("phone layout", () => {
  for (const path of pages) {
    test(`no horizontal overflow on ${path}`, async ({ page }) => {
      await go(page, path);
      const { scroll, inner } = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        inner: window.innerWidth,
      }));
      expect(scroll).toBeLessThanOrEqual(inner);
    });
  }

  test("the bottom tab bar reaches every main section", async ({ page }) => {
    await go(page, "/");
    const tabs = page.getByRole("navigation", { name: "Main sections" });
    // Phones navigate with the tab bar; the sidebar trigger is hidden.
    await expect(
      page.locator("header").getByRole("button", { name: "Toggle Sidebar" }),
    ).toBeHidden();
    await expect(tabs.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    for (const name of ["Tracking", "Library", "Tools", "Compendium"]) {
      await tabs.getByRole("link", { name }).click();
      await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
      await expect(tabs.getByRole("link", { name })).toHaveAttribute("aria-current", "page");
    }
    await page.getByRole("link", { name: /^Items/ }).click();
    await expect(page.getByRole("heading", { name: "Items", level: 1 })).toBeVisible();
    // The Compendium stays the active tab on its sub-pages.
    await expect(tabs.getByRole("link", { name: "Compendium" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("the tab bar does not cover the end of the page", async ({ page }) => {
    await go(page, "/about");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const last = page.locator("main p").last();
    const bar = page.getByRole("navigation", { name: "Main sections" });
    const lastBox = await last.boundingBox();
    const barBox = await bar.boundingBox();
    expect(lastBox!.y + lastBox!.height).toBeLessThanOrEqual(barBox!.y);
  });

  test("the profile menu opens from the header avatar", async ({ page }) => {
    await go(page, "/");
    await page.getByRole("button", { name: /^Profile/ }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  });

  test("the planner shows every part on one page with Generate always in reach", async ({
    page,
  }) => {
    await go(page, "/tools/generate");
    const generate = page.getByRole("button", { name: "Generate plan" });
    await expect(page.getByRole("region", { name: "Target weapon" })).toBeVisible();
    await expect(generate).toBeInViewport();
    const options = page.getByRole("region", { name: "Options" });
    await options.scrollIntoViewIfNeeded();
    await expect(options).toBeVisible();
    await expect(generate).toBeInViewport();
    // The pinned bar sits above the tab bar, not under it.
    const bar = await page.getByRole("navigation", { name: "Main sections" }).boundingBox();
    const button = await generate.boundingBox();
    expect(button!.y + button!.height).toBeLessThanOrEqual(bar!.y);
  });
});

test("shopping list switches between “To buy” and “Making” on a phone", async ({ page }) => {
  await go(page, "/tools/shopping");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel("Search items, inventions, Georama parts, builds…").fill("aquarium");
  await page.getByRole("button", { name: "Add Aquarium" }).click();
  await page.getByRole("tab", { name: /To buy/ }).click();
  await expect(page.getByRole("checkbox", { name: "Have all Water Element" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Making" })).toBeHidden();
  const { scroll, inner } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(inner);
});

// Chrome announces that the app can be installed with a `beforeinstallprompt` event; the test stands in for it.
const offerInstall = (page: Page) =>
  page.evaluate(() => {
    const offer = Object.assign(new Event("beforeinstallprompt"), {
      prompt: async () => {},
      userChoice: Promise.resolve({ outcome: "dismissed" }),
    });
    window.dispatchEvent(offer);
  });

test("the install prompt waits for the second page and stays away once put aside", async ({
  page,
}) => {
  const prompt = page.getByRole("region", { name: "Install prompt" });
  await go(page, "/");
  await offerInstall(page);
  await expect(prompt).toHaveCount(0);

  await go(page, "/library");
  await offerInstall(page);
  await expect(prompt.getByRole("button", { name: "Install", exact: true })).toBeVisible();
  await prompt.getByRole("button", { name: "Not now" }).click();
  await expect(prompt).toHaveCount(0);

  await go(page, "/compendium");
  await offerInstall(page);
  await expect(prompt).toHaveCount(0);

  // The Help page explains installing first, and has the button whenever the browser offers it.
  await go(page, "/help");
  await offerInstall(page);
  await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText("Install the app");
  await expect(page.getByRole("button", { name: "Install now" })).toBeVisible();
});

test("My guides shows its move buttons on a phone only while reordering", async ({ page }) => {
  await startPlan(page, builtinPlan("island-king/balanced").id);
  await go(page, "/library");
  const moveUp = page.getByRole("button", { name: /^Move up: / }).first();
  await expect(moveUp).toBeHidden();
  await page.getByRole("button", { name: "Reorder" }).click();
  await expect(moveUp).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(moveUp).toBeHidden();
});
