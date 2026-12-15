import { describe, expect, it } from "vitest";
import { core } from "./data";
import { georamaTown, placesByChapter, townPickups } from "./places";

const town = (id: string) => core.towns.find((t) => t.id === id)!;

describe("placesByChapter", () => {
  const chapters = placesByChapter();
  const names = (n: number) => chapters.find((c) => c.number === n)?.places.map((p) => p.name);

  it("lists each chapter's town, its dungeon and then its future", () => {
    expect(names(1)).toEqual(["Palm Brinks", "Underground Channel"]);
    expect(names(4)).toEqual(["Veniccio", "Ocean's Roar Cave", "Luna Lab"]);
  });

  it("brings a town back in the chapter its next dungeon opens", () => {
    const mine = chapters.find((c) => c.number === 8)?.places.find((p) => p.id === "zelmite-mine");
    expect(mine?.of).toBe("Palm Brinks");
  });

  it("counts a Georama town's tasks, a fixed town's pickups and a dungeon's medals", () => {
    const four = chapters.find((c) => c.number === 4)!.places;
    expect(four.map((p) => [p.kind, p.unit])).toEqual([
      ["georama", "goals"],
      ["dungeon", "medals"],
      ["future", "pickups"],
    ]);
    expect(four[0].groups).toHaveLength(9);
    expect(four[2].groups).toHaveLength(23);
    expect(four[1].groups.length).toBeGreaterThan(17);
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
