import { atom } from "nanostores";

/**
 * Installing the app (a home-screen icon, its own window, offline). Chrome and Edge, on Android and
 * on computers, announce when the app can be installed and let a page ask for it; Safari on iPhone
 * and iPad has no such offer, there it is Share → Add to Home Screen.
 */
interface InstallOffer extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** The browser's offer to install, kept until the person asks for it. */
export const $installOffer = atom<InstallOffer | null>(null);

/** Starts listening for the browser's offer; called once per page (Layout.astro). */
export function watchInstall() {
  window.addEventListener("beforeinstallprompt", (e) => {
    // The app shows its own, quieter prompt instead of the browser's.
    e.preventDefault();
    $installOffer.set(e as InstallOffer);
  });
  window.addEventListener("appinstalled", () => $installOffer.set(null));
}

/** Shows the browser's install dialog; true when the person went through with it. */
export async function install(): Promise<boolean> {
  const offer = $installOffer.get();
  if (!offer) return false;
  await offer.prompt();
  const { outcome } = await offer.userChoice;
  $installOffer.set(null);
  return outcome === "accepted";
}

/** Whether this is the installed app rather than a browser tab. */
export const isInstalled = () =>
  matchMedia("(display-mode: standalone)").matches ||
  (navigator as { standalone?: boolean }).standalone === true;

/** iPhone or iPad (an iPad says it is a Mac, but has a touch screen). */
export const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const DISMISSED = "dcc:install-dismissed";
const VIEWS = "dcc:views";

/** "Not now" on the install prompt is remembered for good: the Help page still explains how. */
export const installDismissed = () => {
  try {
    return localStorage.getItem(DISMISSED) === "1";
  } catch {
    return true;
  }
};
export const dismissInstall = () => {
  try {
    localStorage.setItem(DISMISSED, "1");
  } catch {
    // Nothing to remember it in: the prompt comes back on the next page.
  }
};

/** Counts this page in the visit (a tab's session) and returns how many pages it has seen. */
export const countView = () => {
  try {
    const n = Number(sessionStorage.getItem(VIEWS) ?? 0) + 1;
    sessionStorage.setItem(VIEWS, String(n));
    return n;
  } catch {
    return 1;
  }
};
