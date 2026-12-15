// The towns with a map, by town id.
import type { TownMap } from "./shapes";
import { starlightTemple } from "./starlight-temple";

export const TOWN_MAPS: Partial<Record<string, TownMap>> = {
  "starlight-temple": starlightTemple,
};

/** A pickup's town map without its pins and the pickup's spot on it, if its town has a map. */
export function pickupOnMap(townId: string | undefined, pickupId: number) {
  const map = townId ? TOWN_MAPS[townId] : undefined;
  const spot = map?.pins[pickupId];
  if (!map || !spot) return undefined;
  const { pins: _, ...rest } = map;
  return { map: rest, spot };
}
