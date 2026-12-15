import { GEORAMA_LAYOUTS, TOWN_MAPS } from "./maps/town-maps";
import { describe, expect, it } from "vitest";
import { core, pickupsInTown } from "./data";
import { georamaTown, placesByArea, townPickups, townPinThings, townShapeThings } from "./places";

const town = (id: string) => core.towns.find((t) => t.id === id)!;

describe("placesByArea", () => {
  const areas = placesByArea();
  const names = (id: string) => areas.find((a) => a.id === id)?.places.map((p) => p.name);

  it("lists the areas in story order, each town with its dungeons and then its future", () => {
    expect(areas.map((a) => a.name)).toEqual([
      "Palm Brinks",
      "Sindain",
      "Balance Valley",
      "Veniccio",
      "Heim Rada",
      "Kazarov Stonehenge",
      "Moon Flower Palace",
    ]);
    expect(names("palm-brinks")).toEqual(["Palm Brinks", "Underground Channel", "Zelmite Mine"]);
    expect(names("veniccio")).toEqual(["Veniccio", "Ocean's Roar Cave", "Luna Lab"]);
    const kazarov = areas.find((a) => a.id === "kazarov-stonehenge")!;
    expect(kazarov.chapter).toBe(6);
    expect(kazarov.places[0].unit).toBe("photos");
    expect(kazarov.places[0].groups).toHaveLength(5);
    expect(names("moon-flower-palace")).toEqual(["Moon Flower Palace", "Moon Flower Palace"]);
  });

  it("counts a Georama town's tasks, a fixed town's pickups and a dungeon's medals", () => {
    const v = areas.find((a) => a.id === "veniccio")!.places;
    expect(v.map((p) => [p.kind, p.unit, p.chapter])).toEqual([
      ["georama", "goals", 4],
      ["dungeon", "medals", 4],
      ["future", "pickups", 4],
    ]);
    expect(v[0].groups).toHaveLength(9);
    expect(v[2].groups).toHaveLength(23);
    expect(v[1].groups.length).toBeGreaterThan(17);
  });
});

describe("a town's page", () => {
  it("gives a Georama town its goals, residents, parts and future", () => {
    const v = georamaTown(town("veniccio"))!;
    expect(v.tasks.map((x) => x.name)[0]).toBe("Luna Lab foundation restored");
    const lab1 = v.tasks.find((x) => x.name === "Lab 1 (red) restored")!;
    expect(lab1.needs).toEqual([v.tasks[0].id]);
    // A goal that follows from another task is not ticked itself.
    expect(lab1.ticks).toHaveLength(lab1.goals.length - 1);
    expect(v.residents.map((r) => r.name).sort()).toEqual(["Claire", "Donny", "Pau"]);
    expect(v.parts.find((p) => p.name === "Pier")?.quantity).toBe(8);
    expect(v.rewards.map((r) => r.name)).toEqual(["Nova Cannon"]);
    expect(v.future?.name).toBe("Luna Lab");
  });

  it("has no Georama view for a town without one", () => {
    expect(georamaTown(town("palm-brinks"))).toBeUndefined();
    expect(georamaTown(town("luna-lab"))).toBeUndefined();
  });

  it("lists a fixed town's pickups with where they are", () => {
    const lab = townPickups("luna-lab");
    expect(lab).toHaveLength(23);
    expect(lab[0].where).toBe("bridge to Lab 1 (red)");
  });
});

describe("town maps", () => {
  it("pin every pickup of their town once, and only things of their town, each on a level of the map", () => {
    for (const [town, map] of Object.entries(TOWN_MAPS)) {
      const ids = (pickupsInTown.get(town) ?? []).map((p) => p.id).sort((a, b) => a - b);
      const pins = map!.pins;
      expect(
        pins
          .filter((p) => p.kind === "pickup")
          .map((p) => Number(p.id))
          .sort((a, b) => a - b),
        town,
      ).toEqual(ids);
      const things = townPinThings(town);
      for (const pin of pins) {
        expect(
          things.some((x) => x.kind === pin.kind && x.id === pin.id),
          `${town}: ${pin.kind} ${pin.id}`,
        ).toBe(true);
        // On a map of levels every pin is on one of them; on any other, on none.
        expect(
          map!.levels?.length
            ? map!.levels.some((l) => l.id === pin.level)
            : pin.level === undefined,
          `${town}: ${pin.kind} ${pin.id} on ${pin.level}`,
        ).toBe(true);
        const [x, y] = pin.at;
        expect(x > 0 && x < map!.width && y > 0 && y < map!.height, town).toBe(true);
      }
      expect(new Set(pins.map((p) => `${p.kind}:${p.id}`)).size, town).toBe(pins.length);
    }
  });

  it("link shapes only to things of their town", () => {
    const maps = [...Object.entries(TOWN_MAPS), ...Object.entries(GEORAMA_LAYOUTS)];
    expect(maps.some(([, m]) => (m?.shapes ?? []).some((s) => s.link))).toBe(true);
    for (const [town, map] of maps) {
      const parts = new Set(
        [...townShapeThings(town), ...townPinThings(town)].map((t) => `${t.kind}:${t.id}`),
      );
      for (const s of map?.shapes ?? []) {
        if (s.link)
          expect(parts, `${town}: ${s.link.kind}:${s.link.id}`).toContain(
            `${s.link.kind}:${s.link.id}`,
          );
        if (s.level)
          expect(
            map?.levels?.map((l) => l.id),
            town,
          ).toContain(s.level);
      }
    }
  });
});
