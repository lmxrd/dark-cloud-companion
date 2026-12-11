// What the materials of each Ridepod part's invention cost, for the Ridepod page. Worked out at
// build time and handed to the island as a prop, so the island doesn't ship every shop and item.
import { collectables, names } from "@/lib/gamedata";
import { shopItems } from "@/lib/planner/inputs/sources";

export interface MaterialCost {
  /** Gilda for the materials that are sold, at the cheapest shop. */
  gilda: number;
  /** Item ids of materials no shop sells. */
  notSold: string[];
}

/** Each inventable part's material cost, by part id. */
export function ridepodMaterialCosts(): Record<string, MaterialCost> {
  return Object.fromEntries(
    collectables.inventions
      .filter((i) => i.ridepodPartId)
      .map((i) => {
        let gilda = 0;
        const notSold: string[] = [];
        for (const r of i.items) {
          const sold = shopItems.get(names.items[r.itemId] ?? r.itemId);
          if (sold) gilda += sold.price * r.quantity;
          else notSold.push(r.itemId);
        }
        return [i.ridepodPartId!, { gilda, notSold }];
      }),
  );
}
