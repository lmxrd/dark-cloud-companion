import { describe, expect, it } from "vitest";
import { core } from "@/lib/db/data";
import { ATLAS, WORLD, atlasMap, atlasRefs, atlasTrail } from "./atlas";
import { ENTRANCE, GEORAMA, STATION, TIME_GATE, georamaMapId } from "./ids";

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

  it("enter a town from the world at its train station, a future town at its Time Gate", () => {
    const world = atlasMap(WORLD)!.map;
    for (const town of core.towns) {
      const m = atlasMap(town.id);
      if (!m) continue;
      expect(m.kind, town.id).toBe("area");
      const door = town.era === "future" ? TIME_GATE : STATION;
      const entries = world.shapes.filter((s) => s.to?.map === town.id);
      expect(entries.length, town.id).toBeGreaterThan(0);
      for (const s of entries) expect(s.to, town.id).toEqual({ map: town.id, door });
      if (town.era === "present")
        expect(m.map.doors?.find((d) => d.id === STATION)?.to, town.id).toEqual({ map: WORLD });
    }
  });

  it("join a present town's Georama area and its future town by their Time Gates", () => {
    for (const future of core.towns.filter((x) => x.era === "future")) {
      const m = atlasMap(future.id);
      if (!m) continue;
      const present = future.presentTownId!;
      const georama = atlasMap(georamaMapId(present));
      // A future town's Time Gate leads to its present town's Georama area, or the world without one.
      const back = georama ? { map: georama.id, door: TIME_GATE } : { map: WORLD };
      expect(m.map.doors?.find((d) => d.id === TIME_GATE)?.to, future.id).toEqual(back);
      if (georama)
        expect(georama.map.doors?.find((d) => d.id === TIME_GATE)?.to, future.id).toEqual({
          map: future.id,
          door: TIME_GATE,
        });
    }
  });

  it("enter each local map from its area, at its entrance, which leads back", () => {
    for (const m of ATLAS.filter((x) => x.kind === "georama" || x.kind === "dungeon")) {
      const area = atlasMap(m.parent!)!;
      expect(area.kind, m.id).toBe("area");
      const door = m.kind === "georama" ? GEORAMA : m.dungeon!;
      expect(area.map.doors?.find((d) => d.id === door)?.to, m.id).toEqual({
        map: m.id,
        door: ENTRANCE,
      });
      expect(m.map.doors?.find((d) => d.id === ENTRANCE)?.to, m.id).toEqual({ map: area.id, door });
    }
  });

  it("have a map for every dungeon, each floor on it linked", () => {
    for (const d of core.dungeons) {
      const m = ATLAS.find((x) => x.dungeon === d.id);
      expect(m, d.id).toBeDefined();
      const floors = core.sections.filter((s) => s.dungeonId === d.id).map((s) => s.id);
      const linked = m!.map.shapes.flatMap((s) => (s.link?.kind === "floor" ? [s.link.id] : []));
      expect(linked, d.id).toEqual(floors);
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

  it("put every town and dungeon on the world map, linked to it, and lead to each area's and dungeon's map", () => {
    const world = atlasMap(WORLD)!.map;
    const linked = world.shapes.flatMap((s) => (s.link?.kind === "town" ? [s.link.id] : []));
    expect(new Set(linked)).toEqual(new Set(core.towns.map((x) => x.id)));
    const dungeons = world.shapes.flatMap((s) => (s.link?.kind === "dungeon" ? [s.link.id] : []));
    expect(new Set(dungeons)).toEqual(new Set(core.dungeons.map((x) => x.id)));
    const led = new Set(world.shapes.flatMap((s) => (s.to ? [s.to.map] : [])));
    for (const m of ATLAS)
      if (m.kind === "area" || m.kind === "dungeon") expect(led, m.id).toContain(m.id);
  });
});
