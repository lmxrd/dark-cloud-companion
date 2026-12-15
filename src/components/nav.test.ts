import { describe, expect, it, test } from "vitest";
import { useTranslations } from "@/i18n";
import { activeChild, crumbsFor, isSectionActive, mainNav } from "./nav";

const t = useTranslations();

describe("crumbsFor", () => {
  it("names the home and Tracking pages", () => {
    expect(crumbsFor(t, "/")).toEqual([{ label: "Home" }]);
    expect(crumbsFor(t, "/chapters/3/")).toEqual([{ label: "Tracking" }]);
    expect(crumbsFor(t, "/tools/collections/")).toEqual([
      { label: "Tools", href: "/tools" },
      { label: "Collections" },
    ]);
  });

  it("puts the Compendium before its lists", () => {
    expect(crumbsFor(t, "/compendium/items")).toEqual([
      { label: "Compendium", href: "/compendium" },
      { label: "Items" },
    ]);
  });

  it("puts the abilities under the weapons", () => {
    expect(crumbsFor(t, "/compendium/abilities/")).toEqual([
      { label: "Compendium", href: "/compendium" },
      { label: "Weapons", href: "/compendium/weapons" },
      { label: "Abilities" },
    ]);
    expect(crumbsFor(t, "/compendium/abilities/poison", "Poison")).toEqual([
      { label: "Compendium", href: "/compendium" },
      { label: "Weapons", href: "/compendium/weapons" },
      { label: "Abilities", href: "/compendium/abilities" },
      { label: "Poison" },
    ]);
  });

  it("shows the full path to a weapon", () => {
    expect(crumbsFor(t, "/compendium/weapons/poison-wrench/", "Poison Wrench")).toEqual([
      { label: "Compendium", href: "/compendium" },
      { label: "Weapons", href: "/compendium/weapons" },
      { label: "Poison Wrench" },
    ]);
  });

  it("puts a page under its list, with any parents between", () => {
    expect(crumbsFor(t, "/compendium/floors/to-the-outside-world", "To the Outside World")).toEqual(
      [
        { label: "Compendium", href: "/compendium" },
        { label: "Places", href: "/compendium/places" },
        { label: "To the Outside World" },
      ],
    );
    const cls = { label: "Aquatic", href: "/compendium/monsters/aquatic" };
    expect(crumbsFor(t, "/compendium/monsters/aquatic/geron", "Geron", [cls])).toEqual([
      { label: "Compendium", href: "/compendium" },
      { label: "Monsters", href: "/compendium/monsters" },
      cls,
      { label: "Geron" },
    ]);
  });

  it("links a guide back to Guides", () => {
    expect(crumbsFor(t, "/guides/view")).toEqual([
      { label: "Guides", href: "/guides" },
      { label: "Guide" },
    ]);
  });

  it("links a built-in plan's page back to Guides", () => {
    expect(
      crumbsFor(t, "/guides/island-king-42c60d/", "Island King build guide (Balanced)"),
    ).toEqual([
      { label: "Guides", href: "/guides" },
      { label: "Island King build guide (Balanced)" },
    ]);
  });

  it("gives top-level pages a single crumb", () => {
    expect(crumbsFor(t, "/compendium")).toEqual([{ label: "Compendium" }]);
    expect(crumbsFor(t, "/guides")).toEqual([{ label: "Guides" }]);
    // Making a guide or plan is under Guides.
    expect(crumbsFor(t, "/guides/generate")).toEqual([
      { label: "Guides", href: "/guides" },
      { label: "Generate a plan" },
    ]);
    expect(crumbsFor(t, "/guides/create-plan/")).toEqual([
      { label: "Guides", href: "/guides" },
      { label: "Write a plan" },
    ]);
    // The editor of the player's own is under Guides.
    expect(crumbsFor(t, "/guides/edit")).toEqual([
      { label: "Guides", href: "/guides" },
      { label: "Edit" },
    ]);
    expect(crumbsFor(t, "/guides/p/plan-1/edit/")).toEqual([
      { label: "Guides", href: "/guides" },
      { label: "Edit" },
    ]);
    expect(crumbsFor(t, "/guides/g/notes", "My notes")).toEqual([
      { label: "Guides", href: "/guides" },
      { label: "My notes" },
    ]);
  });
});

describe("mainNav", () => {
  const [home, tracking, guides, tools, reference] = mainNav(t);

  it("has the five main sections; making a guide or plan is under Guides", () => {
    expect([home, tracking, guides, tools, reference].map((i) => i.title)).toEqual([
      "Home",
      "Tracking",
      "Guides",
      "Tools",
      "Compendium",
    ]);
    expect(tools.children!.map((c) => c.href)).toEqual([
      "/tools/compare",
      "/tools/collections",
      "/tools/shopping",
      "/tools/spheres",
      // The map editor is served, and listed, by the dev server only (Vitest runs as dev).
      ...(import.meta.env.DEV ? ["/tools/map-editor"] : []),
    ]);
    for (const path of ["/tools", "/tools/spheres"])
      expect(isSectionActive(tools, path)).toBe(true);
    for (const path of ["/tools/compare", "/tools/collections"]) {
      expect(isSectionActive(tools, path)).toBe(true);
      expect(isSectionActive(guides, path)).toBe(false);
    }
    // Guides is one page, with a guide's and a built-in plan's pages under it.
    expect(guides.children).toBeUndefined();
    for (const path of [
      "/guides",
      "/guides/view",
      "/guides/island-king-42c60d",
      "/guides/generate",
      "/guides/create-guide",
      "/guides/edit",
    ])
      expect(isSectionActive(guides, path)).toBe(true);
  });

  it("marks the Compendium active on its home and every page under it", () => {
    for (const path of [
      "/compendium",
      "/compendium/weapons",
      "/compendium/weapons/poison-wrench",
      "/compendium/spheda",
      "/compendium/floors/to-the-outside-world",
      "/compendium/monsters/aquatic/geron",
    ])
      expect(isSectionActive(reference, path)).toBe(true);
    expect(isSectionActive(reference, "/")).toBe(false);
    expect(isSectionActive(home, "/compendium/weapons")).toBe(false);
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
  const [, , , , reference] = mainNav(t);

  test("marks only the most specific sub-item", () => {
    expect(activeChild(reference, "/compendium/weapons/poison-wrench", "")).toBe(
      "/compendium/weapons",
    );
    expect(activeChild(reference, "/compendium/towns/palm-brinks", "")).toBe("/compendium/places");
    expect(activeChild(reference, "/compendium/photos/clock", "")).toBe("/compendium/inventions");
    expect(activeChild(reference, "/compendium/abilities", "")).toBe("/compendium/weapons");
    expect(activeChild(reference, "/compendium/abilities/poison", "")).toBe("/compendium/weapons");
    expect(reference.children?.some((c) => c.href === "/compendium/abilities")).toBe(false);
  });
});
