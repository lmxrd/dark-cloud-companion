/**
 * The app's names in what it stores and writes. It was Dark Chronicle Companion: files written
 * then say `app: "dark-chronicle-companion"` and are still read, and what it stored in the browser
 * under `dcc:` keys is moved to `gw:` keys by `moveOldKeys`, before any of the app's code runs.
 */

/** The `app` of every file the app writes. */
export const APP_ID = "georama-workshop";
/** The `app` of the files the app wrote as Dark Chronicle Companion, still read. */
export const OLD_APP_ID = "dark-chronicle-companion";

/** The prefix of the app's keys in localStorage and sessionStorage. */
export const KEY_PREFIX = "gw:";
/** The prefix the app's keys had as Dark Chronicle Companion. */
export const OLD_KEY_PREFIX = "dcc:";

/**
 * Moves every `dcc:` key of `storage` to its `gw:` name. Nothing is written over: where the new key
 * is already there (a tab still on the old version wrote the old one again), the old value is kept
 * as a backup of the state (`gw:state:backup-<time>`) when it is the state, and left where it is
 * otherwise. Self-contained (no imports, no other names of this module), since the layout runs its
 * source inline in the page's head.
 */
export function moveOldKeys(storage: Storage, now: number = Date.now()): void {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k !== null && k.startsWith("dcc:")) keys.push(k);
  }
  for (const k of keys) {
    const value = storage.getItem(k);
    if (value === null) continue;
    let to = "gw:" + k.slice(4);
    if (storage.getItem(to) !== null) {
      if (k !== "dcc:state") continue;
      to = "gw:state:backup-" + now;
    }
    storage.setItem(to, value);
    storage.removeItem(k);
  }
}
