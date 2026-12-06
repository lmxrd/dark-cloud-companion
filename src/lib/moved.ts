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

/**
 * The two addresses' origins, between whose moving pages progress is handed over directly
 * (`PUBLIC_MOVE_FROM` and `PUBLIC_MOVE_TO` point them elsewhere, to try it between two local servers).
 */
export const OLD_ORIGIN: string = import.meta.env.PUBLIC_MOVE_FROM ?? `https://${OLD_HOST}`;
export const NEW_ORIGIN: string = import.meta.env.PUBLIC_MOVE_TO ?? SITE_ORIGIN;

/** The moving page at the new address and at the old one. */
export const NEW_MOVING_URL = `${NEW_ORIGIN}/moving/`;
export const OLD_MOVING_URL = `${OLD_SITE_URL}/moving/`;

/**
 * What the two moving pages say to each other (`postMessage`, each naming the other's origin): the
 * new page, opened by the old one, says it is ready; the old one answers with a profile export; the
 * new one reports when the person there has taken it in.
 */
export type MoveMessage =
  | { type: "gw:ready" }
  | { type: "gw:progress"; file: unknown }
  | { type: "gw:received" };

export const asMoveMessage = (data: unknown): MoveMessage | null => {
  if (!data || typeof data !== "object" || !("type" in data)) return null;
  const type = (data as { type: unknown }).type;
  return type === "gw:ready" || type === "gw:progress" || type === "gw:received"
    ? (data as MoveMessage)
    : null;
};
