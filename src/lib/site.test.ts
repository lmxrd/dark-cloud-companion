import { describe, expect, it } from "vitest";
import { robots, sitemap } from "../../integrations/seo";
import { canonicalUrl, isIndexed, SITE_ORIGIN } from "./site";

describe("canonical addresses", () => {
  it("names the site's own address with a trailing slash", () => {
    expect(canonicalUrl("/")).toBe(`${SITE_ORIGIN}/`);
    expect(canonicalUrl("/db/weapons")).toBe(`${SITE_ORIGIN}/db/weapons/`);
    expect(canonicalUrl("/db/weapons/")).toBe(`${SITE_ORIGIN}/db/weapons/`);
  });

  it("keeps personal pages out of search engines", () => {
    expect(isIndexed("/settings/")).toBe(false);
    expect(isIndexed("/guides/view")).toBe(false);
    expect(isIndexed("/404")).toBe(false);
    expect(isIndexed("/guides/")).toBe(true);
    expect(isIndexed("/")).toBe(true);
  });
});

describe("sitemap and robots", () => {
  it("lists every indexed page once, at its canonical address", () => {
    const xml = sitemap(["/", "/db/weapons/", "/db/weapons", "/settings/", "/404"]);
    expect(xml.match(/<loc>/g)).toHaveLength(2);
    expect(xml).toContain(`<loc>${SITE_ORIGIN}/</loc>`);
    expect(xml).toContain(`<loc>${SITE_ORIGIN}/db/weapons/</loc>`);
    expect(xml).not.toContain("settings");
  });

  it("points crawlers at the sitemap", () => {
    expect(robots()).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);
  });
});
