import { SITE_ORIGIN } from "./site";

/**
 * The app moved from GitHub Pages to its own address. The copy left at the old address got one last
 * release, which says so on every page and explains how to bring saved progress along (`/moving`):
 * what a browser stores for one address is out of reach from another.
 */
export const OLD_HOST = "lmxrd.github.io";
export const OLD_SITE_URL = `https://${OLD_HOST}/dark-cloud-companion`;

const builtFor = (): string => {
  try {
    return new URL(import.meta.env.SITE ?? "").hostname;
  } catch {
    return "";
  }
};

/** Whether this build is the copy at the old address (`PUBLIC_OLD_COPY=1` makes any build one, to try it). */
export const isOldCopy = builtFor() === OLD_HOST || import.meta.env.PUBLIC_OLD_COPY === "1";

/** The moving page at the new address and at the old one. */
export const NEW_MOVING_URL = `${SITE_ORIGIN}/moving/`;
export const OLD_MOVING_URL = `${OLD_SITE_URL}/moving/`;
