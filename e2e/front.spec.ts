import { expect, test } from "@playwright/test";
import { basePath, goRoot } from "./helpers";
import { SITE_ORIGIN } from "../src/lib/app/site";

// With one game the site's root leads straight to it; each game's app is under its own path.
test("the site's root leads to the game's home page", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(new RegExp(`${basePath}/$`));
  await expect(page.getByRole("link", { name: "Continue tracking" })).toBeVisible();
});

test("the app's logo and the moving page are at the site's root", async ({ page }) => {
  await goRoot(page, "/moving");
  await expect(page).toHaveTitle(/Georama Workshop/);
  const logo = page.locator('img[src="/logo.svg"]').first();
  await expect(logo).toBeVisible();
  expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test("the sitemap lists the pages search engines may show", async ({ request, baseURL }) => {
  const index = await (await request.get("/sitemap-index.xml")).text();
  expect(index).toContain(`${baseURL}/sitemap-0.xml`);
  const sitemap = await (await request.get("/sitemap-0.xml")).text();
  expect(sitemap).toContain(`${basePath}/</loc>`);
  expect(sitemap).toContain(`${basePath}/compendium/weapons/</loc>`);
  expect(sitemap).toContain(`${basePath}/compendium/weapons/island-king/</loc>`);
  // The root only leads to the game, and personal pages are not for search engines.
  expect(sitemap).not.toContain(`<loc>${baseURL}/</loc>`);
  for (const personal of ["/settings/", "/library/view/", "/moving/", "/404"])
    expect(sitemap).not.toContain(`${personal}</loc>`);
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap-index.xml`);
});
