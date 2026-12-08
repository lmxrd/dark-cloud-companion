import { expect, test } from "@playwright/test";
import { go, reload, targetPicker } from "./helpers";

test("the app works offline after the first visit", async ({ page, context }) => {
  await go(page, "/");
  // Wait for the service worker to take control and finish precaching.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    for (let i = 0; i < 100; i++) {
      const keys = await caches.keys();
      if (keys.length) {
        const cache = await caches.open(keys[0]);
        if ((await cache.keys()).length > 100) return;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  });
  // Database pages are cached when first opened (once the service worker is in charge).
  await go(page, "/db/weapons/poison-wrench");
  await go(page, "/");
  await context.setOffline(true);
  await reload(page);
  await expect(
    page.getByRole("heading", { name: "Dark Cloud 2 (Dark Chronicle) companion", exact: true }),
  ).toBeVisible();
  await go(page, "/guides");
  await expect(page.getByRole("heading", { name: "Guides", exact: true })).toBeVisible();
  await go(page, "/db/weapons/poison-wrench");
  await expect(page.getByRole("heading", { name: "Poison Wrench" })).toBeVisible();
  await go(page, "/db/items");
  await expect(page.getByRole("heading", { name: "Items", level: 1 })).toBeVisible();
  // A client-only page with a query string is served from the same cached file.
  await go(page, "/guides/view?id=main");
  await expect(page.getByRole("heading", { name: "Main walkthrough" })).toBeVisible();
});

test("the planner still runs offline (solver bundled)", async ({ page, context }) => {
  await go(page, "/tools/planner");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    for (let i = 0; i < 100; i++) {
      const keys = await caches.keys();
      if (keys.length && (await (await caches.open(keys[0])).keys()).length > 100) return;
      await new Promise((r) => setTimeout(r, 200));
    }
  });
  await context.setOffline(true);
  await reload(page);
  await targetPicker(page).selectOption({ label: "Drill Wrench" });
  await page.getByRole("button", { name: "Min", exact: true }).click();
  await page.getByRole("button", { name: "Free build" }).click();
  await page.getByRole("button", { name: "Generate plan" }).click();
  await expect(page.getByText(/Build-up route:/)).toBeVisible({ timeout: 60_000 });
});

test("Settings saves every database page for offline use", async ({ page, context }) => {
  test.setTimeout(120_000);
  await go(page, "/settings");
  await page.evaluate(() => navigator.serviceWorker.ready);
  // The first visit isn't controlled yet: reload so the service worker answers.
  await reload(page);
  await page.getByRole("button", { name: "Save all for offline" }).click();
  await expect(page.getByRole("button", { name: "All pages saved" })).toBeVisible({
    timeout: 100_000,
  });
  await context.setOffline(true);
  await go(page, "/db/floors/frightening-forest");
  await expect(page.getByRole("heading", { name: "Frightening Forest", level: 1 })).toBeVisible();
});
