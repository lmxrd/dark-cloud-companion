import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import {
  activeProfile,
  basePath,
  followedOn,
  go,
  hydrated,
  reload,
  startPicker,
  startPlan,
  targetPicker,
  typeTabs,
  testProfile,
} from "./helpers";
import type { CombinedPlan } from "../src/lib/plans/combine/combined";
import { findPair, findSet, stepsIn } from "./combine";
import { builtinPlan, firstKills } from "./plans";

const islandKing = builtinPlan("island-king/balanced");

test.describe("guides, planner and editor", () => {
  test("generate a weapon build, save it as a guide and see it in My guides", async ({ page }) => {
    await go(page, "/guides/generate");
    await targetPicker(page).selectOption({ label: "Smash Wrench" });
    await page.getByRole("button", { name: "Min", exact: true }).click();
    await page.getByRole("button", { name: "Generate plan" }).click();
    await expect(page.getByText(/Build-up route:/)).toBeVisible({ timeout: 60_000 });
    // The optimal start is the first weapon of the longest build-up line to the target.
    await expect(page.getByText(/^Build-up route: Battle Wrench → .*Smash Wrench$/)).toBeVisible();
    await page.getByRole("button", { name: "Save as guide" }).click();
    await go(page, "/guides");
    await expect(
      page
        .getByRole("region", { name: "Your guides and plans" })
        .getByRole("link", { name: /Smash Wrench — Follow the story/ }),
    ).toBeVisible();
  });

  test("a Gilda max plan is in chapter 8, on the route that costs least", async ({ page }) => {
    await go(page, "/guides/generate");
    await targetPicker(page).selectOption({ label: "Smash Wrench" });
    await page.getByRole("button", { name: "Min", exact: true }).click();
    await page.getByRole("button", { name: "Gilda max", exact: true }).click();
    // Chapter 8 by default (other chapters can be picked), and its own item set.
    await expect(page.getByLabel("Start in")).toHaveValue("8");
    await expect(page.getByLabel("Finish by")).toHaveValue("8");
    await expect(page.getByRole("checkbox", { name: /^Every item sold/ })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: /^Everyday items/ })).not.toBeChecked();
    await page.getByRole("button", { name: "Generate plan" }).click();
    await expect(page.getByText(/^Build-up route: .*Smash Wrench$/)).toBeVisible({
      timeout: 60_000,
    });
    await expect.poll(async () => (await activeProfile(page)).planner.variant).toBe("gilda-max");
    await page.getByRole("button", { name: "Save as guide" }).click();
    await go(page, "/guides");
    await expect(
      page
        .getByRole("region", { name: "Your guides and plans" })
        .getByRole("link", { name: /Smash Wrench — Gilda max/ }),
    ).toBeVisible();
  });

  test("the planner remembers its inputs", async ({ page }) => {
    await go(page, "/guides/generate");
    await targetPicker(page).selectOption({ label: "LEGEND" });
    await page.getByLabel("Finish by").selectOption("8");
    await reload(page);
    await expect(targetPicker(page)).toHaveValue("legend");
    await expect(page.getByLabel("Finish by")).toHaveValue("8");
  });

  test("a story plan can start in a later chapter, no later than it finishes", async ({ page }) => {
    await go(page, "/guides/generate");
    const startIn = page.getByLabel("Start in");
    const finishBy = page.getByLabel("Finish by");
    // Grade Zero can't be reached before chapter 7: the earlier chapters can't be picked.
    await targetPicker(page).selectOption({ label: "Grade Zero" });
    await expect(finishBy).toHaveValue("7");
    await expect(
      finishBy.getByRole("option", { name: "Chapter 6 (too early for Grade Zero)" }),
    ).toBeDisabled();
    await targetPicker(page).selectOption({ label: "Smash Wrench" });
    await expect(startIn).toHaveValue("1");
    await finishBy.selectOption("7");
    await startIn.selectOption("5");
    await expect(page.getByText(/· from chapter 5 · finished by chapter 7$/)).toBeVisible();
    await expect.poll(async () => (await activeProfile(page)).planner.fromChapter).toBe(5);
    await reload(page);
    await expect(page.getByLabel("Start in")).toHaveValue("5");
    // Finishing by chapter 3, the plan starts there at the latest.
    await page.getByLabel("Finish by").selectOption("3");
    await expect(page.getByLabel("Start in")).toHaveValue("3");
    await expect(page.getByLabel("Start in").getByRole("option")).toHaveCount(3);
  });

  test("create a guide by hand: text step, checklist items and a referenced collectable", async ({
    page,
  }) => {
    await go(page, "/guides/create-guide");
    await page.getByLabel("Guide title").fill("My e2e guide");
    await page.getByLabel("Step title").fill("Photos in town");
    await page.getByLabel("Notes").fill("Take a photo of the clock");
    await expect(page.getByRole("checkbox", { name: "Can be ticked off" })).toBeChecked();
    await page.getByPlaceholder("Search collectables by name").fill("Brave Little");
    await page.getByRole("button", { name: /Brave Little Linda/ }).click();
    await page.getByRole("button", { name: "Save guide" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();

    // A guide of one note, about a thing in the game, that can be ticked off.
    const p = await activeProfile(page);
    const g = p.guides.find((x: { title: string }) => x.title === "My e2e guide");
    expect(g.notes).toHaveLength(1);
    expect(g.notes[0]).toMatchObject({
      title: "Photos in town",
      text: "Take a photo of the clock",
      refs: ["photo:brave-little-linda"],
      tickable: true,
    });
    expect(p.plans).toEqual([]);

    // Switch it on and tick the note from the dashboard.
    await go(page, "/guides");
    await page.getByRole("switch", { name: "Follow: My e2e guide" }).click();
    // A note without a chapter is under "Anytime"; a search opens every line it finds.
    await go(page, "/chapters?q=photos");
    await page.getByRole("checkbox", { name: "Photos in town", exact: true }).click();
    expect(Object.keys((await activeProfile(page)).checks)).toEqual([`n:${g.id}:${g.notes[0].id}`]);
  });

  test("a guide's notes: written in the editor, ticked on the dashboard", async ({ page }) => {
    await go(page, "/guides/create-guide");
    await page.getByLabel("Guide title").fill("With sub-steps");
    await page.getByLabel("Step title", { exact: true }).fill("Talk to Cedric");
    await page.getByRole("button", { name: "Add a note" }).click();
    await page.getByLabel("Step title", { exact: true }).nth(1).fill("Buy bread");
    await page.getByRole("button", { name: "Save guide" }).click();
    const g = (await activeProfile(page)).guides.find(
      (x: { title: string }) => x.title === "With sub-steps",
    );
    expect(g.notes.map((x: { title: string; tickable: boolean }) => [x.title, x.tickable])).toEqual(
      [
        ["Talk to Cedric", true],
        ["Buy bread", true],
      ],
    );

    await go(page, "/guides");
    await page.getByRole("switch", { name: "Follow: With sub-steps" }).click();
    await go(page, "/chapters");
    await page
      .locator("[data-slot=trace-collapsible-trigger]")
      .filter({ hasText: "Anytime" })
      .click();
    const heading = (done: number) =>
      page
        .getByRole("group", { name: "Guides you follow" })
        .getByRole("button", { name: new RegExp(`With sub-steps ${done} / 2`) });
    await expect(heading(0)).toBeVisible();
    await page.getByRole("checkbox", { name: "Talk to Cedric" }).click();
    await page.getByRole("checkbox", { name: "Buy bread" }).click();
    await expect(heading(2)).toBeVisible();
  });

  test("a generated build opens in the guide editor, unsaved", async ({ page }) => {
    await go(page, "/guides/generate");
    await targetPicker(page).selectOption({ label: "Smash Wrench" });
    await page.getByRole("button", { name: "Min", exact: true }).click();
    await page.getByRole("button", { name: "Generate plan" }).click();
    await expect(page.getByText(/Build-up route:/)).toBeVisible({ timeout: 60_000 });
    await page.getByRole("button", { name: "Open in editor" }).click();
    await expect(page).toHaveURL(/\/guides\/create-plan\/?\?draft$/);
    await expect(page.getByLabel("Plan title")).toHaveValue(/Smash Wrench/);
    await expect(page.getByText("Unsaved changes")).toBeVisible();
    const titles = (await activeProfile(page)).guides.map((g: { title: string }) => g.title);
    expect(titles.some((x: string) => x.includes("Smash Wrench"))).toBe(false);
  });

  test("the editor's old addresses lead to it under Guides", async ({ page }) => {
    await page.goto(`${basePath}/tools/planner/editor?new`);
    await expect(page).toHaveURL(new RegExp(`${basePath}/guides/edit/\\?new$`));
    await expect(page.getByRole("heading", { name: "Edit", level: 1 })).toBeVisible();
    await page.goto(`${basePath}/tools/editor?edit=x`);
    await expect(page).toHaveURL(new RegExp(`${basePath}/guides/edit/\\?edit=x$`));
  });

  test("Edit in a guide's menu opens it by its id, as what it is", async ({ page }) => {
    await go(page, "/guides/create-guide");
    await page.getByLabel("Guide title").fill("My notes");
    await page.getByLabel("Step title").fill("A note");
    await page.getByRole("button", { name: "Save guide" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    const id = (await activeProfile(page)).guides.find(
      (g: { title: string }) => g.title === "My notes",
    ).id;
    // Its address is /guides/g/<id>; saving it there put the editor's address on it.
    await expect(page).toHaveURL(new RegExp(`/guides/g/${id}/edit$`));
    await page.goto(`${basePath}/guides/g/${id}`);
    await expect(page).toHaveURL(new RegExp(`/guides/g/${id}/?$`));
    await expect(page.getByRole("heading", { name: "My notes", level: 1 })).toBeVisible();
    // The old address leads there too.
    await go(page, `/guides/view?id=${id}`);
    await expect(page).toHaveURL(new RegExp(`/guides/g/${id}/?$`));
    await page.getByRole("button", { name: "More actions" }).first().click();
    await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/guides/g/${id}/edit/?$`));
    await expect(page.getByLabel("Guide title")).toHaveValue("My notes");
    await expect(page.getByRole("region", { name: "What you are writing" })).toHaveCount(0);
  });

  test("plans are compared side by side, any one of them the reference", async ({ page }) => {
    const balanced = builtinPlan("island-king/balanced");
    const gildaMax = builtinPlan("island-king/gilda-max");
    await go(page, `/tools/compare?plans=${balanced.id},${gildaMax.id}`);
    const glance = page.getByRole("region", { name: "Plan at a glance" });
    // A column per plan, the first the reference; a row per chapter and the total.
    await expect(glance.getByRole("columnheader")).toHaveCount(3);
    await expect(glance.getByRole("columnheader").nth(1)).toContainText("Balanced · reference");
    await expect(glance.getByRole("rowheader", { name: "Ch. 2" })).toBeVisible();
    const total = glance
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name: "Total" }) });
    await expect(total).toContainText(/\([+-]\d+%\)/);
    // Under it, each plan's steps in their chapters: the weapon worked on, its level and Attack.
    const steps = page.getByRole("region", { name: "Plans step by step" });
    await expect(steps.getByRole("columnheader")).toHaveCount(3);
    await expect(
      steps.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "Ch. 2" }) }),
    ).toContainText(/ to \+\d+[\s\S]*Attack \d+ at \+\d+ after it/);
    // Any other plan can be the reference, and plans come and go with the picker.
    await glance.getByRole("button", { name: "Compare the others with this one" }).click();
    await expect(glance.getByRole("columnheader").nth(1)).toContainText("Gilda max · reference");
    await expect(page).toHaveURL(new RegExp(`plans=${gildaMax.id}(,|%2C)${balanced.id}$`));
    await page.getByRole("button", { name: `Remove ${balanced.title}` }).click();
    await expect(page.getByText("Pick at least two plans to compare them.")).toBeVisible();
  });

  test("the editor opens ready to write in and imports a copy of an existing guide", async ({
    page,
  }) => {
    await go(page, "/guides/create-guide");
    await expect(page.getByLabel("Guide title")).toHaveValue("");
    await expect(page.getByRole("button", { name: "Save guide" })).toBeDisabled();
    await page.getByLabel("Guide title").fill("Mine");
    const pick = async () => {
      await page.getByRole("button", { name: "Import" }).click();
      await page.getByRole("menuitem", { name: "From an existing guide" }).click();
      await page
        .getByLabel("From an existing guide")
        .selectOption({ label: "Dark Cloud — Gilda max" });
    };

    // Declining the confirmation keeps what is there.
    await pick();
    page.once("dialog", (d) => d.dismiss());
    await page.getByRole("button", { name: "Import", exact: true }).last().click();
    await expect(page.getByLabel("Guide title")).toHaveValue("Mine");

    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Import", exact: true }).last().click();
    await expect(page.getByLabel("Plan title")).toHaveValue(/Dark Cloud — Gilda max/);
    await expect(page.getByText("Unsaved changes")).toBeVisible();
  });

  test("Guides' New menu leads to each way to make one", async ({ page }) => {
    await go(page, "/guides");
    await page.getByRole("button", { name: "New", exact: true }).click();
    await expect(page.getByRole("menuitem")).toHaveText([
      /^Generate a plan/,
      /^Write a plan/,
      /^Write a guide/,
      /^Make a collection/,
    ]);
    await page.getByRole("menuitem", { name: /^Write a plan/ }).click();
    await expect(page).toHaveURL(/\/guides\/create-plan\/?$/);
  });

  test("Write a plan and Write a guide open on their own kind, with no choice", async ({
    page,
  }) => {
    await go(page, "/guides/create-plan");
    await expect(page.getByRole("heading", { name: "Write a plan", level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save plan" })).toBeVisible();
    await expect(page.getByRole("region", { name: "What you are writing" })).toHaveCount(0);
    await go(page, "/guides/create-guide");
    await expect(page.getByRole("heading", { name: "Write a guide", level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save guide" })).toBeVisible();
    await expect(page.getByRole("region", { name: "What you are writing" })).toHaveCount(0);
  });

  test("a new draft at the editor's old address switches between a guide and a plan until something is written", async ({
    page,
  }) => {
    await go(page, "/guides/edit?new");
    const kind = page.getByRole("region", { name: "What you are writing" });
    await kind.getByRole("button", { name: "A weapon plan" }).click();
    await expect(page.getByRole("button", { name: "Save plan" })).toBeVisible();
    await kind.getByRole("button", { name: "A guide" }).click();
    await expect(page.getByRole("button", { name: "Save guide" })).toBeVisible();

    // Once something is written, it stays what it is.
    await page.getByLabel("Guide title").fill("Mine");
    await expect(kind.getByRole("button")).toHaveCount(0);
    await expect(kind.getByText("A guide", { exact: true })).toBeVisible();
  });

  test("the editor downloads a guide and loads an edited file back in", async ({ page }) => {
    await go(page, "/guides/create-guide");
    await page.getByLabel("Guide title").fill("Hand edited");
    await page.getByLabel("Step title").fill("First step");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download", exact: true }).click(),
    ]);
    const file = JSON.parse(readFileSync(await download.path(), "utf8"));
    expect(file.guides).toHaveLength(1);
    expect(file).toMatchObject({ kind: "content", version: 4 });
    expect(file.guides[0].notes[0].title).toBe("First step");

    // Edited by hand and loaded back: the editor shows it, unsaved until Save.
    file.guides[0].title = "Edited by hand";
    file.guides[0].notes[0].title = "Renamed step";
    // The editor has content, so loading the file over it asks first.
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Import" }).click();
    await page.getByRole("menuitem", { name: "From a file" }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: "guide.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(file)),
    });
    await expect(page.getByText('Loaded "Edited by hand". Save to keep it.')).toBeVisible();
    await expect(page.getByLabel("Guide title")).toHaveValue("Edited by hand");
    await expect(page.getByLabel("Step title")).toHaveValue("Renamed step");
    await page.getByRole("button", { name: "Save guide" }).click();
    const p = await activeProfile(page);
    expect(p.guides.map((g: { title: string }) => g.title)).toContain("Edited by hand");
    expect(p.guides.map((g: { title: string }) => g.title)).not.toContain("Hand edited");
  });

  test("a built-in plan's old address leads to its own page, keeping the view", async ({
    page,
  }) => {
    await page.goto(`${basePath}/guides/view?id=${islandKing.id}&view=map`);
    await expect(page).toHaveURL(new RegExp(`${basePath}/guides/p/${islandKing.id}/?\\?view=map$`));
    await expect(
      page.getByRole("heading", { name: "Island King build guide (Balanced)", level: 1 }),
    ).toBeVisible();
  });

  test("a built-in plan is read-only and starting it makes a guide of your own", async ({
    page,
  }) => {
    await go(page, "/guides");
    await page.getByRole("link", { name: islandKing.title, exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Island King build guide (Balanced)", level: 1 }),
    ).toBeVisible();
    // (The page is rendered on the server: its menu opens once it has hydrated.)
    await hydrated(page);
    // The plan itself can't be ticked or switched on; its menu only exports it.
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(page.getByRole("switch")).toHaveCount(0);
    await page.getByRole("button", { name: "More actions" }).click();
    await expect(page.getByRole("menuitem")).toHaveText(["Duplicate to edit", "Export"]);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Start this plan" }).click();

    // The copy: a plan of the player's own, with its own id and no link to the built-in one.
    await expect(page.getByText(/^0 \/ \d+ stages$/)).toBeVisible();
    await expect(page.getByRole("switch", { name: "Follow" })).toBeChecked();
    // At its own address, /guides/p/<copy id>.
    await expect(page).toHaveURL(/\/guides\/p\/[^/?]+\/?$/);
    const copyId = decodeURIComponent(
      new URL(page.url()).pathname.split("/").filter(Boolean).at(-1)!,
    );
    expect(copyId).not.toBe(islandKing.id);
    let p = await activeProfile(page);
    expect(p.guides).toEqual([]);
    expect(p.plans.map((g: { id: string }) => g.id)).toEqual([copyId]);
    expect(p.plans[0]).not.toHaveProperty("from");
    expect(followedOn(p)).toEqual(["main", copyId]);
    // Ticks belong to the copy.
    await page.getByRole("checkbox", { name: islandKing.steps[0].title, exact: true }).click();
    p = await activeProfile(page);
    expect(Object.keys(p.checks)).toEqual([`p:${copyId}:${islandKing.steps[0].id}`]);

    // Starting the plan again makes a second, numbered copy.
    await go(page, `/guides/p/${islandKing.id}`);
    await page.getByRole("button", { name: "Start this plan" }).click();
    await expect(
      page.getByRole("heading", { name: `${islandKing.title} (2)`, level: 1 }),
    ).toBeVisible();
    expect((await activeProfile(page)).plans).toHaveLength(2);
  });

  test("a work step's synths are ticked one by one, and the last one finishes the step", async ({
    page,
  }) => {
    const plan = builtinPlan("flamingo/balanced");
    const step = plan.steps[0];
    await go(page, `/guides/p/${plan.id}`);
    // Not on a plan that is only read.
    await expect(page.getByRole("checkbox", { name: /^Done: / })).toHaveCount(0);
    await page.getByRole("button", { name: "Start this plan" }).click();
    // Start makes the copy, then goes to its page: wait for that before reading the copy's id.
    await expect(page).toHaveURL(new RegExp(`/guides/p/(?!${plan.id})[^/?]+/?$`));
    const copyId = decodeURIComponent(
      new URL(page.url()).pathname.split("/").filter(Boolean).at(-1)!,
    );
    // (The plan has more than one step on its first weapon: this one is the first.)
    const stepTick = page.getByRole("checkbox", { name: step.title, exact: true }).first();
    await expect(stepTick).not.toBeChecked();

    // The first step synths items and two spheres onto its weapon: one tick each.
    const { synths: used } = step.build as unknown as {
      synths: { kind: string; recipe?: { stages: { weaponId: string }[] } }[];
    };
    const sphereCount = used.filter((s) => s.kind === "sphere").length;
    expect(sphereCount).toBeGreaterThan(1);
    const synths = page.getByRole("checkbox", { name: /^Done: Synth / });
    const first = synths.first();
    await first.click();
    await expect(first).toBeChecked();
    await expect(stepTick).not.toBeChecked();
    const own = (p: { checks: Record<string, true> }) =>
      Object.keys(p.checks).filter((k) => k.startsWith(`p:${copyId}:${step.id}`));
    // The step shows its synths in the order they are made: the first tick is the first synth's.
    const firstKey = used[0].kind === "item" ? "items" : used[0].recipe!.stages.at(-1)!.weaponId;
    expect(own(await activeProfile(page))).toEqual([`p:${copyId}:${step.id}:synth-${firstKey}`]);

    // Kept on reload.
    await reload(page);
    await expect(synths.first()).toBeChecked();

    // Ticking the step shows every synth done; unticking one leaves the others done.
    await stepTick.click();
    await expect(stepTick).toBeChecked();
    await expect(synths.nth(2)).toBeChecked();
    await synths.nth(1).click();
    await expect(stepTick).not.toBeChecked();
    await expect(synths.nth(1)).not.toBeChecked();
    await expect(synths.nth(0)).toBeChecked();
    await expect(synths.nth(2)).toBeChecked();
  });

  test("export and import round-trips; importing the same file again changes nothing", async ({
    page,
  }) => {
    await go(page, "/guides/create-guide");
    await page.getByLabel("Guide title").fill("Round trip");
    await page.getByRole("button", { name: "Save guide" }).click();
    await go(page, "/guides");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page
        .getByRole("button", { name: "More actions" })
        .click()
        .then(() => page.getByRole("menuitem", { name: "Export all my guides and plans" }).click()),
    ]);
    const path = await download.path();
    const file = JSON.parse(readFileSync(path, "utf8"));
    expect(file).toMatchObject({ app: "georama-workshop", kind: "content", version: 4 });
    expect(file.guides.map((g: { title: string }) => g.title)).toContain("Round trip");

    await page.locator('input[type="file"]').setInputFiles(path);
    await expect(page.getByText(/0 new, 0 kept as copies.*1 already present/)).toBeVisible();

    // A bad file is rejected without changing anything.
    await page.locator('input[type="file"]').setInputFiles({
      name: "bad.json",
      mimeType: "application/json",
      buffer: Buffer.from("{ nope"),
    });
    await expect(page.getByText(/Import failed: Not valid JSON/)).toBeVisible();
  });
});

test("remembered planner inputs that point at unknown weapons are ignored instead of breaking the page", async ({
  page,
}) => {
  const stats = Object.fromEntries(
    ["at", "fl", "ch", "li", "cy", "sm", "ex", "be", "sc"].map((k) => [k, 0]),
  );
  const state = {
    version: 4,
    activeProfile: "p1",
    profiles: {
      p1: testProfile("p1", "Broken planner", {
        planner: {
          targetId: "no-such-weapon",
          objective: "abs",
          maxChapter: 3,
          budget: "",
          abilities: [],
          solveTime: "quick",
          story: false,
          abilitySource: "spheres",
          customStart: false,
          endStats: stats,
          endLevel: 0,
          start: {
            weaponId: "gone-weapon",
            level: 0,
            abs: 0,
            stats,
            du: 0,
            sp: 0,
            abilities: [],
            spBonus: 1,
          },
        },
      }),
    },
  };
  await page.addInitScript((s) => localStorage.setItem("gw:state", JSON.stringify(s)), state);
  await go(page, "/guides/generate");
  await expect(targetPicker(page)).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test.describe("custom start and end weapons, one tab per weapon type", () => {
  test("the target weapon is picked from weapon-type tabs", async ({ page }) => {
    await go(page, "/guides/generate");
    // Wrenches (the first tab) are active by default, with the type's final weapon selected.
    await expect(typeTabs(page).getByRole("tab").first()).toHaveAttribute("aria-selected", "true");
    await expect(targetPicker(page)).toHaveValue("grade-zero");
    await expect(targetPicker(page).getByRole("option", { name: "Grade Zero" })).toHaveCount(1);
    // The finals have their own tier at the top; the rest is grouped by SP tier, highest first.
    const groups = targetPicker(page).locator("optgroup");
    await expect(groups).toHaveCount(4);
    await expect(groups.first()).toHaveAttribute("label", "Final weapons");
    await expect(groups.first().locator("option")).toHaveText(["Grade Zero", "LEGEND"]);
    await expect(groups.nth(1)).toHaveAttribute("label", "6 SP per level");
    await expect(groups.last()).toHaveAttribute("label", "3 SP per level");
    await expect(targetPicker(page).locator("option").first()).toHaveText("Grade Zero");
    await expect(targetPicker(page).locator("option").last()).toHaveText("Turtle Shell Hammer");
    await typeTabs(page).getByRole("tab", { name: "Guns" }).click();
    // Switching tabs defaults to the type's alphabetically first final weapon (Last Resort,
    // before Sigma Bazooka and Supernova).
    await expect(targetPicker(page)).toHaveValue("last-resort");
    await expect(targetPicker(page).getByRole("option", { name: "Supernova" })).toHaveCount(1);
    await expect(targetPicker(page).getByRole("option", { name: "Grade Zero" })).toHaveCount(0);
    await targetPicker(page).selectOption({ label: "Supernova" });
    // A custom start point only offers weapons that can build up into the Supernova (guns).
    await page
      .getByRole("region", { name: "Start weapon" })
      .getByRole("button", { name: "Custom", exact: true })
      .click();
    await expect(startPicker(page).getByRole("option", { name: "Steal Gun" })).toHaveCount(1);
    await expect(startPicker(page).getByRole("option", { name: "Grade Zero" })).toHaveCount(0);
  });

  test("custom start weapon (specs + abilities) and custom end weapon (required specs)", async ({
    page,
  }) => {
    await go(page, "/guides/generate");
    await targetPicker(page).selectOption({ label: "Smash Wrench" });
    const startSection = page.getByRole("region", { name: "Start weapon" });
    const targetSection = page.getByRole("region", { name: "Target weapon" });
    // Selecting a target prefills its maximum stats; Min goes back to the weapon's base stats.
    await expect(targetSection.getByLabel(/^Flame ≤/)).toHaveValue("60");
    await targetSection.getByRole("button", { name: "Min", exact: true }).click();
    await expect(targetSection.getByLabel(/^Flame ≤/)).toHaveValue("20");
    await targetSection.getByRole("button", { name: "Max", exact: true }).click();
    await expect(targetSection.getByLabel(/^Flame ≤/)).toHaveValue("60");

    // Custom start weapon: a Battle Wrench that is already leveled and has a few stats.
    await startSection.getByRole("button", { name: "Custom", exact: true }).click();
    await startSection.getByLabel("Level", { exact: true }).fill("3");
    await startSection.getByLabel("Attack", { exact: true }).fill("14");
    await startSection.getByLabel("Poison", { exact: true }).check();

    // Custom end weapon: Smash Wrench with required minimum Flame and the Dark ability.
    await targetSection.getByRole("button", { name: "Min", exact: true }).click();
    await targetSection.getByLabel(/^Flame ≤/).fill("30");
    // The best abilities are picked to begin with: cleared, Dark alone.
    await targetSection.getByRole("button", { name: "Clear" }).click();
    await targetSection.getByLabel("Dark", { exact: true }).check();
    // Donny recruited late, so that the plan may buy Woody Tailor's Dark Coin.
    await page.getByRole("checkbox", { name: /Recruit Donny late/ }).check();
    await page.getByRole("button", { name: "Generate plan" }).click();
    await expect(page.getByText(/Build-up route:/)).toBeVisible({ timeout: 60_000 });

    const stored = await activeProfile(page);
    expect(stored.planner).toMatchObject({
      customStart: true,
      endStats: { fl: 30 },
      abilities: ["dark"],
      recruitLate: true,
    });
    expect(stored.planner.start).toMatchObject({ level: 3, abilities: ["poison"] });
    // Dark comes from the Dark Coin, sold from chapter 2 until Donny is recruited.
    await expect(
      page.getByRole("list", { name: "Items to synth" }).getByText("Dark Coin"),
    ).toBeVisible();
    // What goes straight onto the weapon can be put on the shopping list.
    await page
      .getByRole("list", { name: "Items to synth" })
      .filter({ hasText: "Dark Coin" })
      .locator("..")
      .getByRole("button", { name: "Items to list" })
      .click();
    await expect
      .poll(async () => (await activeProfile(page)).shopping.goals)
      .toContainEqual(expect.objectContaining({ kind: "item", name: "Dark Coin", qty: 1 }));
  });

  test("opposing abilities are one three-way switch per pair", async ({ page }) => {
    await go(page, "/guides/generate");
    const target = page.getByRole("region", { name: "Target weapon" });
    const pair = target.getByRole("radiogroup", { name: "Critical / Dark" });
    // The planner's best abilities to begin with, Dark among them.
    await expect(pair.getByLabel("Dark", { exact: true })).toBeChecked();
    await target.getByRole("button", { name: "Clear" }).click();
    await expect(pair.getByLabel("Neither Critical nor Dark")).toBeChecked();
    await pair.getByLabel("Dark", { exact: true }).check();
    await pair.getByLabel("Critical", { exact: true }).check();
    await expect(pair.getByLabel("Dark", { exact: true })).not.toBeChecked();
    await target.getByLabel("Steal", { exact: true }).check();
    await expect
      .poll(async () => (await activeProfile(page)).planner.abilities)
      .toEqual(["critical", "steal"]);
    await target.getByRole("button", { name: "Clear" }).click();
    await expect(pair.getByLabel("Neither Critical nor Dark")).toBeChecked();
  });

  test("weapon builds are a table per weapon type and a guide resumes at its next stage", async ({
    page,
  }) => {
    await go(page, "/guides");
    const builds = page.getByRole("table", { name: "Weapon builds" });
    // A column per variant of the plan files: Balanced and Gilda max first.
    await expect(builds.getByRole("columnheader").first()).toHaveText("Starred weapon");
    await expect(builds.getByRole("columnheader").nth(1)).toHaveText("Balanced");
    await expect(builds.getByRole("columnheader").nth(2)).toHaveText("Gilda max");
    await expect(builds.getByRole("rowheader", { name: "Monica · Swords" })).toBeVisible();
    const row = builds.getByRole("row").filter({ hasText: "Island King" });
    // A balanced and a gilda max plan per starred weapon, in that order, and a link comparing
    // the weapon's plans.
    const plans = row.getByRole("link", { name: /Balanced|Gilda max/ });
    await expect(plans).toHaveCount(2);
    await expect(plans.first()).toContainText("Balanced");
    await expect(
      row.getByRole("link", { name: "Compare the plans for Island King" }),
    ).toHaveAttribute("href", /\/tools\/compare\/?\?plans=island-king-[0-9a-f]{6},/);
    await expect(row.getByText(/^ch \d · \d+k ABS$/).first()).toBeVisible();
    await expect(row.getByRole("link", { name: /Gilda max/ })).toBeVisible();
    await row.getByRole("link", { name: /Balanced/ }).click();
    await expect(
      page.getByRole("heading", { name: "Island King build guide (Balanced)", level: 1 }),
    ).toBeVisible();
    // Each stage says when to do it, and a build-up lists the enemies it needs defeated first.
    await expect(page.getByText(/^Do this after .+ \(chapter \d\)$/).first()).toBeVisible();
    const { weapon, enemies } = firstKills("island-king/balanced");
    const kills = `${weapon} needs these enemies defeated first:`;
    await expect(page.getByText(kills)).toBeVisible();
    await expect(
      page.getByRole("list", { name: kills }).getByText(enemies[0], { exact: true }),
    ).toBeVisible();
    // Started, it is a guide of the user's own, followed, that continues at its next stage on the
    // Tracking page, with only it shown.
    await page.getByRole("button", { name: "Start this plan" }).click();
    await expect(page.getByText(/^0 \/ \d+ stages$/)).toBeVisible();
    await expect(page.getByRole("link", { name: /Continue at stage 1/ })).toHaveAttribute(
      "href",
      /\/chapters\/\w+\?guide=g-/,
    );
    await expect(page.getByRole("switch", { name: "Follow" })).toBeChecked();
    await go(page, "/guides");
    const mine = page.getByRole("region", { name: "Your guides and plans" });
    await expect(mine.getByRole("link", { name: islandKing.title })).toBeVisible();
    await expect(mine.getByRole("switch", { name: `Follow: ${islandKing.title}` })).toBeChecked();
    // The table of built-in plans stays as it is: it doesn't mark the plans that are followed.
    await expect(row.getByRole("link", { name: islandKing.title, exact: true })).toBeVisible();
  });

  test("My guides is one list: a guide stays in place when switched, and its order is the dashboard's", async ({
    page,
  }) => {
    const flamingo = builtinPlan("flamingo/balanced");
    for (const plan of [islandKing, flamingo]) {
      await go(page, `/guides/p/${plan.id}`);
      await page.getByRole("button", { name: "Start this plan" }).click();
      await expect(page.getByRole("switch", { name: "Follow" })).toBeChecked();
    }
    await go(page, "/guides");
    // One list, the story first to begin with; no list of what is on the dashboard beside it.
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([
      "Your guides and plans",
      "Weapon builds",
    ]);
    const mine = page.getByRole("region", { name: "Your guides and plans" });
    const titles = mine.getByRole("link");
    const inOrder = (...names: string[]) =>
      expect(titles).toHaveText(names.map((n) => new RegExp(`^${n}`)));
    await inOrder("The story", islandKing.title, flamingo.title);

    // Switched off, a guide and the walkthrough stay where they are.
    await mine.getByRole("switch", { name: `Follow: ${islandKing.title}` }).click();
    await mine.getByRole("switch", { name: "Follow: The story" }).click();
    expect(followedOn(await activeProfile(page))).toHaveLength(1);
    await inOrder("The story", islandKing.title, flamingo.title);
    await mine.getByRole("switch", { name: `Follow: ${islandKing.title}` }).click();
    await mine.getByRole("switch", { name: "Follow: The story" }).click();

    // Moving a guide up or down, the walkthrough like the others; the ends can't go further.
    await expect(mine.getByRole("button", { name: "Move up: The story" })).toBeDisabled();
    await mine.getByRole("button", { name: `Move up: ${flamingo.title}` }).click();
    await inOrder("The story", flamingo.title, islandKing.title);
    await expect(
      mine.getByRole("button", { name: `Move down: ${islandKing.title}` }),
    ).toBeDisabled();
    await mine.getByRole("button", { name: "Move down: The story" }).click();
    await inOrder(flamingo.title, "The story", islandKing.title);
    await reload(page);
    await inOrder(flamingo.title, "The story", islandKing.title);
    // While searching the list can't be reordered.
    await page.getByRole("searchbox", { name: "Search guides" }).fill("flamingo");
    await inOrder(flamingo.title);
    await expect(mine.getByRole("button", { name: /^Move/ })).toHaveCount(0);

    // The dashboard lists the switched-on guides in that order.
    await go(page, "/chapters");
    const onDashboard = page.getByRole("group", { name: "Guides you follow" }).getByRole("button");
    await expect(onDashboard).toHaveText([
      new RegExp(flamingo.title),
      /The story/,
      new RegExp(islandKing.title),
    ]);
  });
});

test.describe("several weapon plans together", () => {
  test("a side weapon a chapter can't pay for in full is bought and levelled there", async ({
    page,
  }) => {
    // Plans on 30% where a chapter can't pay for another whole side weapon, but one is bought and
    // levelled there; the switch for what a chapter leaves over keeps it with its step.
    const { set, fit } = await findSet(
      (fit) =>
        fit(0.3).chapters.some((ch) => ch.steps.some((s) => s.step.prepare)) &&
        !fit(0.3, false).chapters.some((ch) => ch.steps.some((s) => s.step.prepare)),
    );
    const made = fit(0.3).chapters.find((ch) => ch.steps.some((s) => s.step.prepare))!.chapter;
    await go(page, `/tools/collections?plans=${set.map((g) => g.id).join(",")}`);
    const chapter = page.getByRole("region", { name: `Chapter ${made}`, exact: true });
    await expect(chapter).toContainText(/\+\d+: buy and level, for/);
    const ahead = page.getByRole("switch", { name: /Use what a chapter leaves over/ });
    await ahead.click();
    await expect(page).toHaveURL(/ahead=off/);
    await expect(page.getByText(/buy and level, for/)).toHaveCount(0);
  });

  test("plans are combined under Tools and saved as a collection under My guides", async ({
    page,
  }) => {
    // Two plans that don't both fit in chapter 2 without grinding, so that some of the second's
    // steps wait for chapter 3, and whose chapters leave something over to level ahead; with all
    // the grinding they fit in chapter 2.
    const grinds = (c: CombinedPlan, n: number) =>
      c.chapters.some((ch) => ch.chapter === n && ch.grindAbs + ch.grindGilda > 0);
    const {
      pair: [first, second],
      fit,
    } = await findPair((fit, [a, b]) => {
      const strict = fit(0);
      return (
        stepsIn(strict, 2).some((s) => s.guide === a) &&
        !grinds(strict, 2) &&
        stepsIn(strict, 3).some((s) => s.guide === b && s.from === 2) &&
        strict.chapters.some((ch) => ch.chapter === 7) &&
        strict.chapters.some((ch) => ch.steps.some((s) => s.ahead !== undefined)) &&
        stepsIn(fit(1), 2).some((s) => s.guide === b) &&
        grinds(fit(1), 2)
      );
    });
    const levelled = fit(0).chapters.find((ch) => ch.steps.some((s) => s.ahead !== undefined))!;
    const aheadOf = levelled.steps.find((s) => s.ahead !== undefined)!.ahead;
    await go(page, "/tools/collections");
    await expect(page.getByText("Pick a guide or a weapon plan, or several")).toBeVisible();

    // One row per final weapon with its plans as pills under the name; the search narrows the
    // weapons down.
    const pick = page.getByRole("region", { name: "Weapon plans" });
    await expect(
      pick.getByRole("group", { name: "Island King", exact: true }).getByRole("button"),
    ).toContainText(["Balanced", "Gilda max"]);
    await pick.getByRole("searchbox", { name: "Search weapons and plans" }).fill("love");
    await expect(pick.getByRole("group")).toHaveCount(1);
    await pick.getByRole("searchbox", { name: "Search weapons and plans" }).fill("");

    // A click on a pill adds the plan to the picked list (kept in the URL); the same plan can be
    // added again, and a click in the picked list takes one out.
    const picked = page.getByRole("region", { name: /^Picked/ });
    const add = (title: string) => pick.getByRole("button", { name: `Add ${title}`, exact: true });
    await add(first.title).click();
    await add(second.title).click();
    await add(second.title).click();
    await expect(picked.getByRole("button")).toHaveText([
      first.title,
      second.title,
      `${second.title} (2)`,
    ]);
    await picked.getByRole("button", { name: `Remove ${second.title} (2)` }).click();
    await expect(picked.getByRole("heading")).toHaveText("Picked (2)");
    await expect(page).toHaveURL(new RegExp(`plans=${first.id}(,|%2C)${second.id}$`));

    // 30% grinding is the start. Without any, the two don't both fit in chapter 2: the second
    // plan's first step is split, so that weapon still gets some levels there, and the rest waits.
    const buffer = page.getByLabel("Grinding I accept per chapter");
    await expect(buffer).toHaveValue("30");
    await buffer.fill("0");
    await expect(page).toHaveURL(/buffer=0/);
    const chapter = (n: number) => page.getByRole("region", { name: `Chapter ${n}`, exact: true });
    await expect(chapter(2)).toContainText(first.title);
    await expect(chapter(2)).toContainText("After these, move on to chapter 3.");
    await expect(chapter(2)).not.toContainText("grind it here");
    await expect(chapter(3)).toContainText(second.title);
    await expect(chapter(3).getByText("from chapter 2").first()).toBeVisible();
    await expect(chapter(7)).toBeVisible();

    // What a chapter leaves over is used ahead, behind one switch (kept in the URL). Levels are done
    // as soon as the story has paid for them, marked with the chapter the plan has them in.
    const ahead = page.getByRole("switch", { name: /Use what a chapter leaves over/ });
    await expect(ahead).toBeChecked();
    await expect(
      chapter(levelled.chapter).getByText(`ahead of chapter ${aheadOf}`).first(),
    ).toBeVisible();
    await ahead.click();
    await expect(page).toHaveURL(/ahead=off/);
    await expect(page.getByText(/ahead of chapter/)).toHaveCount(0);
    await ahead.click();
    await expect(page).not.toHaveURL(/ahead=/);
    // The grinding the player accepts brings steps forward.
    await buffer.fill("100");
    await expect(page).toHaveURL(/buffer=100/);
    await expect(chapter(2)).toContainText(second.title);
    await expect(chapter(2)).toContainText("grind it here");
    await buffer.fill("0");

    // Saving makes a collection of the user's own plans, not switched on yet.
    await page.getByLabel("Name of the collection").fill("My two weapons");
    await page.getByRole("button", { name: "Save as a collection" }).click();
    await expect(page.getByRole("heading", { name: "Guides", level: 1 })).toBeVisible();
    const collection = page.getByRole("region", { name: "My two weapons", exact: true });
    await expect(collection.getByRole("link")).toHaveCount(2);
    let p = await activeProfile(page);
    // The plans are copied as they are, the collection fitting them to the story where shown.
    expect(p.plans.map((g: { title: string }) => g.title)).toEqual([first.title, second.title]);
    expect(p.collections).toHaveLength(1);
    const [made] = p.collections;
    expect(made).toMatchObject({
      name: "My two weapons",
      guideIds: [],
      planIds: p.plans.map((x: { id: string }) => x.id),
      combine: { mode: "fit", grinding: 0, useLeftover: true },
    });
    expect(followedOn(p)).toEqual(["main"]);
    const saved = p.plans.find((g: { title: string }) => g.title === second.title);
    expect(saved.steps.map((s: { id: string }) => s.id)).toEqual(second.steps.map((s) => s.id));

    // One switch puts the whole collection on the dashboard.
    await expect(collection).toContainText("Collection of 2");
    await collection.getByRole("switch", { name: "Follow all: My two weapons" }).click();
    p = await activeProfile(page);
    expect(followedOn(p)).toEqual(["main", made.id]);
    // Its plans stay under it.
    await expect(collection.getByRole("link")).toHaveCount(2);
    // On the dashboard the plan's steps are in the chapters the collection fits them to: some of
    // the second plan's moved to chapter 3.
    await go(page, "/chapters/3");
    await expect(page.getByRole("main")).toContainText(second.title);
    // A plan of the collection opens on its own, as a plan of the user's.
    await go(page, "/guides");
    await collection.getByRole("link", { name: new RegExp(second.title) }).click();
    await expect(page.getByRole("heading", { name: second.title, level: 1 })).toBeVisible();

    // Editing the combined plan: fitted anew from the settings it was saved with (no grinding),
    // keeping a tick made meanwhile, and saved where it is.
    await page.getByRole("checkbox", { name: second.steps[0].title, exact: true }).first().click();
    await go(page, "/guides");
    await page.getByRole("button", { name: "More actions: My two weapons" }).click();
    await page.getByRole("menuitem", { name: "Edit collection" }).click();
    await expect(page).toHaveURL(/replace=/);
    await expect(page.getByRole("region", { name: /^Picked/ }).getByRole("button")).toHaveText([
      first.title,
      second.title,
    ]);
    await expect(page.getByLabel("Name of the collection")).toHaveValue("My two weapons");
    await expect(page.getByLabel("Grinding I accept per chapter")).toHaveValue("0");
    const mine = page.getByRole("region", { name: "Your collections" });
    await expect(mine).toContainText("My two weapons");
    await expect(mine).toContainText("Editing My two weapons");
    await page.getByLabel("Grinding I accept per chapter").fill("100");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("heading", { name: "Guides", level: 1 })).toBeVisible();
    p = await activeProfile(page);
    // Still the same two plans in the same collection, on the dashboard, with the tick.
    expect(p.plans.map((g: { id: string }) => g.id)).toEqual(made.planIds);
    expect(p.collections).toEqual([
      { ...made, combine: { mode: "fit", grinding: 1, useLeftover: true } },
    ]);
    expect(followedOn(p)).toEqual(["main", made.id]);
    const ticks = Object.keys(p.checks);
    expect(ticks).toHaveLength(1);
    expect(ticks[0].startsWith(`p:${saved.id}:`)).toBe(true);

    // Collections lists it, to edit from there: it opens with what it was saved with.
    await go(page, "/tools/collections");
    await page.getByRole("button", { name: "Edit My two weapons" }).click();
    await expect(page).toHaveURL(/replace=.*buffer=100/);
    await expect(page.getByLabel("Grinding I accept per chapter")).toHaveValue("100");
    await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();
  });
});

test("a collection holds a guide and keeps its plan as written", async ({ page }) => {
  const plan = builtinPlan("island-king/balanced");
  const guide = { id: "my-notes", title: "My notes", notes: [] };
  const state = {
    version: 4,
    activeProfile: "p1",
    profiles: {
      p1: testProfile("p1", "Playthrough 1", {
        guides: [guide],
        followed: [
          { kind: "story", on: true },
          { kind: "guide", id: guide.id, on: true },
        ],
      }),
    },
  };
  await page.addInitScript((s) => {
    if (!localStorage.getItem("gw:state")) localStorage.setItem("gw:state", JSON.stringify(s));
  }, state);
  await go(page, "/tools/collections");
  await page
    .getByRole("region", { name: "Your guides" })
    .getByRole("checkbox", { name: guide.title })
    .click();
  await expect(page).toHaveURL(/guides=my-notes/);
  await page
    .getByRole("region", { name: "Weapon plans" })
    .getByRole("button", { name: `Add ${plan.title}`, exact: true })
    .click();
  // Kept as written: no grinding to choose, nothing fitted.
  await expect(page.getByLabel("Grinding I accept per chapter")).toBeVisible();
  await page.getByRole("switch", { name: /^Fit the plans to the story/ }).click();
  await expect(page).toHaveURL(/fit=off/);
  await expect(page.getByLabel("Grinding I accept per chapter")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Chapter 2", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Save as a collection" }).click();
  await expect(page.getByRole("heading", { name: "Guides", level: 1 })).toBeVisible();
  const p = await activeProfile(page);
  expect(p.collections).toHaveLength(1);
  const made = p.collections[0];
  expect(made).toMatchObject({ guideIds: [guide.id], combine: { mode: "as-is" } });
  expect(made.planIds).toHaveLength(1);
  // The guide is followed through the collection now.
  expect(followedOn(p)).toEqual(["main", made.id]);

  // Edited, it opens as it was saved.
  await page.getByRole("button", { name: `More actions: ${made.name}` }).click();
  await page.getByRole("menuitem", { name: "Edit collection" }).click();
  await expect(page).toHaveURL(/guides=my-notes.*fit=off/);
  await expect(page.getByRole("checkbox", { name: guide.title })).toBeChecked();
  await expect(page.getByRole("switch", { name: /^Fit the plans to the story/ })).not.toBeChecked();
  // The copy saved with it is one of the user's own plans now, under its own tab.
  const pick = page.getByRole("region", { name: "Weapon plans" });
  await pick.getByRole("tab", { name: "Your plans (1)" }).click();
  await expect(pick.getByRole("group")).toHaveText([/Island King/]);
  await pick.getByRole("tab", { name: "Built-in plans" }).click();
  await expect(pick.getByRole("group", { name: "Island King", exact: true })).toBeVisible();
});

test("a guide opened by its id is named in the tab and the breadcrumb", async ({ page }) => {
  const plan = builtinPlan("island-king/balanced");
  await startPlan(page, plan.id);
  await expect(page).toHaveTitle(new RegExp(`^${plan.title.replace(/[()]/g, "\\$&")} · `));
  const crumbs = page.getByRole("navigation", { name: "breadcrumb" });
  await expect(crumbs).toContainText(plan.title);
  await expect(crumbs.getByRole("link", { name: "Guides" })).toBeVisible();
});

test("the story's old page leads to the Tracking page", async ({ page }) => {
  await page.goto(`${basePath}/guides/view?id=main`);
  await expect(page).toHaveURL(/\/chapters\/?$/);
});
