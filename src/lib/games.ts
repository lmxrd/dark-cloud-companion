import { GAME_PATH } from "./site";

/** The games the site has a companion for, in the order the front page lists them. */
export const GAMES: readonly { id: "dc2"; path: string }[] = [{ id: "dc2", path: GAME_PATH }];

/**
 * Whether the site's root is a front page that lists the games. With one game there is nothing to
 * choose, and the root leads straight to it (`src/pages/index.astro`, `public/_redirects`).
 */
export const FRONT_PAGE = GAMES.length > 1;
