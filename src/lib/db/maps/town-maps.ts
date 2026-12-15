// The towns with a map, by town id.
import type { TownMap } from "./shapes";
import { starlightTemple } from "./starlight-temple";

export const TOWN_MAPS: Partial<Record<string, TownMap>> = {
  "starlight-temple": starlightTemple,
};
