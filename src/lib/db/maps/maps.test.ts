import { describe, expect, it } from "vitest";
import * as shapeHelpers from "@/lib/maps/shapes";
import * as stampHelpers from "@/lib/maps/stamps";
import { mapSource } from "@/lib/maps/export";
import { GEORAMA_LAYOUTS, TOWN_MAPS } from "./town-maps";

const helpers = { ...shapeHelpers, ...stampHelpers };

describe("the town maps", () => {
  it("come back the same when the map editor writes them", () => {
    const maps = { ...TOWN_MAPS, ...GEORAMA_LAYOUTS };
    for (const [id, map] of Object.entries(maps)) {
      const withoutPins = !("pins" in map!);
      const source = mapSource(
        { pins: [], ...map! },
        { name: "map", from: "./shapes", type: "TownMap", withoutPins },
      );
      const js = source.replace(/^import .*$/m, "").replace(/export const map: [^=]+=/, "return");
      const back = new Function(...Object.keys(helpers), js)(...Object.values(helpers));
      expect(back, id).toEqual(map);
    }
  });
});
