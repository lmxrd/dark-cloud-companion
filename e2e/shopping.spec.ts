import { expect, test, type Page } from "@playwright/test";
import { activeProfile, go, reload } from "./helpers";
import { builtinPlan } from "./plans";

const making = (page: Page) => page.getByRole("list", { name: "Making" });

/** Pins the dashboard (and so the shopping list) to a chapter, as the chapter view's pin does. */
async function atChapter(page: Page, chapter: string) {
  await page.evaluate((ch) => {
    const state = JSON.parse(localStorage.getItem("gw:state")!);
    state.profiles[state.activeProfile].dashboard.currentChapter = ch;
    localStorage.setItem("gw:state", JSON.stringify(state));
  }, chapter);
}

test.describe("shopping list", () => {
  test("adding an invention lists its materials by shop; ticks and counts persist", async ({
    page,
  }) => {
    await go(page, "/tools/shopping");
    await expect(page.getByText("Your list is empty.")).toBeVisible();
    await page.getByLabel("Search items, inventions, Georama parts, builds…").fill("aquarium");
    await page.getByRole("button", { name: "Add Aquarium" }).click();
    // Conda's Goods opens in chapter 2.
    await atChapter(page, "2");
    await reload(page);
    await expect(making(page).getByText("Aquarium")).toBeVisible();
    // Aquarium: 5 Rolling Log, 4 Glass Material, 15 Water Element — all at Conda's Goods.
    await expect(page.getByRole("heading", { name: /Conda's Goods/ })).toBeVisible();
    await expect(page.getByTestId("shopping-0")).toHaveText("1,080 G");
    await expect(page.getByTestId("shopping-1")).toHaveText("3");

    await page.getByRole("checkbox", { name: "Have all Water Element" }).click();
    await expect(page.getByTestId("shopping-1")).toHaveText("2");
    await page.getByRole("button", { name: "More: Have: Rolling Log" }).click();
    await reload(page);
    await expect(page.getByLabel("Have: Rolling Log", { exact: true })).toHaveValue("1");
    const p = await activeProfile(page);
    expect(p.shopping.have).toEqual({ "Water Element": 15, "Rolling Log": 1 });
    expect(p.shopping.goals).toMatchObject([{ kind: "invention", name: "Aquarium", qty: 1 }]);
  });

  test("“Made” uses up the items, ticks the invention, and can be undone", async ({ page }) => {
    await go(page, "/tools/shopping");
    await page.getByLabel("Search items, inventions, Georama parts, builds…").fill("aquarium");
    await page.getByRole("button", { name: "Add Aquarium" }).click();
    await page.getByRole("checkbox", { name: "Have all Glass Material" }).click();
    await making(page).getByRole("button", { name: /Made/ }).click();
    await expect(page.getByRole("status").getByText(/Aquarium made/)).toBeVisible();
    let p = await activeProfile(page);
    expect(p.shopping.goals).toEqual([]);
    expect(p.shopping.have).toEqual({});
    expect(p.checks["invention:aquarium"]).toBe(true);

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(making(page).getByText("Aquarium")).toBeVisible();
    p = await activeProfile(page);
    expect(p.shopping.have).toEqual({ "Glass Material": 4 });
    expect(p.checks["invention:aquarium"]).toBeUndefined();
  });

  test("Clear list empties the list and every item count, and can be undone", async ({ page }) => {
    await go(page, "/tools/shopping");
    const clear = page.getByRole("button", { name: "Clear list" });
    await expect(clear).toBeDisabled();
    await page.getByLabel("Search items, inventions, Georama parts, builds…").fill("aquarium");
    await page.getByRole("button", { name: "Add Aquarium" }).click();
    await atChapter(page, "2");
    await reload(page);
    await page.getByRole("checkbox", { name: "Have all Water Element" }).click();
    await page.getByRole("button", { name: "More: Have: Rolling Log" }).click();
    await expect(page.getByTestId("shopping-1")).toHaveText("2");

    await clear.click();
    await expect(page.getByText("Shopping list cleared.")).toBeVisible();
    await expect(page.getByText("Your list is empty.")).toBeVisible();
    await expect(page.getByText("Nothing planned yet.", { exact: false })).toBeVisible();
    await expect
      .poll(async () => (await activeProfile(page)).shopping)
      .toMatchObject({ goals: [], have: {}, invent: [] });
    await expect(clear).toBeDisabled();

    // Undo puts back what was to be made and what was counted as carried.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(making(page).getByText("Aquarium")).toBeVisible();
    await expect(page.getByLabel("Have: Rolling Log", { exact: true })).toHaveValue("1");
    const p = await activeProfile(page);
    expect(p.shopping.have).toEqual({ "Water Element": 15, "Rolling Log": 1 });

    // The same item added again after a clear starts from nothing carried.
    await clear.click();
    await page.getByLabel("Search items, inventions, Georama parts, builds…").fill("aquarium");
    await page.getByRole("button", { name: "Add Aquarium" }).click();
    await expect(page.getByLabel("Have: Rolling Log", { exact: true })).toHaveValue("0");
    await expect(page.getByTestId("shopping-1")).toHaveText("3");
  });

  test("invent instead replaces a component with its recipe", async ({ page }) => {
    await go(page, "/tools/shopping");
    await page.getByRole("button", { name: "Inventions", exact: true }).click();
    await page.getByLabel("Search items, inventions, Georama parts, builds…").fill("grenade");
    await page.getByRole("button", { name: "Add Grenade Launcher", exact: true }).click();
    await expect(page.getByRole("checkbox", { name: "Have all Bomb" })).toBeVisible();
    await page.getByRole("button", { name: "Invent instead" }).click();
    await expect(page.getByRole("checkbox", { name: "Have all Bomb" })).toHaveCount(0);
    await expect(page.getByText(/via Bomb/).first()).toBeVisible();
    await page.getByRole("button", { name: "buy instead" }).click();
    await expect(page.getByRole("checkbox", { name: "Have all Bomb" })).toBeVisible();
  });

  test("items, Georama lists and guide build steps add to the list", async ({ page }) => {
    await go(page, "/compendium/items");
    await page.getByRole("button", { name: "Add Gunpowder to shopping list" }).click();

    // A Ridepod part is added as its invention.
    await go(page, "/compendium/ridepod");
    await page.getByRole("button", { name: "Add Cannonball Arm II to shopping list" }).click();

    // A Georama goal that asks for a number of one part (Sindain: 15 River Parts placed).
    // (A search opens every line it finds.)
    await go(page, "/chapters/2?q=river");
    await page.getByRole("button", { name: "Add 15× River to shopping list" }).click();

    const plan = builtinPlan("island-king/balanced");
    // A built-in plan is started first: the shopping goal follows the user's copy.
    await go(page, `/library/plans/${plan.id}`);
    await page.getByRole("button", { name: "Start this plan" }).click();
    await page.getByRole("button", { name: "Add remaining steps to list" }).click();

    await go(page, "/tools/shopping");
    await expect(making(page).getByText("Gunpowder", { exact: true })).toBeVisible();
    await expect(making(page).getByText(plan.title)).toBeVisible();
    const p = await activeProfile(page);
    const kinds = p.shopping.goals.map((g: { kind: string }) => g.kind);
    expect(kinds).toContain("georama");
    expect(kinds).toContain("build");
    expect(p.shopping.goals).toContainEqual(
      expect.objectContaining({ kind: "invention", name: "Cannonball Arm II" }),
    );
    // The sidebar shows how many lines are left.
    await expect(
      page.locator('[data-sidebar="menu-badge"]').filter({ hasText: /^\d+$/ }),
    ).toBeVisible();
  });
});
