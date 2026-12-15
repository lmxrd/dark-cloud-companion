import { describe, expect, it } from "vitest";
import { MOVED, movedTo, netlifyRedirects } from "./moved-paths";

describe("movedTo", () => {
  it.each([
    ["/db", "/compendium"],
    ["/db/", "/compendium"],
    ["/db/weapons/island-king", "/compendium/weapons/island-king"],
    ["/guides", "/library"],
    ["/guides/", "/library"],
    ["/guides/view", "/library/view"],
    ["/guides/island-king-42c60d", "/library/plans/island-king-42c60d"],
    ["/tools/planner/", "/tools/generate"],
  ])("%s → %s", (from, to) => expect(movedTo(from, MOVED)).toBe(to));

  it.each(["/", "/dbx", "/library", "/tools/compare", "/tools/planner/editor"])(
    "%s did not move",
    (path) => expect(movedTo(path, MOVED)).toBeNull(),
  );

  it("runs from its own source, as the 404 page runs it", () => {
    const run = new Function("p", "m", `return (${movedTo.toString()})(p, m)`);
    expect(run("/db/items", MOVED)).toBe("/compendium/items");
  });
});

it("writes a Netlify rule per move, the page before the pages under it", () => {
  expect(netlifyRedirects("/dc2").split("\n").filter(Boolean)).toEqual([
    "/dc2/db  /dc2/compendium  301",
    "/dc2/db/*  /dc2/compendium/:splat  301",
    "/dc2/guides/view  /dc2/library/view  301",
    "/dc2/guides  /dc2/library  301",
    "/dc2/guides/*  /dc2/library/plans/:splat  301",
    "/dc2/tools/planner  /dc2/tools/generate  301",
  ]);
});
