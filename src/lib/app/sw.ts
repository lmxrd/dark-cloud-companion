import { atom } from "nanostores";

/**
 * A newer service worker that has installed and is waiting to take over. The app shows an "update
 * available" prompt while this is set; `applyUpdate` swaps it in and reloads.
 */
export const $updateWaiting = atom<ServiceWorker | null>(null);

/** Watches a registration for a new version that is installed but not yet in charge. */
export function watchForUpdates(reg: ServiceWorkerRegistration, container: ServiceWorkerContainer) {
  // Only an update when a version is already in charge; the very first install just activates.
  const offer = (w: ServiceWorker | null) => {
    if (w && container.controller) $updateWaiting.set(w);
  };
  offer(reg.waiting);
  reg.addEventListener("updatefound", () => {
    const next = reg.installing;
    next?.addEventListener("statechange", () => {
      if (next.state === "installed") offer(next);
    });
  });
}

/** Lets the waiting version take over; every open tab reloads when it does (see `registerServiceWorker`). */
export function applyUpdate() {
  $updateWaiting.get()?.postMessage({ type: "SKIP_WAITING" });
}

/** Registers the service worker, offers updates, and reloads tabs when a new version takes over. */
export async function registerServiceWorker(url: string) {
  if (!("serviceWorker" in navigator)) return;
  const container = navigator.serviceWorker;
  // A tab still running the old version would load files the new version has deleted: reload when a
  // new version takes over from a previous one. Not when the very first install claims the page.
  let current = container.controller;
  let reloading = false;
  container.addEventListener("controllerchange", () => {
    const hadOne = !!current;
    current = container.controller;
    if (!hadOne || reloading) return;
    reloading = true;
    location.reload();
  });
  try {
    const reg = await container.register(url);
    watchForUpdates(reg, container);
    // Long-lived tabs (an installed app left open) check again whenever they come back.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") reg.update().catch(() => {});
    });
  } catch {}
}

/** How "Update and reload" ended: a new version took over, there was none, or the check failed. */
export type UpdateOutcome = "updated" | "current" | "unreachable";

const OUTCOME_KEY = "dcc:update-outcome";

/** Resolves once a worker has installed (true), or has been thrown away because it couldn't (false). */
function settled(worker: ServiceWorker): Promise<boolean> {
  return new Promise((resolve) => {
    const check = () => {
      if (worker.state === "installing") return;
      worker.removeEventListener("statechange", check);
      resolve(worker.state !== "redundant");
    };
    worker.addEventListener("statechange", check);
    check();
  });
}

/**
 * Checks for a new version of the app now, lets it take over at once if there is one, and reloads
 * the page; the outcome is kept for the reloaded page to show (`takeUpdateOutcome`). When the check
 * itself fails (no connection, or the new version can't be fetched) nothing is reloaded.
 */
export async function updateAndReload(
  container: ServiceWorkerContainer | undefined = navigator.serviceWorker,
  reload: () => void = () => location.reload(),
  remember: (outcome: UpdateOutcome) => void = (outcome) => {
    try {
      sessionStorage.setItem(OUTCOME_KEY, outcome);
    } catch {}
  },
): Promise<UpdateOutcome> {
  const done = (outcome: UpdateOutcome) => {
    remember(outcome);
    reload();
    return outcome;
  };
  // Without a service worker (unsupported, or a dev server) the page itself is all there is.
  const reg = await container?.getRegistration();
  if (!container || !reg) return done("current");
  try {
    await reg.update();
  } catch {
    return "unreachable";
  }
  const next = reg.installing ?? reg.waiting;
  if (!next) return done("current");
  if (!(await settled(next))) return "unreachable";
  // Nothing in charge yet: the new version takes over by itself.
  if (!container.controller) return done("updated");
  // The page reloads when the new version takes over (here, and in `registerServiceWorker`).
  remember("updated");
  const taken = new Promise<void>((resolve) => {
    container.addEventListener("controllerchange", () => resolve(), { once: true });
    setTimeout(resolve, 10_000);
  });
  (reg.waiting ?? next).postMessage({ type: "SKIP_WAITING" });
  await taken;
  reload();
  return "updated";
}

/** The outcome of the update that reloaded this page, once (see `updateAndReload`). */
export function takeUpdateOutcome(): UpdateOutcome | null {
  try {
    const v = sessionStorage.getItem(OUTCOME_KEY);
    sessionStorage.removeItem(OUTCOME_KEY);
    return v === "updated" || v === "current" ? v : null;
  } catch {
    return null;
  }
}
