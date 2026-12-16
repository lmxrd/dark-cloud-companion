/**
 * The Places list in story order and a town's tickable parts (its pickups, or its Georama goals,
 * residents and parts), made at build time from the whole database and handed to islands as
 * props, so that the islands load no game data of their own.
 */
import { tick } from "@/lib/gamedata/checklist/ticks";
import { medalItems, sections as checklistSections } from "@/lib/gamedata/checklist/data";
import type { GeoramaGoal, Town } from "@/lib/gamedata/types";
import {
  byId,
  collectables,
  core,
  fishInTown,
  georama,
  geostoneFloorsOf,
  names,
  peopleOfTown,
  photosInTown,
  pickupsInTown,
  shops,
  shopsInTown,
} from "./data";
import { dbHref, dbListHref, sectionHref } from "./routes";
import type { Point } from "@/lib/maps/shapes";
import { pickupPin, type PinKind, type TownMap } from "./maps/shapes";
import { TOWN_MAPS } from "./maps/town-maps";

/** A link to a page of the Compendium. */
export type Link = { name: string; href: string };

const sectionLink = (id: string): Link | undefined => {
  const s = byId.section.get(id);
  return s ? { name: s.title, href: sectionHref(s) } : undefined;
};

// ─── Places by area ───────────────────────────────────────────────────────────────────────────────

/**
 * A place as the Places list shows it. Its progress is `groups`: each group a thing done when all
 * its ticks are (a Georama task is its goals; a pickup or a medal is one tick).
 */
export type PlaceItem = {
  kind: "town" | "georama" | "future" | "dungeon";
  id: string;
  name: string;
  href: string;
  /** The chapter it opens in. */
  chapter: number;
  /** What the progress counts. */
  unit: "goals" | "pickups" | "photos" | "medals";
  groups: string[][];
  shops?: number;
  floors?: { name: string; href: string; boss: boolean }[];
};
/** An area: a town of the present, its dungeons and its future, named after the town. */
export type PlacesArea = { id: string; name: string; chapter: number; places: PlaceItem[] };

/** Each Georama task's ticks: its goals, but those that follow from another task, or the task's own. */
export function taskTicks(task: (typeof collectables.georamaTasks)[number]): string[] {
  const goals = task.goals.filter((g) => g.type !== "task-completed");
  return goals.length ? goals.map((g) => tick.georamaGoal(g.id)) : [tick.georamaTask(task.id)];
}

/** The chapter a town is first there: its dungeon's, its Georama's, or its first pickup's. */
function townChapter(tw: Town): number {
  const n = [
    ...core.dungeons.filter((d) => d.townId === tw.id).map((d) => d.chapterNumber),
    tw.georamaSectionId ? byId.section.get(tw.georamaSectionId)?.chapterNumber : undefined,
    ...(pickupsInTown.get(tw.id) ?? []).map((p) => p.chapterNumber),
    ...(photosInTown.get(tw.id) ?? []).map((p) => p.chapterNumber),
  ].filter((x): x is number => x != null);
  return n.length ? Math.min(...n) : 1;
}

function townItem(tw: Town): PlaceItem {
  const tasks = collectables.georamaTasks.filter((x) => x.townId === tw.id);
  const pickups = pickupsInTown.get(tw.id) ?? [];
  const photos = photosInTown.get(tw.id) ?? [];
  const georamaTown = !!tw.hasGeorama && tasks.length > 0;
  // A town is ticked by its Georama, or else its pickups, or else (Kazarov Stonehenge) its photos.
  const byPhotos = !georamaTown && !pickups.length && photos.length > 0;
  return {
    kind: tw.era === "future" ? "future" : georamaTown ? "georama" : "town",
    id: tw.id,
    name: tw.name,
    href: dbHref("town", tw.id),
    chapter: townChapter(tw),
    unit: georamaTown ? "goals" : byPhotos ? "photos" : "pickups",
    groups: georamaTown
      ? tasks.map(taskTicks)
      : byPhotos
        ? photos.map((p) => [tick.photo(p.id)])
        : pickups.map((p) => [tick.pickup(p.id)]),
    shops: shops.shops.filter((s) => s.townId === tw.id).length,
  };
}

function dungeonItem(d: (typeof core.dungeons)[number]): PlaceItem {
  const floors = checklistSections.filter((s) => s.dungeonId === d.id);
  return {
    kind: "dungeon",
    id: d.id,
    name: d.name,
    href: dbHref("dungeon", d.id),
    chapter: d.chapterNumber,
    unit: "medals",
    groups: floors.flatMap((s) => medalItems(s).map((m) => [m.id])),
    floors: floors.map((s) => ({
      name: s.title,
      href: sectionHref({ id: s.id, type: s.kind, chapterNumber: Number(s.chapterId) }),
      boss: s.kind === "boss",
    })),
  };
}

/**
 * The areas in the order the story reaches them: each town of the present, then its dungeons by
 * chapter, then its future. A dungeon of no town belongs to the town of its name (Moon Flower Palace).
 */
export function placesByArea(): PlacesArea[] {
  return core.towns
    .filter((tw) => tw.era === "present")
    .map((tw) => {
      const dungeons = core.dungeons
        .filter((d) => d.townId === tw.id || (!d.townId && d.name === tw.name))
        .sort((a, b) => a.chapterNumber - b.chapterNumber);
      const futures = core.towns.filter((x) => x.presentTownId === tw.id);
      const places = [townItem(tw), ...dungeons.map(dungeonItem), ...futures.map(townItem)];
      return { id: tw.id, name: tw.name, chapter: places[0].chapter, places };
    })
    .sort((a, b) => a.chapter - b.chapter);
}

// ─── a town's pickups ─────────────────────────────────────────────────────────────────────────────

export type TownPickup = {
  tick: string;
  item: Link;
  quantity: number;
  chapter: number;
  where?: string;
  missable: boolean;
  /** The Georama task of the present town that opens the spot. */
  after?: string;
  /** Its spot on the town's map, and the level of the map it is on. */
  pin?: [number, number];
  level?: string;
};

/** A town's map without its pins (those go with the pickups), if it has one. */
export function townMap(townId: string): Omit<TownMap, "pins"> | undefined {
  const map = TOWN_MAPS[townId];
  if (!map) return undefined;
  const { pins: _, ...rest } = map;
  return rest;
}

export function townPickups(townId: string): TownPickup[] {
  const tasks = new Map(collectables.georamaTasks.map((x) => [x.id, x.name]));
  const map = TOWN_MAPS[townId];
  return (pickupsInTown.get(townId) ?? []).map((p) => ({
    tick: tick.pickup(p.id),
    item: { name: names.items[p.itemId], href: dbHref("item", p.itemId) },
    quantity: p.quantity,
    chapter: p.chapterNumber,
    ...(p.notes?.length ? { where: p.notes.join(" · ") } : {}),
    missable: !!p.missable,
    ...(p.afterGeoramaTaskId ? { after: tasks.get(p.afterGeoramaTaskId) } : {}),
    ...pinFields(map && pickupPin(map, p.id)),
  }));
}

const pinFields = (pin: TownMap["pins"][number] | undefined) =>
  pin ? { pin: pin.at, ...(pin.level ? { level: pin.level } : {}) } : {};

// ─── the things a town's map can pin ──────────────────────────────────────────────────────────────

/** A thing of a town that its map can pin: a pickup numbered as on the town's page. */
export type PinThing = Link & {
  kind: PinKind;
  id: string | number;
  n?: number;
  missable?: boolean;
};

/** Everything in a town that its map can pin, by kind, in the order the town's page lists them. */
export function townPinThings(townId: string): PinThing[] {
  const pickups = (pickupsInTown.get(townId) ?? []).map((p, i): PinThing => ({
    kind: "pickup",
    id: p.id,
    n: i + 1,
    name:
      (p.quantity > 1 ? `${p.quantity}× ` : "") +
      names.items[p.itemId] +
      (p.notes?.length ? ` (${p.notes.join(" · ")})` : ""),
    href: dbHref("item", p.itemId),
    ...(p.missable ? { missable: true } : {}),
  }));
  const recruited = new Set(
    collectables.recruits.filter((r) => r.townId === townId).map((r) => r.npcId),
  );
  const people = [
    ...new Set([...(peopleOfTown.get(townId) ?? []).map((n) => n.id), ...recruited]),
  ].map((id): PinThing => ({
    kind: "person",
    id,
    name: names.npcs[id] ?? id,
    href: dbHref("npc", id),
  }));
  const photos = (photosInTown.get(townId) ?? []).map((p): PinThing => ({
    kind: "photo",
    id: p.id,
    name: p.name,
    href: dbHref("photo", p.id),
  }));
  const spots = new Map<string, string[]>();
  for (const f of fishInTown.get(townId) ?? [])
    for (const h of f.habitats)
      if (h.townId === townId) {
        const spot = h.spot ?? "";
        spots.set(spot, [...(spots.get(spot) ?? []), f.name]);
      }
  const fishing = [...spots].map(([spot, fish]): PinThing => ({
    kind: "fishing",
    id: spot,
    name: `${spot || names.towns[townId]}: ${fish.join(", ")}`,
    href: dbListHref("fishing"),
  }));
  const shopsHere = (shopsInTown.get(townId) ?? []).map((s): PinThing => ({
    kind: "shop",
    id: s.id,
    name: s.name,
    href: dbHref("shop", s.id),
  }));
  return [...pickups, ...people, ...photos, ...fishing, ...shopsHere];
}

/** A pin of a town's map that is not a pickup's (those go with the pickups), named and linked. */
export type PlacePin = Link & {
  kind: Exclude<PinKind, "pickup">;
  /** What it is the pin of, by its id (a fishing spot's name). */
  id: string | number;
  at: Point;
  level?: string;
};

/** The pins of a town's map but its pickups'. */
export function townMapPins(
  townId: string,
  map: Pick<TownMap, "pins"> | undefined = TOWN_MAPS[townId],
): PlacePin[] {
  if (!map) return [];
  const things = townPinThings(townId);
  return map.pins.flatMap((pin) => {
    if (pin.kind === "pickup") return [];
    const thing = things.find((x) => x.kind === pin.kind && x.id === pin.id);
    return thing
      ? [
          {
            kind: pin.kind,
            id: pin.id,
            at: pin.at,
            name: thing.name,
            href: thing.href,
            ...(pin.level ? { level: pin.level } : {}),
          },
        ]
      : [];
  });
}

/** A thing a town's map draws as a shape of its own: one of the Georama parts the town can build. */
export type ShapeThing = Link & { kind: "georama"; id: string; category?: string | null };

/** The things a town's map draws as shapes of their own, in the database's order. */
export function townShapeThings(townId: string): ShapeThing[] {
  return georama.townParts
    .filter((p) => p.townId === townId)
    .flatMap((p) => {
      const part = georama.parts.find((x) => x.id === p.georamaPartId);
      return part
        ? [
            {
              kind: "georama" as const,
              id: part.id,
              name: part.name,
              category: part.category,
              href: dbHref("georamaPart", part.id),
            },
          ]
        : [];
    });
}

/** The name and page of what each linked shape of a map stands for, by `kind:id`. */
export function townShapeLinks(
  townId: string,
  map?: Pick<TownMap, "shapes">,
): Record<string, Link> {
  const things = townShapeThings(townId);
  return Object.fromEntries(
    (map?.shapes ?? []).flatMap((s) => {
      const t = s.link && things.find((x) => x.kind === s.link!.kind && x.id === s.link!.id);
      return t ? [[`${t.kind}:${t.id}`, { name: t.name, href: t.href }]] : [];
    }),
  );
}

// ─── a Georama town ───────────────────────────────────────────────────────────────────────────────

export type TownGoal = {
  tick: string;
  name: string;
  part?: Link & { polyns?: number };
  npc?: Link;
  /** For a goal that another task must be done for: that task's id. */
  task?: number;
};
export type TownTask = {
  id: number;
  name: string;
  percent: number;
  ticks: string[];
  goals: TownGoal[];
  /** The tasks it waits for. */
  needs: number[];
  /** Where in the story it is told of. */
  told?: Link;
  /** What it opens in the town's future: how many pickups there wait for it. */
  opens: number;
};
/** A housing wish: its kind and its part, colour, number or words. */
export type Wish = {
  type: "near-part" | "in-part" | "not-in-part" | "roof-color" | "minimum-stories" | "other";
  value: string;
};
export type Resident = Link & { id: string; wishes: Wish[]; goal?: { tick: string; name: string } };
export type PartNeed = Link & { quantity: number; from: Link[] };
export type GeoramaTown = {
  tasks: TownTask[];
  residents: Resident[];
  parts: PartNeed[];
  allParts: number;
  rewards: Link[];
  future?: Link & { open: number; total: number };
};

export function georamaTown(tw: Town): GeoramaTown | undefined {
  const tasks = collectables.georamaTasks.filter((x) => x.townId === tw.id);
  if (!tw.hasGeorama || !tasks.length) return undefined;
  const future = core.towns.find((x) => x.presentTownId === tw.id);
  const futurePickups = future ? (pickupsInTown.get(future.id) ?? []) : [];
  const parts = new Map<string, PartNeed>();
  const goal = (g: GeoramaGoal): TownGoal => {
    if (g.type === "parts-placed" && g.georamaPartId) {
      const need = parts.get(g.georamaPartId) ?? {
        name: names.georamaParts[g.georamaPartId],
        href: dbHref("georamaPart", g.georamaPartId),
        quantity: 0,
        from: (geostoneFloorsOf.get(g.georamaPartId) ?? []).flatMap((id) => sectionLink(id) ?? []),
      };
      need.quantity += g.quantity ?? 1;
      parts.set(g.georamaPartId, need);
    }
    const part = g.georamaPartId ? georama.parts.find((p) => p.id === g.georamaPartId) : undefined;
    return {
      tick: tick.georamaGoal(g.id),
      name: g.name,
      ...(part
        ? {
            part: {
              name: part.name,
              href: dbHref("georamaPart", part.id),
              ...(part.polynCost != null ? { polyns: part.polynCost } : {}),
            },
          }
        : {}),
      ...(g.npcId ? { npc: { name: names.npcs[g.npcId], href: dbHref("npc", g.npcId) } } : {}),
      ...(g.type === "task-completed" && g.requiredTaskId ? { task: g.requiredTaskId } : {}),
    };
  };
  const townTasks: TownTask[] = tasks.map((x) => {
    const told = x.revealedSectionId ? sectionLink(x.revealedSectionId) : undefined;
    return {
      id: x.id,
      name: x.name,
      percent: x.percent,
      ticks: taskTicks(x),
      goals: x.goals.map(goal),
      needs: x.goals.flatMap((g) =>
        g.type === "task-completed" && g.requiredTaskId ? [g.requiredTaskId] : [],
      ),
      ...(told ? { told } : {}),
      opens: futurePickups.filter((p) => p.afterGeoramaTaskId === x.id).length,
    };
  });
  const residentGoals = tasks.flatMap((x) => x.goals).filter((g) => g.type === "npc-resides");
  const residents: Resident[] = (peopleOfTown.get(tw.id) ?? []).map((n) => {
    const g = residentGoals.find((x) => x.npcId === n.id);
    return {
      id: n.id,
      name: n.name,
      href: dbHref("npc", n.id),
      wishes: georama.housingRequirements
        .filter((r) => r.npcId === n.id)
        .map((r) => ({
          type: r.type as Wish["type"],
          value:
            (r.georamaPartId && names.georamaParts[r.georamaPartId]) ||
            r.color ||
            (r.quantity != null ? String(r.quantity) : "") ||
            r.text ||
            "",
        })),
      ...(g ? { goal: { tick: tick.georamaGoal(g.id), name: g.name } } : {}),
    };
  });
  return {
    tasks: townTasks,
    residents,
    parts: [...parts.values()],
    allParts: georama.townParts.filter((x) => x.townId === tw.id).length,
    rewards: georama.townRewards
      .filter((r) => r.townId === tw.id)
      .map((r) => {
        const id = r.itemId ?? r.weaponId ?? r.ridepodPartId ?? "";
        const kind = r.itemId ? "item" : r.weaponId ? "weapon" : "ridepodPart";
        const name = names.items[id] ?? names.weapons[id] ?? names.ridepodParts[id] ?? id;
        return { name: r.quantity > 1 ? `${name} ×${r.quantity}` : name, href: dbHref(kind, id) };
      }),
    ...(future
      ? {
          future: {
            name: future.name,
            href: dbHref("town", future.id),
            open: futurePickups.filter((p) => !p.afterGeoramaTaskId).length,
            total: futurePickups.length,
          },
        }
      : {}),
  };
}
