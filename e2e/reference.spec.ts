import { expect, test } from "@playwright/test";
import { builtinPlan, startWeapon } from "./plans";
import { basePath, go, reload, targetPicker } from "./helpers";

test.describe("reference pages", () => {
  test("items can be filtered by buyable / found-only", async ({ page }) => {
    await go(page, "/compendium/items");
    const filter = page.getByRole("group", { name: "Get" });
    await filter.getByRole("button", { name: "Found" }).click();
    await expect(page.getByText("Moon Stone", { exact: true })).toBeVisible();
    await expect(page.getByText("Gunpowder", { exact: true })).toHaveCount(0);
    await filter.getByRole("button", { name: "Buyable" }).click();
    await expect(page.getByText("Gunpowder", { exact: true })).toBeVisible();
    await expect(page.getByText("Moon Stone", { exact: true })).toHaveCount(0);
    // The filter is in the URL, so it survives a reload.
    await reload(page);
    await expect(filter.getByRole("button", { name: "Buyable" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("weapon pages show build-up links and a planner deep link", async ({ page }) => {
    await go(page, "/compendium/weapons/poison-wrench");
    await expect(page.getByRole("heading", { name: "Poison Wrench" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Sigma Breaker" })).toBeVisible();
    await page.getByRole("link", { name: "Plan this weapon" }).click();
    await expect(targetPicker(page)).toHaveValue("poison-wrench");
  });

  test("a chapter path opens that chapter", async ({ page }) => {
    await go(page, "/chapters/3");
    await expect(page).toHaveURL(/\/chapters\/3$/);
    await expect(
      page.getByRole("heading", { name: /The Sage of the Stars/, level: 2 }),
    ).toBeVisible();
  });
});

test("the weapons list has one filter per weapon type", async ({ page }) => {
  await go(page, "/compendium/weapons");
  const types = page.getByRole("group", { name: "Type" });
  await expect(types.getByRole("button")).toHaveCount(6); // All + 5 types
  await types.getByRole("button", { name: "Armbands" }).click();
  await expect(page.getByRole("link", { name: /Five-Star Armlet/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Grade Zero/ })).toHaveCount(0);
});

test("the Gives filter lists items that add a stat, sortable by the gain", async ({ page }) => {
  await go(page, "/compendium/items");
  await page
    .getByRole("group", { name: "Gives" })
    .getByRole("button", { name: "Lightning" })
    .click();
  const section = page.getByRole("heading", { name: "Items that add Lightning" });
  await expect(section).toBeVisible();
  const sort = page.getByRole("group", { name: "Sort" });
  await sort.getByRole("button", { name: "Gain" }).click();
  await sort.getByRole("button", { name: "Lowest first" }).click();
  await expect(sort.getByRole("button", { name: "Highest first" })).toBeVisible();
  // Every row carries a Lightning chip, and the list is sorted by it, largest first.
  const values = await page
    .locator("li")
    .filter({ hasText: /Li \+\d+/ })
    .evaluateAll((rows) =>
      rows.map((r) => Number(/Li \+(\d+)/.exec(r.textContent ?? "")?.[1] ?? 0)),
    );
  expect(values.length).toBeGreaterThan(3);
  expect([...values].sort((a, b) => b - a)).toEqual(values);
});

test("the weapons list groups by owner and can show finals only", async ({ page }) => {
  await go(page, "/compendium/weapons");
  await expect(page.getByRole("heading", { name: "Max · Wrenches & hammers" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Monica · Swords" })).toBeVisible();
  await page.getByRole("button", { name: "Finals" }).click();
  await expect(page.getByRole("link", { name: /Grade Zero/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Battle Wrench/ })).toHaveCount(0);
});

test("database pages link to each other", async ({ page }) => {
  await go(page, "/compendium/items/treasure-chest-key");
  await expect(page.getByRole("heading", { name: "Treasure Chest Key", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Donny Mart" }).first().click();
  await expect(page.getByRole("heading", { name: "Donny Mart", level: 1 })).toBeVisible();
  await go(page, "/compendium/bestiary/arthur");
  await page.getByRole("link", { name: "Chronicle Sword" }).click();
  await expect(page.getByRole("heading", { name: "Chronicle Sword", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Arthur" })).toBeVisible();
});

test("a weapon page counts the ABS between two levels", async ({ page }) => {
  await go(page, "/compendium/weapons/battle-wrench");
  const from = page.getByLabel("From");
  await expect(page.getByText(/\d[\d,]* ABS$/).first()).toBeVisible();
  const before = await page.locator("output").textContent();
  await from.fill("3");
  await expect(page.locator("output")).not.toHaveText(before ?? "");
});

test("the weapon table compares a type's stats", async ({ page }) => {
  await go(page, "/compendium/weapons?type=sword&view=table");
  await expect(page.getByRole("table")).toBeVisible();
  await page.getByRole("columnheader", { name: /Li/ }).getByRole("button").click();
  await expect(page.getByRole("columnheader", { name: /Li ↑/ })).toBeVisible();
});

test("the database home finds anything by name", async ({ page }) => {
  await go(page, "/compendium");
  await page.getByLabel(/Search .* things/).fill("geron");
  await page.getByRole("link", { name: /Geron.*Transformation/ }).click();
  await expect(page.getByRole("heading", { name: "Geron", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "breadcrumb" })).toContainText("Aquatic");
});

test.describe("trackers", () => {
  test("the jump chips open a group, and choosing parts names the core they need", async ({
    page,
  }) => {
    await go(page, "/compendium/ridepod");
    const build = page.getByRole("region", { name: "Steve's build" });
    await expect(build).toContainText("Core needed");
    await expect(build.getByRole("definition").first()).toHaveText("Core");
    await page
      .getByRole("navigation", { name: "Jump to a group" })
      .getByRole("button", { name: /^Legs/ })
      .click();
    await page.locator("#group-legs").getByRole("button", { name: "Use Jet Hover" }).click();
    const arms = page.locator("#group-short");
    await expect(arms.getByRole("group", { name: "Cannonball Arm" })).toBeVisible();
    await arms.getByRole("button", { name: "Use Cannonball Arm IV" }).click();
    await expect(arms.getByRole("button", { name: "Use Cannonball Arm IV" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // 110 + 10 + 40 + 15 = 175: Super Core, after Improved Core, Core II and Core III.
    await expect(build.getByRole("definition").first()).toHaveText("Super Core");
    await expect(build).toContainText("7,800 XP");
    // The build is kept in the profile.
    await reload(page);
    await expect(build.getByRole("definition").first()).toHaveText("Super Core");
  });

  test("a monster badge is owned, levelled, evolved along one branch and mastered", async ({
    page,
  }) => {
    await go(page, "/compendium/monsters");
    const aquatic = page.locator("#group-aquatic");
    await expect(aquatic.getByRole("list", { name: "Forms" })).toContainText("Mariner");
    await aquatic.getByRole("button", { name: "I have the badge" }).click();
    await expect(page.getByRole("progressbar", { name: "Badges" })).toHaveAttribute(
      "aria-valuenow",
      "10",
    );
    const level = aquatic.getByLabel("Level");
    await level.fill("30");
    await aquatic.getByRole("button", { name: "Evolve into Geron" }).click();
    // Level 30: the level-51 forms aren't open yet.
    await expect(aquatic.getByRole("button", { name: "From level 51" }).first()).toBeDisabled();
    await expect(page.getByRole("region", { name: "Closest to evolving" })).toContainText(
      "ABS to level 51",
    );
    await level.fill("60");
    await aquatic.getByRole("button", { name: "Evolve into Gamal" }).click();
    await expect(aquatic.getByText("Moon Goyone: path not taken")).toBeAttached();
    await expect(aquatic).toContainText(/Received:\s*Aquatic Monster Drop \(Lv\. 51\)/);
    await level.fill("76");
    await aquatic.getByRole("button", { name: "Evolve into Putos" }).click();
    await expect(page.getByRole("progressbar", { name: "Mastered" })).toHaveAttribute(
      "aria-valuenow",
      "10",
    );
    await expect(page.getByText("5 gemstones received")).toBeVisible();
    // Kept in the profile.
    await reload(page);
    await expect(page.locator("#group-aquatic")).toContainText("Mastered as Putos");
  });

  test("Spheda clubs can be marked as owned", async ({ page }) => {
    await go(page, "/compendium/spheda");
    const club = page.getByRole("checkbox", { name: /^I own / }).first();
    await club.check();
    await expect(club).toBeChecked();
    await expect(page.getByRole("progressbar", { name: "Clubs owned" })).not.toHaveAttribute(
      "aria-valuenow",
      "0",
    );
  });
});

test("a Gives filter with no matches says so", async ({ page }) => {
  await go(page, "/compendium/items");
  await page.getByRole("group", { name: "Gives" }).getByRole("button", { name: "Flame" }).click();
  await page.getByLabel("Search items").fill("zzz");
  await expect(page.getByText("No items match.")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Items that add/ })).toHaveCount(0);
});

test("the synth sphere calculator shows what a filled sphere passes on", async ({ page }) => {
  await go(page, "/tools/spheres");
  // The planner's recipe by default: Battle Wrench +3 → True Battle Wrench +5, 33 SP, 368 ABS.
  await expect(page.getByText(/SP used: 0 \/ 33 · 368 ABS to make/)).toBeVisible();
  // Scrap of Metal adds Lightning (capped at 19).
  await page.getByLabel("Add item").selectOption("Scrap of Metal");
  await page.getByRole("button", { name: "Fill SP" }).click();
  await expect(page.getByText(/SP used: 33 \/ 33/)).toBeVisible();
  // As bought, the same weapon has less to fill.
  await page.getByLabel("Built up from").selectOption("");
  await expect(page.getByText(/SP used: 33 \/ 21/)).toBeVisible();
  const lightning = page.getByRole("row").filter({ hasText: "Lightning" });
  await expect(lightning).toContainText("19 / 19");
  await expect(lightning).toContainText("+11");
  await expect(page.getByText("Costs 5 SP on the receiving weapon")).toBeVisible();
});

test("where to grind names the best floors open for a weapon", async ({ page }) => {
  await go(page, "/tools/grind");
  // A new profile is in chapter 1: Battle Wrench as bought, in the Underground Channel.
  const best = page.getByRole("region", { name: "Best floors" }).getByRole("listitem");
  await expect(best).toHaveCount(3);
  // Each named by the floor, with its dungeon under it.
  await expect(best.first()).toContainText("Underground Channel");
  await expect(best.first().getByRole("link").first()).not.toContainText("Underground Channel");
  // At the end of chapter 3 at its most Attack (20), chapter 2's floors still suit it best.
  const reached = page.getByLabel("Furthest floor you've reached");
  await reached.fill("lighthouse");
  await page.getByRole("option", { name: "18. Lighthouse Appears" }).click();
  await page.getByLabel("Attack of your weapon").fill("20");
  await expect(best.first()).toContainText("Rainbow Butterfly Wood");
  // A floor is found by its name, under its chapter.
  await reached.fill("headlong");
  await page.getByRole("option", { name: "1. Headlong Dash" }).click();
  await expect(reached).toHaveValue("1. Headlong Dash");
  await page.getByRole("button", { name: "Gilda" }).click();
  await expect(best.first()).toContainText("Gilda a visit");
});

test("a plan's weapon stats open Where to grind set to them", async ({ page }) => {
  await go(page, "/guides");
  await page.getByRole("link", { name: "LEGEND — Balanced" }).click();
  const grind = page.getByRole("link", { name: /^Where to grind with / }).first();
  const weapon = (await grind.getAttribute("aria-label"))!.match(/with (.+) as it is here/)![1]!;
  await grind.click();
  await expect(page).toHaveURL(/\/tools\/grind\/?\?w=.+&s=[\d.]+&floor=/);
  // The weapon picked is the step's.
  const select = page.getByRole("region", { name: "Your weapon" }).locator("select").first();
  await expect
    .poll(() => select.evaluate((x: HTMLSelectElement) => x.selectedOptions[0]?.text))
    .toBe(weapon);
  await expect(
    page.getByRole("region", { name: "Best floors" }).getByRole("listitem").first(),
  ).toBeVisible();
});

test("the weapon map shows a type's tree and lights up a weapon's family", async ({ page }) => {
  await go(page, "/compendium/weapons/build-up-chart?type=sword");
  const map = page.getByRole("group", { name: "Monica · Swords" });
  const card = map.getByRole("link", { name: /^Chronicle Sword/ });
  await expect(card).toContainText("At 111/152");
  await card.click();
  // The first tap lights up its family; the page stays.
  await expect(page).toHaveURL(/build-up-chart\?type=sword$/);
  await expect(page.getByRole("button", { name: "Show all" })).toBeVisible();
  await card.click();
  await expect(page.getByRole("heading", { name: "Chronicle Sword", level: 1 })).toBeVisible();
  // A weapon's page maps everything it comes from and becomes.
  await expect(page.getByRole("link", { name: /^Chronicle 2/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Ruler's Sword/ })).toBeVisible();
});

test("the weapon list's views lead to the build-up chart and back, keeping the filters", async ({
  page,
}) => {
  await go(page, "/compendium/weapons?type=sword");
  const views = page.getByRole("radiogroup", { name: "Compare" });
  await views.getByRole("radio", { name: "Map" }).click();
  await expect(page).toHaveURL(/\/compendium\/weapons\/build-up-chart\?type=sword$/);
  await expect(
    page.getByRole("heading", { name: "Weapon build-up chart", level: 1 }),
  ).toBeVisible();
  await page
    .getByRole("radiogroup", { name: "Compare" })
    .getByRole("radio", { name: "Table" })
    .click();
  await expect(page).toHaveURL(/\/compendium\/weapons\?type=sword&view=table$/);
  await expect(page.getByRole("heading", { name: "Weapons", level: 1 })).toBeVisible();
  // The list's old map address is the chart's page now.
  await page.goto(`${basePath}/compendium/weapons?view=map&type=gun`);
  await expect(page).toHaveURL(/\/compendium\/weapons\/build-up-chart\?type=gun$/);
});

test("the browser tab's title follows tabs that change the page without loading it", async ({
  page,
}) => {
  const suffix = " · Dark Cloud 2 (Dark Chronicle) · Georama Workshop";
  await go(page, "/chapters");
  await expect(page).toHaveTitle(`Tracking${suffix}`);
  await page.getByRole("button", { name: "Next chapter" }).click();
  await expect(page).toHaveTitle(`Chapter 2 walkthrough: Resurrection of the Great Elder${suffix}`);
  await page.goBack();
  await expect(page).toHaveTitle(`Tracking${suffix}`);
});

test("a weapon guide has a map and a detailed map", async ({ page }) => {
  await go(page, `/guides/p/${builtinPlan("island-king/balanced").id}`);
  const start = startWeapon("island-king/balanced");
  const views = page.getByRole("radiogroup", { name: "View" });
  await views.getByRole("radio", { name: "Map", exact: true }).click();
  await expect(page.getByRole("button", { name: start, exact: true })).toBeVisible();
  await expect(page.getByText("start").first()).toBeVisible();
  await views.getByRole("radio", { name: "Detailed map" }).click();
  await expect(page.getByText("Passes on").first()).toBeVisible();
  await expect(page.getByText("Spheres add").first()).toBeVisible();
  // A weapon in a map opens its step.
  await page.getByRole("button", { name: start, exact: true }).click();
  await expect(views.getByRole("radio", { name: "Steps" })).toHaveAttribute("aria-checked", "true");
});
