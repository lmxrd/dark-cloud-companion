import { describe, expect, it, test } from "vitest";
import { useTranslations } from "@/i18n";
import { activeChild, crumbsFor, isSectionActive, mainNav } from "./nav";

const t = useTranslations();

describe("crumbsFor", () => {
  it("names the home and Tracking pages", () => {
    expect(crumbsFor(t, "/")).toEqual([{ label: "Home" }]);
    expect(crumbsFor(t, "/chapters/3/")).toEqual([{ label: "Tracking" }]);
    expect(crumbsFor(t, "/tools/combine/")).toEqual([
      { label: "Tools", href: "/tools" },
      { label: "Combine plans" },
    ]);
  });

  it("puts the database before its lists", () => {
    expect(crumbsFor(t, "/db/items")).toEqual([
      { label: "Database", href: "/db" },
      { label: "Items" },
    ]);
  });

  it("shows the full path to a weapon", () => {
    expect(crumbsFor(t, "/db/weapons/poison-wrench/", "Poison Wrench")).toEqual([
      { label: "Database", href: "/db" },
      { label: "Weapons", href: "/db/weapons" },
      { label: "Poison Wrench" },
    ]);
  });

  it("puts a page under its list, with any parents between", () => {
    expect(crumbsFor(t, "/db/floors/to-the-outside-world", "To the Outside World")).toEqual([
      { label: "Database", href: "/db" },
      { label: "Places", href: "/db/places" },
      { label: "To the Outside World" },
    ]);
    const cls = { label: "Aquatic", href: "/db/monsters/aquatic" };
    expect(crumbsFor(t, "/db/monsters/aquatic/geron", "Geron", [cls])).toEqual([
      { label: "Database", href: "/db" },
      { label: "Monsters", href: "/db/monsters" },
      cls,
      { label: "Geron" },
    ]);
  });

  it("links a guide back to the guide list", () => {
    expect(crumbsFor(t, "/guides/view")).toEqual([
      { label: "Guides", href: "/guides" },
      { label: "Guide" },
    ]);
  });

  it("links a built-in plan's page back to the guide list", () => {
    expect(
      crumbsFor(t, "/guides/island-king-42c60d/", "Island King build guide (Balanced)"),
    ).toEqual([
      { label: "Guides", href: "/guides" },
      { label: "Island King build guide (Balanced)" },
    ]);
  });

  it("gives top-level pages a single crumb", () => {
    expect(crumbsFor(t, "/db")).toEqual([{ label: "Database" }]);
    expect(crumbsFor(t, "/tools/planner")).toEqual([
      { label: "Tools", href: "/tools" },
      { label: "Planner" },
    ]);
  });
});

describe("mainNav", () => {
  const [home, tracking, guides, tools, reference] = mainNav(t);

  it("has the five main sections; planner, shopping list and calculator are tools", () => {
    expect([home, tracking, guides, tools, reference].map((i) => i.title)).toEqual([
      "Home",
      "Tracking",
      "Guides",
      "Tools",
      "Database",
    ]);
    expect(tools.children!.map((c) => c.href)).toEqual([
      "/tools/planner",
      "/tools/compare",
      "/tools/combine",
      "/tools/editor",
      "/tools/shopping",
      "/tools/spheres",
    ]);
    for (const path of ["/tools", "/tools/planner", "/tools/spheres"])
      expect(isSectionActive(tools, path)).toBe(true);
    // The guide editor, combining and comparing plans are under Tools.
    for (const path of ["/tools/editor", "/tools/combine", "/tools/compare"]) {
      expect(isSectionActive(tools, path)).toBe(true);
      expect(isSectionActive(guides, path)).toBe(false);
    }
  });

  it("marks the database active on its home and every page under it", () => {
    for (const path of [
      "/db",
      "/db/weapons",
      "/db/weapons/poison-wrench",
      "/db/spheda",
      "/db/floors/to-the-outside-world",
      "/db/monsters/aquatic/geron",
    ])
      expect(isSectionActive(reference, path)).toBe(true);
    expect(isSectionActive(reference, "/")).toBe(false);
    expect(isSectionActive(home, "/db/weapons")).toBe(false);
  });

  it("marks Tracking on its chapters, and Home only on the home page", () => {
    for (const path of ["/chapters", "/chapters/", "/chapters/3"]) {
      expect(isSectionActive(tracking, path)).toBe(true);
      expect(isSectionActive(home, path)).toBe(false);
    }
    expect(isSectionActive(home, "/")).toBe(true);
  });
});

describe("activeChild", () => {
  const [, , guides, , reference] = mainNav(t);

  test("marks only the most specific sub-item", () => {
    expect(activeChild(guides, "/guides", "")).toBe("/guides");
    expect(activeChild(reference, "/db/weapons/poison-wrench", "")).toBe("/db/weapons");
    expect(activeChild(reference, "/db/towns/palm-brinks", "")).toBe("/db/places");
    expect(activeChild(reference, "/db/photos/clock", "")).toBe("/db/inventions");
  });

  test("a sub-item with a query needs a matching query", () => {
    expect(activeChild(guides, "/guides/view", "?id=main")).toBe("/guides/view?id=main");
    // Another guide: neither "Main walkthrough" nor "My guides" (the section stays active).
    expect(activeChild(guides, "/guides/view", "?id=grade-zero-max-abs")).toBeUndefined();
    expect(isSectionActive(guides, "/guides/view")).toBe(true);
  });
});
