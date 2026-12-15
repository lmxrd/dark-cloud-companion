import { expect, test } from "@playwright/test";
import { go, testProfile } from "./helpers";
import { storedPlan } from "./plans";

const plan = storedPlan("grade-zero/balanced");
const weaponGuide = plan.id;

/** A profile with progress, so islands render something different from the server's defaults. */
const profile = (id: string, name: string) =>
  testProfile(id, name, {
    checks: {
      "photo:brave-little-linda": true,
      "part:cannonball-arm": true,
      "badge:flora": true,
      "weapon:turkey": true,
    },
    view: { hideDone: true, hidePostgame: false, showFacts: false },
    // A copy of the plan, followed.
    plans: [{ ...plan, id: "mine" }],
    followed: [
      { kind: "story", on: true },
      { kind: "plan", id: "mine", on: true },
    ],
    dashboard: { view: "chapter", currentChapter: "2" },
  });

const pages = [
  "/",
  `/library/plans/${weaponGuide}`,
  `/library/plans/${weaponGuide}?view=map`,
  "/chapters",
  "/chapters/3",
  "/chapters/3?cat=medal&q=a",
  "/library?q=zero",
  "/compendium/weapons?type=sword&finals=1&sort=abs&q=a",
  "/compendium/items?kind=found&gives=at&q=a",
  "/compendium/monsters#flora",
  "/library",
  "/compendium",
  "/compendium/weapons",
  "/compendium/items",
  "/compendium/ridepod",
  "/compendium/monsters",
  "/compendium/spheda",
  "/compendium/bestiary?dungeon=underground-channel&sort=hp&dir=desc",
  "/compendium/inventions?tab=photos&chapter=2",
  "/compendium/people",
  "/compendium/places?era=future",
  "/compendium/weapons/chronicle-sword",
  "/compendium/photos/clock",
  "/settings",
];

test.describe("saved progress", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((s) => localStorage.setItem("gw:state", JSON.stringify(s)), {
      version: 4,
      activeProfile: "p1",
      profiles: { p1: profile("p1", "Alpha"), p2: profile("p2", "Beta") },
    });
  });

  for (const path of pages) {
    test(`${path} hydrates without a mismatch and then shows it`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error" && /hydrat/i.test(m.text())) errors.push(m.text());
      });
      await go(page, path);
      await page.waitForLoadState("networkidle");
      expect(errors).toEqual([]);
    });
  }

  test("the stored state is shown once hydrated", async ({ page }) => {
    await go(page, "/");
    await expect(
      page.getByRole("heading", { name: "Resurrection of the Great Elder", level: 2 }),
    ).toBeVisible();
    await go(page, "/compendium/spheda");
    await expect(page.getByRole("checkbox", { name: "I own Turkey" })).toBeChecked();
    await go(page, "/settings");
    await expect(
      page.getByRole("button", { name: /^Switch to (?!(light|dark) theme)/ }),
    ).toHaveCount(2);
  });
});
