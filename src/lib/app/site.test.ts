import { describe, expect, it } from "vitest";
import { canonicalUrl, isIndexed, SITE_ORIGIN } from "./site";

describe("canonical addresses", () => {
  it("names the site's own address with a trailing slash", () => {
    expect(canonicalUrl("/")).toBe(`${SITE_ORIGIN}/`);
    expect(canonicalUrl("/compendium/weapons")).toBe(`${SITE_ORIGIN}/compendium/weapons/`);
    expect(canonicalUrl("/compendium/weapons/")).toBe(`${SITE_ORIGIN}/compendium/weapons/`);
  });

  it("keeps personal pages out of search engines", () => {
    expect(isIndexed("/dc2/settings/")).toBe(false);
    expect(isIndexed("/dc2/library/view")).toBe(false);
    expect(isIndexed("/moving/")).toBe(false);
    expect(isIndexed("/404")).toBe(false);
    expect(isIndexed("/dc2/library/")).toBe(true);
    expect(isIndexed("/dc2/")).toBe(true);
    expect(isIndexed("/")).toBe(true);
  });
});
