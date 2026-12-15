import { expect, test, type APIRequestContext } from "@playwright/test";
import { basePath } from "./helpers";
import { builtinPlan } from "./plans";
import { SITE_ORIGIN } from "../src/lib/app/site";

// What the pages tell search engines and link previews (Layout.astro), read from the built markup.
const APP = "Georama Workshop";
const GAME = "Dark Cloud 2 (Dark Chronicle)";

async function head(request: APIRequestContext, path: string) {
  const html = await (await request.get(path)).text();
  const first = (re: RegExp) => re.exec(html)?.[1];
  const meta = (name: string) =>
    first(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`));
  return {
    title: first(/<title>([^<]*)<\/title>/),
    description: meta("description"),
    canonical: first(/<link rel="canonical" href="([^"]*)"/),
    robots: meta("robots"),
    previewTitle: meta("og:title"),
    previewText: meta("og:description"),
    previewUrl: meta("og:url"),
    previewImage: meta("og:image"),
    site: first(/<script type="application\/ld\+json">([^<]*)<\/script>/),
  };
}

test("a page names itself, the game and the app, at the site's own address", async ({
  request,
}) => {
  const pages = [
    [`${basePath}/compendium/weapons/`, "Weapon list and build-up chart"],
    [`${basePath}/compendium/weapons/island-king/`, "Island King: build-ups and stats"],
    [`${basePath}/compendium/weapons/build-up-chart/`, "Weapon build-up chart"],
    [`${basePath}/chapters/3/`, "Chapter 3 walkthrough: The Sage of the Stars"],
    [`${basePath}/tools/generate/`, "Weapon build-up planner"],
    [
      `${basePath}/library/plans/${builtinPlan("island-king/balanced").id}/`,
      "Island King build guide (Balanced)",
    ],
  ];
  for (const [path, name] of pages) {
    const page = await head(request, path);
    expect(page.title).toBe(`${name} · ${GAME} · ${APP}`);
    // A link preview shows the site's name next to the title, so its title goes without it.
    expect(page.previewTitle).toBe(`${name} · ${GAME}`);
    expect(page.canonical).toBe(SITE_ORIGIN + path);
    expect(page.previewUrl).toBe(SITE_ORIGIN + path);
    expect(page.robots).toBeUndefined();
    expect(page.description?.length).toBeGreaterThan(50);
    expect(page.previewText).toBe(page.description);
    expect(page.previewImage).toBe(`${SITE_ORIGIN}/og.png`);
    expect(page.site).toBeUndefined();
  }
});

test("the game's home is titled for the game and describes the site", async ({ request }) => {
  const home = await head(request, `${basePath}/`);
  expect(home.title).toBe(
    `Dark Cloud 2 companion app: checklists, weapon build guides and database · ${APP}`,
  );
  expect(home.previewTitle).toBe(home.title);
  expect(home.canonical).toBe(`${SITE_ORIGIN}${basePath}/`);
  expect(JSON.parse(home.site ?? "null")).toMatchObject({
    "@type": "WebSite",
    name: APP,
    url: `${SITE_ORIGIN}/`,
  });
});

test("personal pages, the 404 page and the root stay out of search engines", async ({
  request,
}) => {
  const personal = [
    `${basePath}/settings/`,
    `${basePath}/library/view/`,
    "/moving/",
    "/no-such-page",
  ];
  for (const path of personal) {
    const page = await head(request, path);
    expect(page.robots, path).toBe("noindex");
    expect(page.canonical, path).toBeUndefined();
  }
  // The root only sends the browser on to the game, and says so.
  const root = await head(request, "/");
  expect(root.robots).toBe("noindex");
  expect(root.canonical).toBe(`${SITE_ORIGIN}${basePath}/`);
});

test("every kind of page in the sitemap has a title and a description of its own", async ({
  request,
}) => {
  const sitemap = await (await request.get("/sitemap-0.xml")).text();
  const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  // Every page but those of single Compendium things: of them, the first of each kind.
  const kinds = new Set<string>();
  const sample = paths.filter((path) => {
    const parts = path.split("/").filter(Boolean);
    if (parts[1] !== "compendium" || parts.length < 4) return true;
    const kind = parts.slice(0, -1).join("/");
    return !kinds.has(kind) && kinds.add(kind);
  });
  expect(sample.length).toBeGreaterThan(40);
  const heads = await Promise.all(sample.map((path) => head(request, path)));
  const home = heads[sample.indexOf(`${basePath}/`)];
  const fallbacks = sample.filter((_, i) => heads[i].description === home.description);
  expect(fallbacks).toEqual([`${basePath}/`]);
  for (const [i, path] of sample.entries()) {
    expect(heads[i].title, path).toMatch(new RegExp(` · ${APP}$`));
    expect(heads[i].canonical, path).toBe(SITE_ORIGIN + path);
  }
  const twice = (values: (string | undefined)[]) =>
    sample.filter((_, i) => values.indexOf(values[i]) !== i);
  expect(twice(heads.map((h) => h.title))).toEqual([]);
  expect(twice(heads.map((h) => h.description))).toEqual([]);
});
