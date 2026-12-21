// Profile/state schema (state version 4) and reading it back from storage and export files. Data
// saved by version 3 is migrated when read (`migrate/to-v4.ts`, the only place that knows it); data
// from anything else counts as unreadable (see `loadState`).
import * as z from "zod/mini";
import { BuildStartShape, orDuBeside } from "../guide/types";
import { AppId, Collection, DrawnMap, Followed, Guide, Plan } from "../content/schemas";
import { KEY_PREFIX } from "@/lib/app/names";
import { AbilityId, Stat, Stats } from "@/lib/weapons/schemas";
import { ItemSet } from "@/lib/planner/inputs/item-sets";
import { Variant } from "@/lib/planner/variants";
import { renamedTicks } from "@/lib/gamedata/checklist/ticks";

export const STORAGE_KEY = `${KEY_PREFIX}state`;
export const STATE_VERSION = 4;

export const DashboardView = z.enum(["chapter", "overview", "byGuide"]);
export type DashboardView = z.infer<typeof DashboardView>;

const ViewSettings = z.object({
  hideDone: z.boolean(),
  hidePostgame: z.boolean(),
  /** Leave out floors with nothing to tick but their medals (added later: missing reads as off). */
  hideMedalOnly: z._default(z.boolean(), false),
  /**
   * Leave out of the missables still open those lost only by finishing the story, open until the end
   * of chapter 7 (`lostAtEnd`; added later: missing reads as on).
   */
  hideLateMissables: z._default(z.boolean(), true),
  /** Show section facts (enemies, totals, medals) inside steps. */
  showFacts: z.boolean(),
});

/** The planner's last inputs, remembered per profile. */
const PlannerInputsShape = z.object({
  targetId: z.string(),
  /** No longer asked (the old planner's objective outside the story): kept so saved data reads. */
  objective: z.optional(z.enum(["abs", "gilda", "steps"])),
  maxChapter: z.int().check(z.minimum(1), z.maximum(8)),
  /** No longer asked (a gilda budget): kept so saved data reads. */
  budget: z.optional(z.string()),
  abilities: z.array(AbilityId),
  /** Which sets of bought items the planner may use (see ItemSet; missing: the variant's own). */
  itemSets: z.optional(z.array(ItemSet)),
  /** The kind of plan: following the story (missing) or Gilda max. */
  variant: z.optional(Variant),
  /** No longer asked (the old planner's search time, story switch, ability source, level): kept so saved data reads. */
  solveTime: z.optional(z.enum(["quick", "thorough", "best", "excellent"])),
  /** No longer asked (the old planner's switch between the story and a free build): kept so saved data reads. */
  story: z.optional(z.boolean()),
  /** Donny is recruited late, so his coins may be bought, to chapter 4 (the planner's `recruitLate`; missing: no). */
  recruitLate: z.optional(z.boolean()),
  /** Following the story, the chapter the plan starts in (not set: from the beginning). */
  fromChapter: z.optional(z.int().check(z.minimum(1), z.maximum(8))),
  /** Following the story, gilda held at the start beyond what the story pays (the planner's `startGilda`; missing: none). */
  startGilda: z.optional(z.int().check(z.minimum(0))),
  /** Where the abilities come from: side weapons' spheres first, or whichever is cheaper (see the planner's AbilitySource). */
  abilitySource: z.optional(z.enum(["spheres", "cheapest"])),
  /** Whether the start weapon is chosen by the planner (the line's first weapon) or set by hand. */
  customStart: z.boolean(),
  /**
   * Minimum stats, durability included, and level required for the finished weapon; the UI
   * prefills the target's max stats.
   */
  endStats: Stats,
  endLevel: z.optional(z.int().check(z.minimum(0), z.maximum(99))),
  /** Start weapon and specs (also holds the support-character bonus). */
  start: orDuBeside(z.omit(BuildStartShape, { acquire: true })),
});

type PlannerInputsShape = z.infer<typeof PlannerInputsShape>;

/**
 * The planner's last inputs, or as saved before durability was one of the stats (2026-12-11), with
 * `endDu` beside `endStats`: read with it moved in (missing: none). To be removed with the reading of
 * old build starts (`orDuBeside`, issue #35).
 */
const PlannerInputs = z.union([
  PlannerInputsShape,
  z.pipe(
    z.extend(PlannerInputsShape, {
      endStats: z.omit(Stats, { du: true }),
      endDu: z.optional(Stat),
    }),
    z.transform(({ endDu, endStats, ...rest }): PlannerInputsShape => ({
      ...rest,
      endStats: { ...endStats, du: endDu ?? 0 },
    })),
  ),
]);
export type PlannerInputs = z.infer<typeof PlannerInputs>;

/** Steve's build on the Ridepod page: a part per slot, the Shield Kits and the core Steve has. */
const RidepodBuildInputs = z.object({
  arm: z.string(),
  body: z.string(),
  legs: z.string(),
  pack: z.string(),
  kits: z.int().check(z.minimum(0), z.maximum(99)),
  core: z.string(),
});
export type RidepodBuildInputs = z.infer<typeof RidepodBuildInputs>;

/** A monster badge's progress: its level and the forms it has evolved into, in order. */
const BadgeProgress = z.object({
  level: z.int().check(z.minimum(1), z.maximum(99)),
  forms: z.array(z.string()),
});
export type BadgeProgress = z.infer<typeof BadgeProgress>;

/** A fishing rod's stats, by the game data's stat id (flight, strength, resilience, grip, luck). */
const RodStats = z.record(z.string(), z.int().check(z.minimum(0), z.maximum(99)));
export type RodStats = z.infer<typeof RodStats>;
export const ROD_KINDS = ["bait", "lure"] as const;
export type RodKind = (typeof ROD_KINDS)[number];

/** One fish caught, as the catch screen shows it, with the rod it was caught on. */
const FishCatch = z.object({
  id: z.string(),
  /** When it was logged (ms since the epoch). */
  at: z.number(),
  fishId: z.string(),
  centimeters: z.number().check(z.positive()),
  fp: z.int().check(z.minimum(0)),
  rod: z.enum(ROD_KINDS),
  /** The bait or lure on the hook. */
  tackleId: z.optional(z.string()),
  /** The spot's key (`spotKey` in lib/minigames/fishing.ts). */
  spot: z.optional(z.string()),
  /** The rod's stats when it was caught. */
  stats: RodStats,
  notes: z.optional(z.string()),
});
export type FishCatch = z.infer<typeof FishCatch>;

/** The player's rods and their catch log. A catch that doesn't parse is dropped, the rest kept. */
const FishingProgress = z.object({
  rods: z.catch(z.object({ bait: z.optional(RodStats), lure: z.optional(RodStats) }), {}),
  catches: z.catch(
    z.pipe(
      z.array(z.catch(z.optional(FishCatch), undefined)),
      z.transform((c) => c.filter((x): x is FishCatch => x !== undefined)),
    ),
    [],
  ),
});
export type FishingProgress = z.infer<typeof FishingProgress>;

/** One thing the player wants to make; the shopping list is derived from these (see `src/lib/shopping/list.ts`). */
const ShoppingGoal = z.discriminatedUnion("kind", [
  z.object({
    id: z.string(),
    kind: z.enum(["item", "invention", "georama"]),
    name: z.string(),
    qty: z.int().check(z.minimum(1)),
  }),
  z.object({
    id: z.string(),
    kind: z.literal("build"),
    /** Build goals follow their plan: steps are resolved from the plan every time. */
    planId: z.string(),
    stepIds: z.array(z.string()).check(z.minLength(1)),
  }),
]);
export type ShoppingGoal = z.infer<typeof ShoppingGoal>;

/** One shopping list per profile (shaped so it can later move into a `lists[]` array). */
export const Shopping = z.object({
  goals: z.array(ShoppingGoal),
  /** Items already carried, per item name; shared by every goal. */
  have: z.record(z.string(), z.int().check(z.minimum(0))),
  /** Components that are inventions themselves and should be invented instead of bought. */
  invent: z.array(z.string()),
  group: z.enum(["stops", "az"]),
});
export type Shopping = z.infer<typeof Shopping>;
export const emptyShopping = (): Shopping => ({ goals: [], have: {}, invent: [], group: "stops" });

export const Profile = z.object({
  id: z.string(),
  name: z.string().check(z.minLength(1)),
  createdAt: z.number(),
  /**
   * Ticks: data item and medal ids (shared by everything that shows the thing), `n:<guide>:<note>`
   * for a guide's notes and `p:<plan>:<step>[:<note>|:synth-…]` for a plan's steps. Ids renamed in
   * the game data since they were stored are moved to their new ids when read.
   */
  checks: z.pipe(z.record(z.string(), z.literal(true)), z.transform(renamedTicks)),
  view: ViewSettings,
  /** The player's own guides (notes on the story). */
  guides: z.array(Guide),
  /** The player's own plans: made, started from a built-in one or imported. */
  plans: z.array(Plan),
  /** Guides and plans followed together. */
  collections: z.array(Collection),
  /** The maps the player has drawn (none in a profile saved before there were any). */
  maps: z._default(z.array(DrawnMap), []),
  /**
   * What the player follows, in the order it is listed and shown in, each switched on or off: the
   * story, guides and plans of their own that are in no collection, and collections.
   */
  followed: z.array(Followed),
  /** Remembered planner inputs are only a convenience: inputs that don't parse are dropped. */
  planner: z.catch(z.optional(PlannerInputs), undefined),
  /**
   * Steve's build is only a convenience too: one that doesn't parse is dropped. Part and core ids
   * the game data no longer has fall back to Steve's starting parts when shown.
   */
  ridepod: z.catch(z.optional(RidepodBuildInputs), undefined),
  /**
   * Monster badges' levels and evolutions, by class id; a class that doesn't parse is dropped. Owning
   * a badge and mastering its class are ticks (`badge:`, `mastered:`), set along with these.
   */
  monsters: z.catch(
    z.optional(
      z.pipe(
        z.record(z.string(), z.catch(z.optional(BadgeProgress), undefined)),
        z.transform(
          (r) =>
            Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)) as Record<
              string,
              BadgeProgress
            >,
        ),
      ),
    ),
    undefined,
  ),
  /** The fishing page's rods and catch log (added later: missing reads as none). */
  fishing: z.catch(z.optional(FishingProgress), undefined),
  dashboard: z.object({
    view: DashboardView,
    /** Chapter shown by the Tracking page ("1"…"8"); null follows progress. */
    currentChapter: z.nullable(z.string()),
    /** The home page's "Getting started" is hidden (added later: missing reads as shown). */
    hideSetup: z._default(z.boolean(), false),
  }),
  shopping: Shopping,
});
export type Profile = z.infer<typeof Profile>;

export const AppState = z.object({
  version: z.literal(STATE_VERSION),
  activeProfile: z.string(),
  profiles: z.record(z.string(), Profile),
});
export type AppState = z.infer<typeof AppState>;

/** The letters on a profile's avatar: the first of its name's first two words. */
export const initialsOf = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase() || "?";

export function createProfile(name: string, now = Date.now()): Profile {
  return {
    id:
      globalThis.crypto?.randomUUID?.() ??
      `p${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    name,
    createdAt: now,
    checks: {},
    view: {
      hideDone: false,
      hidePostgame: false,
      hideMedalOnly: false,
      hideLateMissables: true,
      showFacts: true,
    },
    guides: [],
    plans: [],
    collections: [],
    maps: [],
    followed: [{ kind: "story", on: true }],
    dashboard: { view: "chapter", currentChapter: null, hideSetup: false },
    shopping: emptyShopping(),
  };
}

const sorted = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(sorted)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([, x]) => x !== undefined)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, x]) => [k, sorted(x)]),
        )
      : v;

/** A profile nothing has been done with: as `createProfile` makes it, whatever its name and age. */
export function isUntouched(p: Profile): boolean {
  const bare = ({ id: _id, name: _name, createdAt: _at, ...rest }: Profile) =>
    JSON.stringify(sorted(rest));
  return bare(p) === bare(createProfile(p.name));
}

export type ViewSettings = z.infer<typeof ViewSettings>;

export const initialState = (): AppState => {
  const p = createProfile("Playthrough 1");
  return { version: STATE_VERSION, activeProfile: p.id, profiles: { [p.id]: p } };
};

/**
 * The profile file: profiles with their progress. Each profile holds a content file's guides, plans
 * and collections, and the rest of its state on top.
 */
export const ExportFile = z.object({
  app: AppId,
  kind: z.optional(z.literal("profile")),
  version: z.literal(STATE_VERSION),
  profiles: z.array(Profile).check(z.minLength(1)),
});
export type ExportFile = z.infer<typeof ExportFile>;

/** Merge imported profiles into state. Same-id profiles are replaced; others added. */
export function importProfiles(state: AppState, file: ExportFile): AppState {
  const profiles = { ...state.profiles };
  for (const p of file.profiles) profiles[p.id] = p;
  return { ...state, profiles, activeProfile: file.profiles[0].id };
}

/** Adds the file's profiles next to the existing ones (new ids), never replacing anything. */
export function importProfilesAsCopies(
  state: AppState,
  file: ExportFile,
  makeId: () => string,
  copyName: (name: string) => string,
): AppState {
  const profiles = { ...state.profiles };
  let first: string | undefined;
  for (const p of file.profiles) {
    const clash = !!profiles[p.id];
    const id = clash ? makeId() : p.id;
    profiles[id] = { ...p, id, name: clash ? copyName(p.name) : p.name };
    first ??= id;
  }
  return { ...state, profiles, activeProfile: first ?? state.activeProfile };
}
