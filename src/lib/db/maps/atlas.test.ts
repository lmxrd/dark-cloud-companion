import { describe, expect, it } from "vitest";
import { core } from "@/lib/db/data";
import { ATLAS, WORLD, atlasMap, atlasRefs, atlasTrail } from "./atlas";
import { STATION, TIME_GATE } from "./world";

describe("the app's maps", () => {
  it("lead only to maps there are, arriving at doors they have", () => {
    for (const m of ATLAS)
      for (const ref of atlasRefs(m)) {
        const to = atlasMap(ref.map);
        expect(to, `${m.id} → ${ref.map}`).toBeDefined();
        expect(ref.atlas, `${m.id} → ${ref.map}`).toBeUndefined();
        if (ref.door)
          expect(
            to!.map.doors?.map((d) => d.id),
            `${m.id} → ${ref.map}#${ref.door}`,
          ).toContain(ref.door);
      }
  });

  it("enter a town from the world at its train station, a future town at its Time Gate, which lead back", () => {
    const world = atlasMap(WORLD)!.map;
    for (const town of core.towns) {
      const m = atlasMap(town.id);
      if (!m) continue;
      const door = town.era === "future" ? TIME_GATE : STATION;
      expect(m.map.doors?.find((d) => d.id === door)?.to, town.id).toEqual({ map: WORLD });
      const entries = world.shapes.filter((s) => s.to?.map === town.id);
      expect(entries.length, town.id).toBeGreaterThan(0);
      for (const s of entries) expect(s.to, town.id).toEqual({ map: town.id, door });
    }
  });

  it("have doors of distinct ids, on their own levels", () => {
    for (const m of ATLAS) {
      const ids = (m.map.doors ?? []).map((d) => d.id);
      expect(new Set(ids).size, m.id).toBe(ids.length);
      for (const d of m.map.doors ?? [])
        if (d.level)
          expect(
            m.map.levels?.map((l) => l.id),
            m.id,
          ).toContain(d.level);
    }
  });

  it("lie in the world, of towns there are", () => {
    for (const m of ATLAS) {
      expect(atlasTrail(m.id)[0]?.id, m.id).toBe(WORLD);
      if (m.town) expect(core.towns.map((x) => x.id)).toContain(m.town);
    }
  });

  it("put every town and dungeon on the world map, linked to it, and lead to each town's map", () => {
    const world = atlasMap(WORLD)!.map;
    const linked = world.shapes.flatMap((s) => (s.link?.kind === "town" ? [s.link.id] : []));
    expect(new Set(linked)).toEqual(new Set(core.towns.map((x) => x.id)));
    const dungeons = world.shapes.flatMap((s) => (s.link?.kind === "dungeon" ? [s.link.id] : []));
    expect(new Set(dungeons)).toEqual(new Set(core.dungeons.map((x) => x.id)));
    const led = new Set(world.shapes.flatMap((s) => (s.to ? [s.to.map] : [])));
    for (const m of ATLAS) if (m.town) expect(led, m.id).toContain(m.id);
  });
});
