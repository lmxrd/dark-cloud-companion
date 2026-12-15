import { describe, expect, it } from "vitest";
import { MOVED, movedTo, netlifyRedirects, SHELLS, shellFor } from "./moved-paths";

describe("movedTo", () => {
  it.each([
    ["/db", "/compendium"],
    ["/db/", "/compendium"],
    ["/db/weapons/island-king", "/compendium/weapons/island-king"],
    ["/tools/planner/", "/guides/generate"],
    ["/tools/combine", "/tools/collections"],
    ["/guides/island-king-42c60d/", "/guides/p/island-king-42c60d"],
  ])("%s → %s", (from, to) => expect(movedTo(from, MOVED)).toBe(to));

  it.each(["/", "/dbx", "/guides", "/guides/g/x", "/tools/compare", "/tools/planner/editor"])(
    "%s did not move",
    (path) => expect(movedTo(path, MOVED)).toBeNull(),
  );

  it("runs from its own source, as the 404 page runs it", () => {
    const run = new Function("p", "m", `return (${movedTo.toString()})(p, m)`);
    expect(run("/db/items", MOVED)).toBe("/compendium/items");
  });
});

describe("shellFor", () => {
  it.each([
    ["/guides/g/my-notes", "/guides/view", "my-notes"],
    ["/guides/p/plan-1/", "/guides/view", "plan-1"],
    ["/guides/p/plan-1/edit", "/guides/edit", "plan-1"],
    ["/guides/g/a%20b/edit/", "/guides/edit", "a b"],
    ["/tools/maps/m-1/", "/tools/maps/edit", "m-1"],
  ])("%s is shown by %s", (path, to, id) => expect(shellFor(path, SHELLS)).toEqual({ to, id }));

  it.each(["/guides", "/guides/p", "/guides/x", "/guides/p/x/y", "/guides/edit", "/tools/maps"])(
    "%s is a page of its own",
    (path) => expect(shellFor(path, SHELLS)).toBeNull(),
  );

  it("runs from its own source, as the 404 page and the service worker run it", () => {
    const run = new Function("p", "s", `return (${shellFor.toString()})(p, s)`);
    expect(run("/guides/g/x/edit", SHELLS)).toEqual({ to: "/guides/edit", id: "x" });
  });
});

it("writes a Netlify rule per move, the page before the pages under it, then the rewrites", () => {
  expect(netlifyRedirects("/dc2").split("\n").filter(Boolean)).toEqual([
    "/dc2/db  /dc2/compendium  301",
    "/dc2/db/*  /dc2/compendium/:splat  301",
    "/dc2/tools/planner  /dc2/guides/generate  301",
    "/dc2/tools/combine  /dc2/tools/collections  301",
    "/dc2/guides/:id  /dc2/guides/p/:id  301",
    "/dc2/guides/g/:id/edit  /dc2/guides/edit/  200",
    "/dc2/guides/p/:id/edit  /dc2/guides/edit/  200",
    "/dc2/guides/g/:id  /dc2/guides/view/  200",
    "/dc2/guides/p/:id  /dc2/guides/view/  200",
    "/dc2/tools/maps/:id  /dc2/tools/maps/edit/  200",
  ]);
});
