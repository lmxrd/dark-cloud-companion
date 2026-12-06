import { describe, expect, it } from "vitest";
import { canonicalUrl, isIndexed, SITE_ORIGIN } from "./site";

describe("canonical addresses", () => {
  it("names the site's own address with a trailing slash", () => {
    expect(canonicalUrl("/")).toBe(`${SITE_ORIGIN}/`);
    expect(canonicalUrl("/db/weapons")).toBe(`${SITE_ORIGIN}/db/weapons/`);
    expect(canonicalUrl("/db/weapons/")).toBe(`${SITE_ORIGIN}/db/weapons/`);
  });

  it("keeps personal pages out of search engines", () => {
    expect(isIndexed("/dc2/settings/")).toBe(false);
    expect(isIndexed("/dc2/guides/view")).toBe(false);
    expect(isIndexed("/moving/")).toBe(false);
    expect(isIndexed("/404")).toBe(false);
    expect(isIndexed("/dc2/guides/")).toBe(true);
    expect(isIndexed("/dc2/")).toBe(true);
    expect(isIndexed("/")).toBe(true);
  });
});
