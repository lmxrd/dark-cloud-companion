import { atom } from "nanostores";

/**
 * The page's name for the breadcrumb when only the browser knows it: a guide opened by its id
 * (`/library/view?id=`), named after the guide once it is found.
 */
export const $pageName = atom<string | undefined>(undefined);
