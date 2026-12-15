import { atom } from "nanostores";

/**
 * The page's name for the breadcrumb when only the browser knows it: a guide or plan of
 * the player's own (`/guides/g/<id>`, `/guides/p/<id>`), named after the guide once it is found.
 */
export const $pageName = atom<string | undefined>(undefined);
