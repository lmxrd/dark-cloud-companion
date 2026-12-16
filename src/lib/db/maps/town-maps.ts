// The towns with a map, by town id.
import { pickupPin, type TownMap } from "./shapes";
import { gundoradaWorkshop } from "./gundorada-workshop";
import { jurakMall } from "./jurak-mall";
import { lunaLab } from "./luna-lab";
import { moonFlowerPalace } from "./moon-flower-palace";
import { moonFlowerPalaceGeorama } from "./moon-flower-palace-georama";
import { palmBrinks } from "./palm-brinks";
import { sindain } from "./sindain";
import { balanceValley } from "./balance-valley";
import { veniccio } from "./veniccio";
import { heimRada } from "./heim-rada";
import { kazarovStonehenge } from "./kazarov-stonehenge";
import { starlightTemple } from "./starlight-temple";

export const TOWN_MAPS: Partial<Record<string, TownMap>> = {
  "palm-brinks": palmBrinks,
  sindain,
  "balance-valley": balanceValley,
  veniccio,
  "heim-rada": heimRada,
  "kazarov-stonehenge": kazarovStonehenge,
  "jurak-mall": jurakMall,
  "starlight-temple": starlightTemple,
  "luna-lab": lunaLab,
  "gundorada-workshop": gundoradaWorkshop,
  "moon-flower-palace": moonFlowerPalace,
};

/** Georama layouts, by town id: for a town whose tasks show where its parts go rather than list it. */
export const GEORAMA_LAYOUTS: Partial<Record<string, Omit<TownMap, "pins">>> = {
  "moon-flower-palace": moonFlowerPalaceGeorama,
};

/** A pickup's town map without its pins and the pickup's spot on it, if its town has a map. */
export function pickupOnMap(townId: string | undefined, pickupId: number) {
  const map = townId ? TOWN_MAPS[townId] : undefined;
  const pin = map && pickupPin(map, pickupId);
  if (!map || !pin) return undefined;
  const { pins: _, ...rest } = map;
  return { map: rest, spot: { at: pin.at, level: pin.level } };
}
