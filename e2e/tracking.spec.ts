import { expect, test, type Page } from "@playwright/test";
import { activeProfile, go, readState, reload, startPlan } from "./helpers";
import { builtinPlan } from "./plans";

/** A line of the dashboard's timeline, by the start of its title. */
const line = (page: Page, title: string | RegExp) =>
  page
    .locator("[data-slot=trace-collapsible-trigger]")
    .filter({ hasText: typeof title === "string" ? new RegExp(`^${title}`) : title })
    .first();

test.describe("tracking and progress", () => {
  test("a tick persists across reloads", async ({ page }) => {
    await go(page, "/chapters");
    await line(page, "Brave Little Linda").click();
    const linda = page.getByRole("checkbox", { name: /Brave Little Linda/ }).first();
    await expect(linda).not.toBeChecked();
    await linda.click();
    await expect(linda).toBeChecked();
    expect((await activeProfile(page)).checks["photo:brave-little-linda"]).toBe(true);
    await reload(page);
    await line(page, "Brave Little Linda").click();
    await expect(page.getByRole("checkbox", { name: /Brave Little Linda/ }).first()).toBeChecked();
  });

  test("a weapon build step's stats open Where to grind set to them", async ({ page }) => {
    const plan = builtinPlan("legend/balanced");
    await startPlan(page, plan.id);
    await go(page, `/chapters/${plan.steps[0]!.chapterId}`);
    await line(page, /LEGEND — Balanced/).click();
    const grind = page.getByRole("link", { name: /^Where to grind with / }).first();
    await expect(grind).toHaveAttribute("href", /\/tools\/grind\?w=[\w-]+&s=[\d.]+&floor=/);
    await grind.click();
    await expect(page.getByRole("heading", { name: "Where to grind", level: 1 })).toBeVisible();
  });

  test("Hide completed hides a finished weapon build step, not only ticked items", async ({
    page,
  }) => {
    const plan = builtinPlan("island-king/balanced");
    const first = plan.steps[0];
    await go(page, `/guides/p/${plan.id}`);
    await page.getByRole("button", { name: "Start this plan" }).click();
    await page.getByRole("checkbox", { name: first.title, exact: true }).click();
    await go(page, `/chapters/${first.chapterId}`);
    const step = page.getByRole("checkbox", { name: first.title, exact: true });
    await expect(step).toHaveCount(1);
    await page.getByRole("button", { name: "View" }).click();
    await page.getByRole("switch", { name: "Hide completed" }).click();
    // The open menu hides the page from the accessibility tree: close it before looking.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("switch", { name: "Hide completed" })).toHaveCount(0);
    await expect(step).toHaveCount(0);
  });

  test("Hide floors with only medals leaves out floors with nothing else left to tick", async ({
    page,
  }) => {
    await go(page, "/chapters/1");
    await expect(line(page, "Battle with Rats")).toBeVisible();
    await page.getByRole("button", { name: "View" }).click();
    // On the dashboard it works without "Hide completed".
    await page.getByRole("switch", { name: "Hide floors with only medals" }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("switch", { name: "Hide floors with only medals" })).toHaveCount(0);
    await expect(line(page, "Battle with Rats")).toHaveCount(0);
    // A floor with a photo to take stays.
    await expect(line(page, "Brave Little Linda")).toBeVisible();
    expect((await activeProfile(page)).view.hideMedalOnly).toBe(true);
    // Once the photo is taken, only the medals are left: the floor goes too.
    await line(page, "Brave Little Linda").click();
    await page
      .getByRole("checkbox", { name: /Brave Little Linda/ })
      .first()
      .click();
    await expect(line(page, "Brave Little Linda")).toHaveCount(0);
  });

  test("progress is shown only for switched-on guides", async ({ page }) => {
    await go(page, "/guides");
    await page.getByRole("switch", { name: "Follow: The story" }).click();
    await go(page, "/chapters");
    await expect(page.getByText("No guides are switched on")).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    // The chapters are there all the same.
    await expect(page.getByRole("button", { name: /Palace of Flowers/ })).toBeVisible();

    await go(page, "/guides");
    await page.getByRole("switch", { name: "Follow: The story" }).click();
    await go(page, "/chapters");
    await expect(page.getByRole("progressbar", { name: "The story" })).toBeVisible();
  });

  test("the chapter arrows, the rail and set-as-current", async ({ page }) => {
    await go(page, "/chapters");
    await page.getByRole("button", { name: "Next chapter" }).click();
    await expect(page).toHaveURL(/\/chapters\/2$/);
    await expect(
      page.getByRole("heading", { name: "Resurrection of the Great Elder", level: 2 }),
    ).toBeVisible();
    await page
      .getByRole("list", { name: "Chapters" })
      .getByRole("button", { name: /Palace of Flowers/ })
      .click();
    await expect(page.getByRole("heading", { name: /Palace of Flowers/, level: 2 })).toBeVisible();
    await page.getByRole("button", { name: "View" }).click();
    await page.getByRole("button", { name: "Set as current chapter" }).click();
    expect((await activeProfile(page)).dashboard.currentChapter).not.toBeNull();
    await expect(page.getByRole("button", { name: "Set as current chapter" })).toHaveCount(0);
  });

  test("the chapter's end leads on to the next chapter", async ({ page }) => {
    await go(page, "/chapters");
    await expect(page.getByRole("region", { name: "End of chapter 1" })).toBeVisible();
    await page.getByRole("button", { name: /^Continue with 2\./ }).click();
    await expect(page).toHaveURL(/\/chapters\/2$/);
  });

  test("missable items still open come first", async ({ page }) => {
    await go(page, "/chapters/2");
    await line(page, /missable items still open/).click();
    await expect(page.getByRole("checkbox").first()).toBeVisible();
  });

  test("a category chip filters the timeline", async ({ page }) => {
    await go(page, "/chapters");
    await line(page, "Brave Little Linda").click();
    const linda = page.getByRole("checkbox", { name: /Brave Little Linda/ });
    await expect(linda.first()).toBeVisible();
    const chips = page.getByRole("group", { name: "Show", exact: true });
    const medals = chips.getByRole("button", { name: /^Medals/ });
    await medals.click();
    await expect(medals).toHaveAttribute("aria-pressed", "true");
    await expect(linda).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: /^Time:/ }).first()).toBeVisible();
    await chips.getByRole("button", { name: /^Scoops/ }).click();
    await expect(linda.first()).toBeVisible();
    await chips.getByRole("button", { name: "All" }).click();
    await expect(chips.getByRole("button", { name: "All" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("a medal ticks and counts toward the chip", async ({ page }) => {
    await go(page, "/chapters");
    const medals = page
      .getByRole("group", { name: "Show", exact: true })
      .getByRole("button", { name: /^Medals/ });
    await expect(medals).toContainText(/ 0\//);
    // The first unfinished line starts open: the first floor, with its medals.
    const medal = page.getByRole("checkbox", { name: /^Time:/ }).first();
    await medal.click();
    await expect(medal).toHaveAttribute("aria-checked", "true");
    await expect(medals).toContainText(/ 1\//);
  });

  test("one guide can be shown on its own", async ({ page }) => {
    const plan = builtinPlan("island-king/balanced");
    await startPlan(page, plan.id);
    await go(page, `/chapters/${plan.steps[0].chapterId}`);
    const guides = page.getByRole("group", { name: "Guides you follow" });
    const main = line(page, /Frightening Forest|Arriving in Sindain/);
    await expect(main).toBeVisible();
    await guides.getByRole("button", { name: new RegExp(plan.title) }).click();
    await expect(page).toHaveURL(/[?&]guide=/);
    await expect(main).toHaveCount(0);
    await expect(
      page.getByRole("checkbox", { name: plan.steps[0].title, exact: true }),
    ).toBeVisible();
  });

  test("a plan's steps left from earlier chapters wait in one line, its colour beside them", async ({
    page,
  }) => {
    const plan = builtinPlan("island-king/balanced");
    await startPlan(page, plan.id);
    const first = Number(plan.steps[0].chapterId);
    await go(page, `/chapters/${first + 1}`);
    const earlier = line(page, "From earlier chapters");
    await expect(earlier).toBeVisible();
    // The plan's dot names it, as in the guides panel.
    await expect(earlier.getByRole("img", { name: plan.title })).toBeVisible();
    await expect(
      page.getByRole("group", { name: "Guides you follow" }).getByRole("img", { name: plan.title }),
    ).toBeVisible();
    const step = page.getByRole("checkbox", { name: plan.steps[0].title, exact: true });
    await expect(step).toHaveCount(0);
    await earlier.click();
    await expect(step).toBeVisible();
  });

  test("enemies and recipe photos link to their pages, and a scoop says how to get it", async ({
    page,
  }) => {
    await go(page, "/chapters/1");
    await line(page, "Halloween the Clown Robo").click();
    // The section facts, folded, name each enemy as a link to its bestiary page.
    await page.getByRole("button", { name: "Section facts" }).last().click();
    await expect(
      page.getByRole("link", { name: "Halloween", exact: true }).first(),
    ).toHaveAttribute("href", /\/compendium\/bestiary\/halloween$/);
    // The scoop says what to photograph, in the app's own words.
    await expect(
      page.getByRole("checkbox", { name: /Photograph the Clown Robo as it fires its missiles\./ }),
    ).toBeVisible();
    // An invention's photos are links, and following one does not tick the invention.
    await go(page, "/chapters/1?q=parasol");
    const parasol = page.getByRole("link", { name: "Parasol", exact: true }).first();
    await expect(parasol).toHaveAttribute("href", /\/compendium\/photos\/parasol$/);
    await parasol.click();
    await expect(page.getByRole("heading", { level: 1, name: "Parasol" })).toBeVisible();
    // (Nothing is saved until something is ticked.)
    const state = await readState(page);
    expect(Object.keys(state?.profiles[state.activeProfile].checks ?? {})).toEqual([]);
  });
});
