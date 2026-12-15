import { describe, expect, it } from "vitest";
import { MOVED, movedTo, netlifyRedirects } from "./moved-paths";

describe("movedTo", () => {
  it.each([
    ["/db", "/compendium"],
    ["/db/", "/compendium"],
    ["/db/weapons/island-king", "/compendium/weapons/island-king"],
    ["/tools/planner/", "/guides/generate"],
    ["/tools/combine", "/tools/collections"],
  ])("%s → %s", (from, to) => expect(movedTo(from, MOVED)).toBe(to));

  it.each(["/", "/dbx", "/guides", "/guides/view", "/tools/compare", "/tools/planner/editor"])(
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
    "/dc2/tools/planner  /dc2/guides/generate  301",
    "/dc2/tools/combine  /dc2/tools/collections  301",
  ]);
});
