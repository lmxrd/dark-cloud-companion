// Profile/state schema (state version 3) and reading it back from storage and export files. Only
// the current version is read: data from anything else counts as unreadable (see `loadState`).
import * as z from "zod/mini";
import { BuildStartShape, Guide, MAIN_GUIDE_ID, orDuBeside } from "../guide/types";
import { AbilityId, Stat, Stats } from "@/lib/weapons/schemas";
import { ItemSet } from "@/lib/planner/inputs/item-sets";
import { Variant } from "@/lib/planner/variants";
import { renamedTicks } from "@/lib/gamedata/checklist/ticks";

export const STORAGE_KEY = "dcc:state";
export const STATE_VERSION = 3;

export const DashboardView = z.enum(["chapter", "overview", "byGuide"]);
export type DashboardView = z.infer<typeof DashboardView>;

const ViewSettings = z.object({
  hideDone: z.boolean(),
  hidePostgame: z.boolean(),
  /** Leave out floors with nothing to tick but their medals (added later: missing reads as off). */
  hideMedalOnly: z._default(z.boolean(), false),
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
  /** Following the story, the chapter the plan starts in (not set: from the beginning). */
  fromChapter: z.optional(z.int().check(z.minimum(1), z.maximum(8))),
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
    /** Build goals follow their guide: steps are resolved from the guide every time. */
    guideId: z.string(),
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
   * Ticks: data item ids, medal ids, and `g:<guide>:<step>[:<entry>]` for steps and text entries.
   * Ids renamed in the game data since they were stored are moved to their new ids when read.
   */
  checks: z.pipe(z.record(z.string(), z.literal(true)), z.transform(renamedTicks)),
  view: ViewSettings,
  /** Guides switched on (built-in ids and the ids of the user's own guides). */
  activeGuides: z.array(z.string()),
  /**
   * The user's own guides, including hand-made, pinned and imported ones, in the order they are
   * listed and shown on the dashboard in (see guide/view/order.ts).
   */
  guides: z.array(Guide),
  /**
   * The guides listed before the main walkthrough, by id (left out: the walkthrough is first).
   * Only a place in a list: a value that doesn't parse is dropped.
   */
  walkthroughAfter: z.catch(z.optional(z.array(z.string())), undefined),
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
      showFacts: true,
    },
    activeGuides: [MAIN_GUIDE_ID],
    guides: [],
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

/**
 * Why stored data could not be used as is: none of it could be read (`corrupt`), only some of the
 * profiles could (`partial`), or it is from a newer version of the app (`newer`).
 */
type LoadProblem = "corrupt" | "partial" | "newer";

interface LoadResult {
  state: AppState;
  /** Set when the stored data was not used; the caller must not lose it. */
  problem?: LoadProblem;
}

/** The active profile must exist; fall back to the first profile instead of discarding everything. */
function withActiveProfile(s: AppState): AppState | null {
  if (s.profiles[s.activeProfile]) return s;
  const first = Object.keys(s.profiles)[0];
  return first ? { ...s, activeProfile: first } : null;
}

/**
 * Reads stored state. Unreadable data and data from a newer version of the app come back as a fresh
 * state plus a `problem`, so the caller can keep the original (back it up, or not write over it).
 */
export function loadState(raw: string | null): LoadResult {
  const fresh = () => initialState();
  if (!raw) return { state: fresh() };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { state: fresh(), problem: "corrupt" };
  }
  const version =
    data && typeof data === "object" && "version" in data
      ? (data as { version: unknown }).version
      : undefined;
  if (typeof version === "number" && version > STATE_VERSION)
    return { state: fresh(), problem: "newer" };
  const parsed = AppState.safeParse(data);
  if (parsed.success) {
    const s = withActiveProfile(parsed.data);
    return s ? { state: s } : { state: fresh() };
  }
  // One profile that doesn't parse must not cost the others: keep every one that does.
  const salvaged = salvageProfiles(data);
  return salvaged
    ? { state: salvaged, problem: "partial" }
    : { state: fresh(), problem: "corrupt" };
}

/** The current-version profiles of `data` that parse on their own, or null when there are none. */
function salvageProfiles(data: unknown): AppState | null {
  const d = data as { version?: unknown; activeProfile?: unknown; profiles?: unknown };
  if (d?.version !== STATE_VERSION || !d.profiles || typeof d.profiles !== "object") return null;
  const profiles: Record<string, Profile> = {};
  for (const [id, p] of Object.entries(d.profiles)) {
    const parsed = Profile.safeParse(p);
    if (parsed.success) profiles[id] = parsed.data;
  }
  return withActiveProfile({
    version: STATE_VERSION,
    activeProfile: typeof d.activeProfile === "string" ? d.activeProfile : "",
    profiles,
  });
}

/** Stored state, or a fresh one when it can't be used (see `loadState` for the reason). */
export const parseState = (raw: string | null): AppState => loadState(raw).state;

export type ViewSettings = z.infer<typeof ViewSettings>;

export const initialState = (): AppState => {
  const p = createProfile("Playthrough 1");
  return { version: STATE_VERSION, activeProfile: p.id, profiles: { [p.id]: p } };
};

/** Export file wrapper (profiles including their progress). */
const ExportFile = z.object({
  app: z.literal("dark-chronicle-companion"),
  version: z.literal(STATE_VERSION),
  profiles: z.array(Profile).check(z.minLength(1)),
});
export type ExportFile = z.infer<typeof ExportFile>;

/** Reads a profile export, or null when it isn't one of the current version. */
export function parseProfileExport(data: unknown): ExportFile | null {
  const parsed = ExportFile.safeParse(data);
  return parsed.success ? parsed.data : null;
}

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
