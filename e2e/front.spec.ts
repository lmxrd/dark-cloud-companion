import { expect, test } from "@playwright/test";
import { basePath, goRoot, rootPath } from "./helpers";
import { SITE_ORIGIN } from "../src/lib/site";

// The site's front page lists the games; each game's app is under its own path.
test("the front page leads to the game's dashboard", async ({ page }) => {
  await goRoot(page, "/");
  await expect(page.getByRole("heading", { level: 1, name: "Georama Workshop" })).toBeVisible();
  // The front page is not part of a game's app: no sidebar, no breadcrumb.
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByRole("link", { name: /Dark Chronicle/ }).click();
  await expect(page).toHaveURL(new RegExp(`${basePath}/$`));
  await expect(page.getByRole("tablist", { name: "Dashboard view" })).toBeVisible();
});

test("the app's logo and the moving page are at the site's root", async ({ page }) => {
  await goRoot(page, "/moving");
  await expect(page).toHaveTitle(/Georama Workshop/);
  const logo = page.locator(`img[src="${rootPath}/logo.svg"]`).first();
  await expect(logo).toBeVisible();
  expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test("the sitemap lists the pages search engines may show", async ({ request }) => {
  const index = await (await request.get(`${rootPath}/sitemap-index.xml`)).text();
  expect(index).toContain(`${rootPath}/sitemap-0.xml`);
  const sitemap = await (await request.get(`${rootPath}/sitemap-0.xml`)).text();
  expect(sitemap).toContain(`${basePath}/db/weapons/</loc>`);
  expect(sitemap).toContain(`${basePath}/db/weapons/island-king/</loc>`);
  expect(sitemap).toContain(`${rootPath}/</loc>`);
  for (const personal of ["/settings/", "/guides/view/", "/moving/", "/404"])
    expect(sitemap).not.toContain(`${personal}</loc>`);
  const robots = await (await request.get(`${rootPath}/robots.txt`)).text();
  expect(robots).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap-index.xml`);
});
