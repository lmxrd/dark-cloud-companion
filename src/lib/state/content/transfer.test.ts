import { describe, expect, test } from "vitest";
import { contentFile, mergeContent, readContentFile } from "./file";
import { mapContent } from "./export";
import { createProfile } from "../profiles";
import { isWorkStep, viewToPlan } from "@/lib/content/plan-view";
import { viewToGuide } from "@/lib/content/guide-view";
import { parseContentImport } from "./transfer";
import { deriveBuild } from "@/lib/guide/derive";
import { stateToBuildStart } from "@/lib/planner/to-guide/from-stages";
import type { Guide } from "@/lib/guide/types";
import { resultToGuide } from "@/lib/planner/to-guide/guide";
import { planWeapon } from "@/lib/planner/plan-weapon";
import { getWeapon } from "@/lib/planner/inputs/sources";
import type { Recipe } from "@/lib/planner/types";
import { freshState } from "@/lib/weapons/mechanics";
import type { DrawnMap } from "@/lib/content/schemas";
import { MapData } from "@/lib/maps/schema";
import { GEORAMA_LAYOUTS, TOWN_MAPS } from "@/lib/db/maps/town-maps";

async function sampleBuildGuide(): Promise<Guide> {
  const result = await planWeapon({ target: "drill-wrench", start: { weapon: "battle-wrench" } });
  return resultToGuide(result, {
    id: "custom-a",
    title: "Mine",
    kind: "custom",
    label: "Mine",
    spBonus: 1,
  });
}

function sampleTextGuide(): Guide {
  return {
    id: "route",
    title: "My route",
    kind: "custom",
    steps: [
      {
        id: "s1",
        title: "Photos",
        notes: "Take a picture of the clock.",
        chapterId: "1",
        entries: [
          { kind: "text", id: "i1", text: "Clock" },
          { kind: "item", ref: "photo:night-stalker" },
          { kind: "section", ref: "battle-with-rats" },
        ],
      },
      { id: "s2", title: "Anytime thing", notes: "", entries: [] },
    ],
    createdAt: 1,
    updatedAt: 1,
  };
}

const makeId = (old: string) => `${old}-copy`;

/** A content file of shown guides: weapon work as plans, the rest as guides. */
const buildContentExport = (gs: Guide[]) =>
  contentFile({
    plans: gs.flatMap((g) => {
      const plan = g.steps.some(isWorkStep) ? viewToPlan(g) : undefined;
      return plan ? [plan] : [];
    }),
    guides: gs.filter((g) => !g.steps.some(isWorkStep)).map((g) => viewToGuide(g).guide),
  });

describe("content export/import", () => {
  test("round-trips build guides and text guides", async () => {
    const guide = await sampleBuildGuide();
    expect(deriveBuild(guide).errors).toEqual([]);
    const file = buildContentExport([guide, sampleTextGuide()]);
    const parsed = parseContentImport(JSON.stringify(file));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.file.plans?.map((g) => g.id)).toEqual(["custom-a"]);
      expect(parsed.file.guides?.map((g) => g.id)).toEqual(["route"]);
    }
  }, 60000);

  test("a guides export of version 3 is read, migrated", () => {
    const v3 = {
      app: "dark-chronicle-companion",
      kind: "content",
      version: 3,
      guides: [sampleTextGuide()],
    };
    const parsed = parseContentImport(JSON.stringify(v3));
    expect(parsed.ok).toBe(true);
    if (parsed.ok)
      expect(parsed.file.guides?.[0].notes.map((n) => n.id)).toEqual(["s1", "s1.i1", "s2"]);
    expect(readContentFile({ ...v3, version: 2 })).toBeNull();
  });

  test("rejects invalid JSON, wrong files and profile exports", () => {
    expect(parseContentImport("nope")).toMatchObject({ ok: false });
    expect(parseContentImport("{}")).toMatchObject({ ok: false });
    const r = parseContentImport(
      JSON.stringify({ app: "dark-chronicle-companion", version: 2, profiles: [] }),
    );
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.error).toMatch(/profile export/i);
  });

  test("rejects steps pointing at unknown chapters, sections or data items", () => {
    const bad = (mutate: (g: Guide) => void) => {
      const g = sampleTextGuide();
      mutate(g);
      return parseContentImport(JSON.stringify(buildContentExport([g])));
    };
    expect(bad((g) => (g.steps[0].chapterId = "99"))).toMatchObject({ ok: false });
    expect(bad((g) => (g.steps[0].sectionId = "battle-with-rats"))).toMatchObject({ ok: true });
    expect(bad((g) => g.steps[0].entries.push({ kind: "item", ref: "nope" }))).toMatchObject({
      ok: false,
    });
    expect(bad((g) => g.steps[0].entries.push({ kind: "section", ref: "nope" }))).toMatchObject({
      ok: false,
    });
    expect(bad((g) => g.steps.push({ ...g.steps[0] }))).toMatchObject({ ok: false }); // duplicate step id
  });

  test("rejects build guides with unknown weapons or items, or without a start", async () => {
    const guide = await sampleBuildGuide();
    const run = (g: Guide) => parseContentImport(JSON.stringify(buildContentExport([g])));
    const a = structuredClone(guide);
    a.steps[0].build!.weaponId = "not-a-weapon";
    expect(run(a)).toMatchObject({ ok: false });
    const b = structuredClone(guide);
    b.steps[0].build!.synths.push({ kind: "item", name: "Nonexistent Thing", count: 1 });
    expect(run(b)).toMatchObject({ ok: false });
    const c = structuredClone(guide);
    c.build!.weaponId = "not-a-weapon";
    expect(run(c)).toMatchObject({ ok: false });
  }, 60000);

  test("rejects sphere recipes the simulator could not read", () => {
    const sphere = (recipe: unknown): Guide => ({
      ...sampleTextGuide(),
      build: stateToBuildStart(freshState(getWeapon("battle-wrench")), 1),
      steps: [
        {
          id: "s1",
          title: "",
          notes: "",
          entries: [],
          build: {
            weaponId: "battle-wrench",
            levelTo: 1,
            synths: [{ kind: "sphere", recipe: recipe as Recipe }],
          },
        },
      ],
    });
    const run = (g: Guide) => parseContentImport(JSON.stringify(buildContentExport([g])));
    const stage = { weaponId: "battle-wrench", levelTo: 1, synths: [] };
    expect(run(sphere({ acquire: { kind: "have" }, stages: [stage] }))).toMatchObject({ ok: true });
    // No way to get the side weapon, a stage without its list of synths, and no stages at all.
    expect(run(sphere({ stages: [stage] }))).toMatchObject({ ok: false });
    expect(run(sphere({ acquire: { kind: "shop" }, stages: [stage] }))).toMatchObject({
      ok: false,
    });
    expect(
      run(
        sphere({ acquire: { kind: "have" }, stages: [{ weaponId: "battle-wrench", levelTo: 1 }] }),
      ),
    ).toMatchObject({ ok: false });
    // The same two spheres deep, and an item count of none.
    const nested = (inner: unknown) => ({
      acquire: { kind: "have" },
      stages: [{ ...stage, synths: [{ kind: "sphere", recipe: inner }] }],
    });
    expect(run(sphere(nested({ acquire: { kind: "have" }, stages: [stage] })))).toMatchObject({
      ok: true,
    });
    expect(
      run(sphere(nested({ acquire: { kind: "have" }, stages: [{ weaponId: "battle-wrench" }] }))),
    ).toMatchObject({ ok: false });
    expect(
      run(
        sphere({
          acquire: { kind: "have" },
          stages: [{ ...stage, synths: [{ kind: "item", name: "Gunpowder", count: 0 }] }],
        }),
      ),
    ).toMatchObject({ ok: false });
    const prepared = sphere({ acquire: { kind: "have" }, stages: [stage] });
    prepared.steps.push({
      id: "s2",
      title: "",
      notes: "",
      entries: [],
      prepare: { weaponId: "battle-wrench", recipes: [{ acquire: { kind: "have" }, stages: [] }] },
    });
    expect(run(prepared)).toMatchObject({ ok: false });
  });
});

describe("mergeContent", () => {
  const profile = () => createProfile("p");
  const file = (g: Guide) => buildContentExport([g]);
  const merge = (p: ReturnType<typeof profile>, g: Guide, reserved?: (id: string) => boolean) =>
    mergeContent(p, file(g), makeId, reserved);

  test("a guide with a built-in plan's id gets a fresh one", () => {
    const g = { ...sampleTextGuide(), id: "main" };
    const merged = merge(profile(), g, (id) => id === "main");
    expect(merged.profile.guides.map((x) => x.id)).toEqual(["main-copy"]);
  });

  test("a copy's title stays within the limit", () => {
    const g = sampleTextGuide();
    const long = { ...g, title: "x".repeat(200) };
    const first = merge(profile(), long).profile;
    const merged = merge(first, { ...long, steps: [] });
    expect(merged.profile.guides[1].title).toHaveLength(200);
    expect(merged.profile.guides[1].title).toMatch(/ \(2\)$/);
  });

  test("adds new, skips identical, copies changed guides with the same id; each is followed, off", () => {
    const g = sampleTextGuide();
    const first = merge(profile(), g);
    expect(first.summary).toEqual({ added: 1, copied: 0, skipped: 0 });
    expect(first.profile.followed).toContainEqual({ kind: "guide", id: "route", on: false });
    const again = merge(first.profile, g);
    expect(again.summary).toEqual({ added: 0, copied: 0, skipped: 1 });
    const clash = merge(first.profile, { ...g, title: "Edited elsewhere" });
    expect(clash.summary).toEqual({ added: 0, copied: 1, skipped: 0 });
    expect(clash.profile.guides.map((x) => x.id)).toEqual(["route", "route-copy"]);
    // Its name is free, so it is kept; a copy of the same name is numbered, " (2)" first.
    expect(clash.profile.guides[1].title).toBe("Edited elsewhere");
    const same = merge(first.profile, { ...g, steps: [] });
    expect(same.profile.guides.map((x) => x.title)).toEqual([g.title, `${g.title} (2)`]);
  });

  test("a collection comes with its guides, pointing at their copies", () => {
    const g = sampleTextGuide();
    const first = merge(profile(), g).profile;
    const withCollection = contentFile({
      guides: [{ ...viewToGuide(g).guide, title: "Other" }],
      collections: [
        { id: "c", name: "Set", guideIds: ["route"], planIds: [], combine: { mode: "as-is" } },
      ],
    });
    const merged = mergeContent(first, withCollection, makeId);
    expect(merged.profile.collections).toEqual([
      { id: "c", name: "Set", guideIds: ["route-copy"], planIds: [], combine: { mode: "as-is" } },
    ]);
    expect(merged.profile.followed.at(-1)).toEqual({ kind: "collection", id: "c", on: false });
  });

  test("an id the profile uses for another kind of thing is not taken twice", () => {
    const g = sampleTextGuide();
    const p = {
      ...profile(),
      collections: [
        { id: g.id, name: "C", guideIds: [], planIds: [], combine: { mode: "as-is" as const } },
      ],
    };
    const merged = merge(p, g);
    expect(merged.profile.guides.map((x) => x.id)).toEqual(["route-copy"]);
    expect(merged.summary).toEqual({ added: 0, copied: 1, skipped: 0 });
  });

  test("timestamps alone don't make two copies differ", () => {
    const g = sampleTextGuide();
    const first = merge(profile(), g).profile;
    expect(merge(first, { ...g, updatedAt: 99 }).summary.skipped).toBe(1);
  });
});

describe("drawn maps", () => {
  const drawn = (over: Partial<DrawnMap> = {}): DrawnMap => ({
    id: "m1",
    name: "My palace",
    kind: "town",
    place: Object.keys(TOWN_MAPS)[0]!,
    map: { width: 100, height: 80, shapes: [], labels: [], pins: [] },
    ...over,
  });

  test("every map the app has drawn is a map the schema takes", () => {
    for (const [id, m] of [...Object.entries(TOWN_MAPS), ...Object.entries(GEORAMA_LAYOUTS)]) {
      const parsed = MapData.safeParse({ pins: [], ...m });
      expect(parsed.success, `${id}: ${JSON.stringify(parsed.error?.issues[0])}`).toBe(true);
    }
  });

  test("a content file of maps is imported; a clash is a copy numbered from (2)", () => {
    const file = contentFile({ maps: [drawn()] });
    const parsed = parseContentImport(JSON.stringify(file));
    expect(parsed.ok).toBe(true);
    const first = mergeContent(createProfile("P"), file, (id) => `${id}-copy`);
    expect(first.profile.maps.map((m) => m.id)).toEqual(["m1"]);
    expect(first.profile.followed.some((f) => f.kind !== "story" && f.id === "m1")).toBe(false);
    const again = mergeContent(first.profile, file, (id) => `${id}-copy`);
    expect(again.summary).toEqual({ added: 0, copied: 0, skipped: 1 });
    const changed = contentFile({ maps: [drawn({ map: { ...drawn().map, width: 120 } })] });
    const copy = mergeContent(first.profile, changed, (id) => `${id}-copy`);
    expect(copy.profile.maps.map((m) => [m.id, m.name])).toEqual([
      ["m1", "My palace"],
      ["m1-copy", "My palace (2)"],
    ]);
  });

  test("a map is exported with the maps it leads to, and imported they lead to each other", () => {
    const front = drawn({
      id: "m1",
      map: { ...drawn().map, doors: [{ id: "d1", at: [1, 2], to: { map: "m2", door: "d1" } }] },
    });
    const inside = drawn({
      id: "m2",
      name: "Inside",
      map: {
        ...drawn().map,
        shapes: [{ type: "ellipse", kind: "thing", cx: 5, cy: 5, rx: 2, ry: 2, to: { map: "m1" } }],
        doors: [{ id: "d1", at: [3, 4], to: { map: "world", atlas: true } }],
      },
    });
    const file = mapContent(
      {
        guides: [],
        plans: [],
        collections: [],
        maps: [front, inside, drawn({ id: "m3", name: "Other" })],
      },
      "m1",
    )!;
    expect(file.maps!.map((m) => m.id)).toEqual(["m1", "m2"]);
    // Imported where both ids are taken, they get new ids and lead to each other by them.
    const held = {
      ...createProfile("P"),
      maps: [drawn({ id: "m1", name: "Mine" }), drawn({ id: "m2", name: "Mine too" })],
    };
    const out = mergeContent(held, file, (id) => `${id}-new`).profile.maps;
    const m1 = out.find((m) => m.id === "m1-new")!;
    const m2 = out.find((m) => m.id === "m2-new")!;
    expect(m1.map.doors![0]!.to).toEqual({ map: "m2-new", door: "d1" });
    expect(m2.map.shapes[0]!.to).toEqual({ map: "m1-new" });
    expect(m2.map.doors![0]!.to).toEqual({ map: "world", atlas: true });
    expect(out.find((m) => m.id === "m1")!.name).toBe("Mine");
  });

  test("a map of a town the app doesn't have is refused", () => {
    const parsed = parseContentImport(
      JSON.stringify(contentFile({ maps: [drawn({ place: "nowhere" })] })),
    );
    expect(parsed).toMatchObject({
      ok: false,
      error: expect.stringContaining('unknown town "nowhere"'),
    });
  });
});
