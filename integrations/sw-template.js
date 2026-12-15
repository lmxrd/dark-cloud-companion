const VERSION = "__VERSION__";
const CACHE = `gw-${VERSION}`;
/** Pages of single database things and built-in plans, cached when opened or on request ("Save all for offline"). */
const PAGES_CACHE = `gw-pages-${VERSION}`;
const URLS = __URLS__;
const PAGES = __PAGES__;
/** Their total size in bytes, for the Settings page. */
const PAGES_BYTES = __PAGES_BYTES__;
/** The page shown when a page that is not saved is opened offline: the game's dashboard. */
const HOME = "__HOME__";

/**
 * The page that shows a guide or plan of the player's own (`/guides/p/<id>`, `/guides/g/<id>`,
 * `/edit` after either), which reads the id from the address: `shellFor` and `SHELLS` in
 * src/lib/app/moved-paths.ts.
 */
const SHELLS = __SHELLS__;
const shellFor = __SHELL_FOR__;
const shellAt = (pathname) => {
  if (!pathname.startsWith(HOME)) return null;
  const shell = shellFor(pathname.slice(HOME.length - 1), SHELLS);
  return shell && `${HOME.slice(0, -1)}${shell.to}/`;
};

const strip = (path) => (path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path);
const PAGE_SET = new Set(PAGES.map(strip));
const isPage = (url) => PAGE_SET.has(strip(url.pathname));

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(URLS)),
    // No skipWaiting here: a new version waits until the user accepts the update prompt (or every tab
    // is closed), so open tabs never lose the files they were loaded with.
  );
});

/** Fetches pages into the pages cache, a few at a time; reports progress after each. */
async function savePages(urls, report) {
  const cache = await caches.open(PAGES_CACHE);
  const queue = [...urls];
  let failed = 0;
  const worker = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      try {
        const res = await fetch(url, { credentials: "same-origin" });
        if (res.ok) await cache.put(url, res);
        else failed++;
      } catch {
        failed++;
      }
      report?.(failed);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return failed;
}

/** The database pages already saved. */
async function savedPages() {
  const cache = await caches.open(PAGES_CACHE);
  const keys = await cache.keys();
  return new Set(keys.map((r) => strip(new URL(r.url).pathname)));
}

self.addEventListener("message", (event) => {
  const type = event.data?.type;
  const reply = (msg) => event.source?.postMessage(msg);
  if (type === "SKIP_WAITING") self.skipWaiting();
  if (type === "PAGES_STATUS")
    event.waitUntil(
      savedPages().then((saved) =>
        reply({
          type: "PAGES_STATUS",
          done: PAGES.filter((u) => saved.has(strip(u))).length,
          total: PAGES.length,
          bytes: PAGES_BYTES,
        }),
      ),
    );
  if (type === "SAVE_PAGES")
    event.waitUntil(
      (async () => {
        const saved = await savedPages();
        const missing = PAGES.filter((u) => !saved.has(strip(u)));
        let done = PAGES.length - missing.length;
        const failed = await savePages(missing, (f) => {
          done++;
          reply({ type: "PAGES_PROGRESS", done: done - f, total: PAGES.length });
        });
        reply({ type: "PAGES_DONE", done: PAGES.length - failed, total: PAGES.length, failed });
      })(),
    );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      // Pages saved by an older version are fetched again for this one (their old copies point at
      // files this version deleted), in the background.
      // (Caches named dcc- are from before the app was renamed Georama Workshop.)
      const oldPages = keys.filter(
        (k) => (k.startsWith("gw-pages-") || k.startsWith("dcc-pages-")) && k !== PAGES_CACHE,
      );
      const refetch = new Set();
      for (const k of oldPages)
        for (const r of await (await caches.open(k)).keys()) {
          const url = new URL(r.url);
          if (isPage(url)) refetch.add(url.pathname);
        }
      await Promise.all(
        keys
          .filter(
            (k) =>
              (k.startsWith("gw-") || k.startsWith("dcc-")) && k !== CACHE && k !== PAGES_CACHE,
          )
          .map((k) => caches.delete(k)),
      );
      await self.clients.claim();
      if (refetch.size) savePages([...refetch]);
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // ignoreSearch: pages like /tools/compare?plans=… share one prerendered file. ignoreVary: some servers send
      // `Vary: Origin`, which would stop module scripts and fonts (CORS-mode requests) from matching precached copies.
      const opts = { ignoreSearch: true, ignoreVary: true };
      // Pages are cached with a trailing slash (integrations/pwa.ts); an address may come without: try both.
      const other = url.pathname.endsWith("/") ? url.pathname.slice(0, -1) : `${url.pathname}/`;
      const hit =
        (await cache.match(req, opts)) ??
        (req.mode === "navigate" && other ? await cache.match(other, opts) : undefined);
      if (hit) return hit;
      const page = isPage(url);
      if (page) {
        const pages = await caches.open(PAGES_CACHE);
        const saved =
          (await pages.match(req, opts)) ?? (other ? await pages.match(other, opts) : undefined);
        if (saved) return saved;
      }
      // A guide or plan of the player's own is in the browser: the page that shows it, at once.
      const shell = req.mode === "navigate" && !page ? shellAt(url.pathname) : null;
      if (shell) {
        const shown = await cache.match(shell, opts);
        if (shown) return shown;
      }
      try {
        const res = await fetch(req);
        // A database page opened once stays available offline.
        if (page && res.ok) {
          const copy = res.clone();
          event.waitUntil(caches.open(PAGES_CACHE).then((c) => c.put(url.pathname, copy)));
        }
        return res;
      } catch (err) {
        if (req.mode === "navigate") return (await cache.match(HOME)) ?? Response.error();
        throw err;
      }
    })(),
  );
});
