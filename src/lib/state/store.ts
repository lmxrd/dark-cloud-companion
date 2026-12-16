import { atom, computed } from "nanostores";
import { mergeContent, renameIds, type ContentFile, type MergeSummary } from "./content/file";
import { adoptPlans, foreignGuideIds } from "../guide/compat/adopt";
import { freeTitle, newGuideId } from "../guide/edit/ops";
import { MAIN_GUIDE_ID, type Guide as View } from "../guide/types";
import type { Collection, DrawnMap, Followed, Plan } from "../content/schemas";
import { isWorkStep, viewToPlan } from "../content/plan-view";
import { viewToGuide } from "../content/guide-view";
import { followedOf, ownRows, ownViews } from "../content/own";
import { addGoal, type GoalInput } from "../shopping/goals";
import { loadState } from "./load";
import { APP_ID } from "../app/names";
import { readProfileFile } from "./profile-file";
import { migrateState } from "./migrate/to-v4";
import type { AppStateV3, GuideV3, ProfileV3 } from "./migrate/v3";
import {
  STATE_VERSION,
  STORAGE_KEY,
  createProfile,
  emptyShopping,
  importProfiles,
  importProfilesAsCopies,
  isUntouched,
  initialState,
  AppState,
  type ExportFile,
  type PlannerInputs,
  type RidepodBuildInputs,
  type BadgeProgress,
  type FishCatch,
  type FishingProgress,
  type RodKind,
  type RodStats,
  type Profile,
  type Shopping,
  type ViewSettings,
} from "./profiles";

/**
 * The state every island renders on the server and during hydration: a fresh default profile. The
 * client swaps in the stored state right after hydrating (see `useAppState` and friends), so the first
 * client render always matches the server HTML.
 */
export const SERVER_STATE: AppState = initialState();

export const $state = atom<AppState>(SERVER_STATE);
/** False until localStorage has been read on the client (avoid hydration flashes). */
export const $ready = atom(false);

export const $profile = computed($state, (s) => s.profiles[s.activeProfile]);
export const $checks = computed($profile, (p) => p.checks);

/** Something is wrong with what is stored in this browser; the app shows a banner for it. */
type StorageProblem =
  /**
   * Stored data (`partial`: some of its profiles) couldn't be read. It is kept as a backup in this
   * browser (`backupKey`); when even that failed, it is kept in place and nothing is saved over it.
   */
  | { kind: "corrupt" | "partial"; backupKey: string | null }
  | { kind: "newer" }
  | { kind: "save-failed" };
export const $storageProblem = atom<StorageProblem | null>(null);

/**
 * False when the stored data is from a newer version of the app, or couldn't be read and couldn't be
 * backed up either: never write over it.
 */
let writable = true;
/** Stored data that couldn't be read, kept here too so it can be downloaded without a backup. */
let unreadable: string | null = null;

/**
 * True while this tab takes over what another tab stored. That state is already in storage:
 * writing it back would put it over anything the other tab has saved since.
 */
let receiving = false;

function persist(s: AppState) {
  if (!writable || receiving) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    if ($storageProblem.get()?.kind === "save-failed") $storageProblem.set(null);
  } catch {
    // Storage full, or blocked (private browsing): every later change would be lost on reload.
    $storageProblem.set({ kind: "save-failed" });
  }
}

/** Keeps a copy of stored data the app can't read, so a fallback never destroys it. */
function backUp(raw: string): string | null {
  const key = `${STORAGE_KEY}:backup-${Date.now()}`;
  try {
    localStorage.setItem(key, raw);
    return key;
  } catch {
    return null;
  }
}

/**
 * Profiles saved by the first release followed built-in plans in place; each gets its own copy of
 * the plans it was using (see guide/compat/adopt.ts) before it is migrated. The plans are only
 * loaded when a profile refers to a guide that isn't its own.
 */
async function adoptedV3(profiles: ProfileV3[]): Promise<ProfileV3[]> {
  if (!profiles.some((p) => foreignGuideIds(p).size)) return profiles;
  const [{ builtinPlanById }, { releasedPlan }, { planView }] = await Promise.all([
    import("../plans/builtin"),
    import("../guide/compat/released"),
    import("../content/plan-view"),
  ]);
  // The released content where there is one: that is what the profile's ticks belong to.
  const source = (id: string) => {
    const released = releasedPlan(id);
    if (released) return released;
    const plan = builtinPlanById.get(id);
    return plan ? { guide: planView(plan, "builtin") as GuideV3, version: "" } : undefined;
  };
  return profiles.map((p) => adoptPlans(p, source));
}

/** A version 3 state migrated, its first-release plans adopted first. */
async function migratedV3(s: AppStateV3): Promise<AppState> {
  const ids = Object.keys(s.profiles);
  const adopted = await adoptedV3(ids.map((id) => s.profiles[id]));
  // (Checked as version 4 reads it back; the caller goes on without the copies otherwise.)
  return AppState.parse(
    migrateState({
      ...s,
      profiles: Object.fromEntries(ids.map((id, i) => [id, adopted[i]])),
    }),
  );
}

if (typeof window !== "undefined") {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {}
  const loaded = loadState(raw);
  if (loaded.problem === "newer") {
    writable = false;
    $storageProblem.set({ kind: "newer" });
  } else if ((loaded.problem === "corrupt" || loaded.problem === "partial") && raw) {
    unreadable = raw;
    const backupKey = backUp(raw);
    $storageProblem.set({ kind: loaded.problem, backupKey });
    if (backupKey) {
      // Save what could be read right away, so the next load reads it instead of backing up again.
      persist(loaded.state);
    } else writable = false;
  }
  const begin = (s: AppState) => {
    $state.set(s);
    $ready.set(true);
    $state.listen(persist);
  };
  const from3 = loaded.from3;
  if (from3 && raw) {
    // Data saved by version 3: a copy is kept as it was (made above already when only part of it
    // could be read), and the migrated state saved over it.
    if (!loaded.problem && !backUp(raw)) writable = false;
    // Nearly always there is nothing to adopt and the app is ready at once. Otherwise it waits for
    // the copies; if the plans can't be loaded, it goes on without them.
    if (Object.values(from3.profiles).some((p) => foreignGuideIds(p).size))
      migratedV3(from3).then(
        (s) => {
          begin(s);
          persist(s);
        },
        () => {
          begin(loaded.state);
          persist(loaded.state);
        },
      );
    else {
      begin(loaded.state);
      persist(loaded.state);
    }
  } else begin(loaded.state);
  // Keep tabs in sync, but only with data this version can read: a cleared key, a newer format or
  // garbage from another tab must not replace (and then overwrite) this tab's state.
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY || e.newValue === null) return;
    const next = loadState(e.newValue);
    if (next.problem === "newer") {
      writable = false;
      $storageProblem.set({ kind: "newer" });
      return;
    }
    if (next.problem) return;
    receiving = true;
    try {
      $state.set(next.state);
    } finally {
      receiving = false;
    }
    // (A tab still running version 3 wrote its own shape: the migrated state is saved back.)
    if (next.from3) persist(next.state);
  });
}

/** The raw text of a backup made by `backUp` (null: the unreadable data itself), for downloading. */
export function readBackup(key: string | null): string | null {
  if (key === null) return unreadable;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function dismissStorageProblem() {
  $storageProblem.set(null);
}

function updateProfile(fn: (p: Profile) => Profile) {
  const s = $state.get();
  const p = s.profiles[s.activeProfile];
  $state.set({ ...s, profiles: { ...s.profiles, [p.id]: fn(p) } });
}

export function setChecked(id: string, checked: boolean) {
  updateProfile((p) => {
    const checks = { ...p.checks };
    if (checked) checks[id] = true;
    else delete checks[id];
    return { ...p, checks };
  });
}

/**
 * Ticks one synth of a work step (`synthTicks`). A step counts as done when it is ticked itself, so
 * ticking its last synth ticks the step, and unticking a synth of a ticked step unticks the step
 * and keeps its other synths ticked (they showed as done with it).
 */
export function setSynthChecked(
  stepTick: string,
  synthTick: string,
  synths: string[],
  checked: boolean,
) {
  updateProfile((p) => {
    const checks = { ...p.checks };
    if (checked) {
      checks[synthTick] = true;
      if (synths.every((id) => checks[id])) checks[stepTick] = true;
    } else {
      if (checks[stepTick]) for (const id of synths) checks[id] = true;
      delete checks[stepTick];
      delete checks[synthTick];
    }
    return { ...p, checks };
  });
}

export function setView(patch: Partial<ViewSettings>) {
  updateProfile((p) => ({ ...p, view: { ...p.view, ...patch } }));
}

/** `null` follows progress automatically. */
export function setCurrentChapter(chapterId: string | null) {
  updateProfile((p) => ({ ...p, dashboard: { ...p.dashboard, currentChapter: chapterId } }));
}

/** Hides or shows the home page's "Getting started". */
export function setHideSetup(hide: boolean) {
  updateProfile((p) => ({ ...p, dashboard: { ...p.dashboard, hideSetup: hide } }));
}

/** Remembers the planner's inputs in the active profile. */
export function setPlannerInputs(inputs: PlannerInputs) {
  updateProfile((p) => ({ ...p, planner: inputs }));
}

/** Changes part of Steve's build on the Ridepod page; `base` is the build shown before the change. */
export function setRidepodBuild(base: RidepodBuildInputs, patch: Partial<RidepodBuildInputs>) {
  updateProfile((p) => ({ ...p, ridepod: { ...base, ...p.ridepod, ...patch } }));
}

/**
 * Saves a monster badge's level and evolutions, and sets or clears ticks with it in the same change
 * (owning the badge, mastering its class).
 */
export function setBadgeProgress(
  classId: string,
  progress: BadgeProgress,
  ticks: Record<string, boolean> = {},
) {
  updateProfile((p) => {
    const checks = { ...p.checks };
    for (const [id, on] of Object.entries(ticks)) {
      if (on) checks[id] = true;
      else delete checks[id];
    }
    return { ...p, checks, monsters: { ...p.monsters, [classId]: progress } };
  });
}

const noFishing = (): FishingProgress => ({ rods: {}, catches: [] });

/** Saves a fishing rod's stats. */
export function setRodStats(rod: RodKind, stats: RodStats) {
  updateProfile((p) => {
    const f = p.fishing ?? noFishing();
    return { ...p, fishing: { ...f, rods: { ...f.rods, [rod]: stats } } };
  });
}

/** Adds a catch to the log, newest last. */
export function addCatch(c: FishCatch) {
  updateProfile((p) => {
    const f = p.fishing ?? noFishing();
    return { ...p, fishing: { ...f, catches: [...f.catches, c] } };
  });
}

/** Removes a catch from the log. */
export function removeCatch(id: string) {
  updateProfile((p) => {
    const f = p.fishing ?? noFishing();
    return { ...p, fishing: { ...f, catches: f.catches.filter((c) => c.id !== id) } };
  });
}

/** Forgets the planner's remembered inputs (a way out if they ever cause trouble). */
export function clearPlannerInputs() {
  updateProfile((p) => {
    const { planner: _drop, ...rest } = p;
    return rest;
  });
}

export function updateShopping(fn: (s: Shopping) => Shopping) {
  updateProfile((p) => ({ ...p, shopping: fn(p.shopping) }));
}

/**
 * Empties the shopping list: nothing left to make, every item's "have" count back to none, and
 * nothing invented instead of bought (how the list is grouped stays). Returns a function that puts
 * the list back as it was.
 */
export function clearShopping(): () => void {
  const s0 = $state.get();
  const before = s0.profiles[s0.activeProfile];
  updateShopping((s) => ({ ...emptyShopping(), group: s.group }));
  return () => updateProfile((p) => (p.id === before.id ? { ...p, shopping: before.shopping } : p));
}

/** Adds something to make to the shopping list (merging with an existing goal for the same thing). */
export function addShoppingGoal(input: GoalInput) {
  updateShopping((s) => addGoal(s, input));
}

/**
 * Marks a shopping goal as made: uses up its items, removes it and ticks the invention or build steps.
 * Returns a function that undoes all of it.
 */
export async function completeShoppingGoal(goalId: string): Promise<() => void> {
  // The recipe data and the built-in guides are only needed here: load them on demand.
  const [{ completeGoal }, { findGuide }] = await Promise.all([
    import("../shopping/list"),
    import("../plans/builtin"),
  ]);
  const s0 = $state.get();
  const before = s0.profiles[s0.activeProfile];
  let added: string[] = [];
  updateProfile((p) => {
    const own = ownViews(p);
    const { shopping, ticks } = completeGoal(p.shopping, goalId, (id) => findGuide(id, own));
    added = ticks.filter((id) => !p.checks[id]);
    const checks = { ...p.checks };
    for (const id of added) checks[id] = true;
    return { ...p, shopping, checks };
  });
  return () =>
    updateProfile((p) => {
      if (p.id !== before.id) return p;
      const checks = { ...p.checks };
      for (const id of added) delete checks[id];
      return { ...p, shopping: before.shopping, checks };
    });
}

/** Switches one guide, plan or collection on or off (`MAIN_GUIDE_ID`: the story). */
export function toggleGuide(id: string, on: boolean) {
  toggleGuides([id], on);
}

/**
 * Starts a built-in plan: copies it into the profile's own plans and switches the copy on. The
 * copy is what is followed and ticked; it keeps the plan's content as it is now. Returns the
 * copy's id.
 */
export async function startPlan(planId: string): Promise<string | undefined> {
  // (The built-in plans are large: loaded on demand.)
  const { builtinPlanById } = await import("../plans/builtin");
  const plan = builtinPlanById.get(planId);
  if (!plan) return undefined;
  let id: string | undefined;
  updateProfile((p) => {
    const copy = ownCopy(plan, p);
    id = copy.id;
    return {
      ...p,
      plans: [...p.plans, copy],
      followed: [...p.followed, { kind: "plan", id: copy.id, on: true }],
    };
  });
  return id;
}

/** A copy of a plan (built-in, or one of the profile's own) under a new id and a free title. */
function ownCopy(plan: Plan, p: Profile): Plan {
  const now = Date.now();
  return {
    ...structuredClone(plan),
    id: newGuideId(),
    title: freeTitle(
      plan.title,
      [...p.plans, ...p.guides].map((x) => x.title),
    ),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Saves a combined plan as a collection: the plans picked (ids of the profile's own plans or of
 * built-in ones) followed together under the settings they were fitted with. The profile's own
 * plans are taken in as they are, with their ticks (a plan picked twice is copied the second
 * time); a built-in one is copied in, as when it is started. `replace` names the collection being
 * edited, which keeps its id and its place. Returns the collection's id.
 */
export async function saveCollection(input: {
  name: string;
  /** The profile's own guides it holds. */
  guideIds?: string[];
  planIds: string[];
  combine: Collection["combine"];
  replace?: string;
}): Promise<string> {
  const { builtinPlanById } = await import("../plans/builtin");
  let id = input.replace ?? newGuideId();
  updateProfile((p) => {
    const own = new Map(p.plans.map((x) => [x.id, x]));
    const added: Plan[] = [];
    const used = new Set<string>();
    const planIds = input.planIds.flatMap((pid) => {
      const mine = own.get(pid);
      if (mine && !used.has(pid)) {
        used.add(pid);
        return [pid];
      }
      const source = mine ?? builtinPlanById.get(pid);
      if (!source) return [];
      const copy = ownCopy(source, { ...p, plans: [...p.plans, ...added] });
      added.push(copy);
      return [copy.id];
    });
    const old = input.replace ? p.collections.find((c) => c.id === input.replace) : undefined;
    if (!old) id = newGuideId();
    const collection: Collection = {
      id,
      name: input.name,
      guideIds: (input.guideIds ?? old?.guideIds ?? []).filter((g) =>
        p.guides.some((x) => x.id === g),
      ),
      planIds,
      combine: input.combine,
    };
    // The plans now in the collection are followed with it, not on their own: a new collection
    // is switched on when one of them was.
    const taken = (f: Followed) =>
      (f.kind === "plan" && planIds.includes(f.id)) ||
      (f.kind === "guide" && collection.guideIds.includes(f.id));
    const wasOn = p.followed.some((f) => taken(f) && f.on);
    const followed = p.followed.filter((f) => !taken(f));
    return {
      ...p,
      plans: [...p.plans, ...added],
      collections: old
        ? p.collections.map((c) => (c.id === id ? collection : c))
        : [...p.collections, collection],
      followed: old ? followed : [...followed, { kind: "collection", id, on: wasOn }],
    };
  });
  return id;
}

/**
 * Moves a row of the followed list (a guide, a plan, a collection, or the story as `MAIN_GUIDE_ID`)
 * a place up (-1) or down (1); a plan or guide of a collection moves among the collection's own.
 */
export function moveGuide(id: string, by: -1 | 1) {
  updateProfile((p) => {
    const holder = p.collections.find((c) => c.planIds.includes(id) || c.guideIds.includes(id));
    if (holder && !p.followed.some((f) => f.kind !== "story" && f.id === id)) {
      const swap = (ids: string[]) => {
        const i = ids.indexOf(id);
        const j = i + by;
        if (i < 0 || j < 0 || j >= ids.length) return ids;
        const next = [...ids];
        [next[i], next[j]] = [next[j], next[i]];
        return next;
      };
      return {
        ...p,
        collections: p.collections.map((c) =>
          c.id === holder.id ? { ...c, planIds: swap(c.planIds), guideIds: swap(c.guideIds) } : c,
        ),
      };
    }
    return {
      ...p,
      followed: movedRow(
        p,
        (f) => (id === MAIN_GUIDE_ID ? f.kind === "story" : f.kind !== "story" && f.id === id),
        by,
      ),
    };
  });
}

/** Moves a whole collection a place up or down. */
export function moveCollection(collectionId: string, by: -1 | 1) {
  updateProfile((p) => ({
    ...p,
    followed: movedRow(p, (f) => f.kind === "collection" && f.id === collectionId, by),
  }));
}

/** The followed list as shown (every row there, see `ownRows`) with one row moved. */
function movedRow(p: Profile, which: (f: Followed) => boolean, by: -1 | 1): Followed[] {
  const rows: Followed[] = ownRows(p).map((r) =>
    r.kind === "story"
      ? { kind: "story", on: r.on }
      : r.kind === "collection"
        ? { kind: "collection", id: r.collection.id, on: r.on }
        : { kind: r.kind, id: r.view.id, on: r.on },
  );
  const i = rows.findIndex(which);
  const j = i + by;
  if (i < 0 || j < 0 || j >= rows.length) return rows;
  [rows[i], rows[j]] = [rows[j], rows[i]];
  return rows;
}

/**
 * Switches guides, plans or collections on or off (by id; `MAIN_GUIDE_ID` is the story). A guide or
 * plan of a collection switches its collection.
 */
export function toggleGuides(ids: string[], on: boolean) {
  updateProfile((p) => {
    let followed = p.followed;
    for (const id of ids) {
      const row =
        followedOf({ ...p, followed }, id) ??
        (p.collections.some((c) => c.id === id)
          ? followed.find((f) => f.kind === "collection" && f.id === id)
          : undefined);
      if (row) {
        followed = followed.map((f) => (f === row ? { ...f, on } : f));
        continue;
      }
      // Not followed yet: added at the end.
      const kind = p.collections.some((c) => c.id === id)
        ? "collection"
        : p.plans.some((x) => x.id === id)
          ? "plan"
          : p.guides.some((g) => g.id === id)
            ? "guide"
            : undefined;
      if (kind) followed = [...followed, { kind, id, on }];
    }
    return { ...p, followed };
  });
}

/** Switches a collection on or off. */
export function toggleCollection(collectionId: string, on: boolean) {
  toggleGuides([collectionId], on);
}

/**
 * Creates or replaces one of the user's own guides or plans from the shown guide the editor or the
 * planner hands over: weapon work makes it a plan, notes alone a guide. The ticks of a guide's
 * checklist lines move with them to their notes.
 */
export function saveGuide(g: View, opts: { activate?: boolean } = {}) {
  updateProfile((p) => {
    const now = Date.now();
    const stamped = { ...g, updatedAt: now, createdAt: g.createdAt ?? now };
    const plan = g.steps.some(isWorkStep) ? viewToPlan(stamped) : undefined;
    const kind = plan ? ("plan" as const) : ("guide" as const);
    const mine = (f: Followed) => f.kind !== "story" && f.id === g.id;
    // A plan saved as a guide (its weapon build removed), or a guide given one, changes kind: the
    // old one goes, with its own ticks, and its row and collections hold the new one.
    const other = plan ? p.guides.some((x) => x.id === g.id) : p.plans.some((x) => x.id === g.id);
    const otherTick = plan ? `n:${g.id}:` : `p:${g.id}:`;
    const followed: Followed[] =
      opts.activate || !p.followed.some(mine)
        ? [...p.followed.filter((f) => !mine(f)), { kind, id: g.id, on: !!opts.activate }]
        : p.followed.map((f): Followed => (mine(f) ? ({ ...f, kind } as Followed) : f));
    const held = p.collections.some((c) => c.planIds.includes(g.id) || c.guideIds.includes(g.id));
    const rows = held
      ? p.followed.map((f): Followed => (mine(f) ? ({ ...f, kind } as Followed) : f))
      : followed;
    const collections = other
      ? p.collections.map((c) => {
          const list = plan ? c.guideIds : c.planIds;
          if (!list.includes(g.id)) return c;
          const without = list.filter((id) => id !== g.id);
          return plan
            ? { ...c, guideIds: without, planIds: [...c.planIds, g.id] }
            : { ...c, planIds: without, guideIds: [...c.guideIds, g.id] };
        })
      : p.collections;
    const checks = other
      ? (Object.fromEntries(
          Object.entries(p.checks).filter(([k]) => !k.startsWith(otherTick)),
        ) as typeof p.checks)
      : { ...p.checks };
    const shopping =
      other && !plan
        ? {
            ...p.shopping,
            goals: p.shopping.goals.filter((x) => x.kind !== "build" || x.planId !== g.id),
          }
        : p.shopping;
    const base = { ...p, collections, checks, shopping, followed: rows };
    if (plan) {
      const exists = p.plans.some((x) => x.id === plan.id);
      return {
        ...base,
        guides: p.guides.filter((x) => x.id !== g.id),
        plans: exists ? p.plans.map((x) => (x.id === plan.id ? plan : x)) : [...p.plans, plan],
      };
    }
    const saved = viewToGuide(stamped);
    for (const [from, to] of saved.ticks)
      if (from !== to && checks[from]) {
        checks[to] = true;
        delete checks[from];
      }
    const exists = p.guides.some((x) => x.id === g.id);
    return {
      ...base,
      plans: p.plans.filter((x) => x.id !== g.id),
      guides: exists
        ? p.guides.map((x) => (x.id === g.id ? saved.guide : x))
        : [...p.guides, saved.guide],
    };
  });
}

export function deleteGuide(id: string) {
  deleteGuides([id]);
}

/**
 * Deletes guides and plans of the user's own with their progress and their shopping goals; they
 * leave every collection that held them.
 */
export function deleteGuides(ids: string[]) {
  updateProfile((p) => ({
    ...p,
    guides: p.guides.filter((g) => !ids.includes(g.id)),
    plans: p.plans.filter((g) => !ids.includes(g.id)),
    collections: p.collections.map((c) => ({
      ...c,
      guideIds: c.guideIds.filter((id) => !ids.includes(id)),
      planIds: c.planIds.filter((id) => !ids.includes(id)),
    })),
    followed: p.followed.filter((f) => f.kind === "story" || !ids.includes(f.id)),
    // Drop their own ticks so stale progress doesn't linger (shared data-item ticks stay).
    checks: Object.fromEntries(
      Object.entries(p.checks).filter(
        ([k]) => !ids.some((id) => k.startsWith(`n:${id}:`) || k.startsWith(`p:${id}:`)),
      ),
    ) as typeof p.checks,
    // A goal on a plan that is gone could never be resolved again.
    shopping: {
      ...p.shopping,
      goals: p.shopping.goals.filter((g) => g.kind !== "build" || !ids.includes(g.planId)),
    },
  }));
}

/**
 * Deletes a collection. Its guides and plans stay, followed on their own where it was (switched
 * as it was), unless `withMembers`, which deletes them too.
 */
export function deleteCollection(collectionId: string, opts: { withMembers?: boolean } = {}) {
  const s = $state.get();
  const c = s.profiles[s.activeProfile].collections.find((x) => x.id === collectionId);
  if (!c) return;
  updateProfile((p) => {
    const row = p.followed.find((f) => f.kind === "collection" && f.id === collectionId);
    const others = p.collections.filter((x) => x.id !== collectionId);
    const stillHeld = new Set(others.flatMap((x) => [...x.planIds, ...x.guideIds]));
    const members: Followed[] = opts.withMembers
      ? []
      : [
          ...c.planIds
            .filter((id) => !stillHeld.has(id))
            .map((id) => ({ kind: "plan" as const, id, on: !!row?.on })),
          ...c.guideIds
            .filter((id) => !stillHeld.has(id))
            .map((id) => ({ kind: "guide" as const, id, on: !!row?.on })),
        ];
    const at = row ? p.followed.indexOf(row) : p.followed.length;
    return {
      ...p,
      collections: others,
      followed: [...p.followed.slice(0, at), ...members, ...p.followed.slice(at + 1)],
    };
  });
  if (opts.withMembers) deleteGuides([...c.planIds, ...c.guideIds]);
}

const importedId = (old: string) =>
  `${old.slice(0, 180)}-i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Built-in plan ids (loaded on demand: the built-in plans are large). */
async function builtinIds(): Promise<(id: string) => boolean> {
  const { builtinGuideById } = await import("../plans/builtin");
  return (id) => builtinGuideById.has(id);
}

/** Merges a checked content file into the active profile; returns what happened. */
export async function applyContent(file: ContentFile): Promise<MergeSummary> {
  const reserved = await builtinIds();
  let summary: MergeSummary = { added: 0, copied: 0, skipped: 0 };
  updateProfile((p) => {
    const merged = mergeContent(p, file, importedId, reserved);
    summary = merged.summary;
    return merged.profile;
  });
  return summary;
}

export function addProfile(name: string) {
  const p = createProfile(name);
  const s = $state.get();
  $state.set({ ...s, activeProfile: p.id, profiles: { ...s.profiles, [p.id]: p } });
}

export function switchProfile(id: string) {
  const s = $state.get();
  if (s.profiles[id]) $state.set({ ...s, activeProfile: id });
}

export function renameProfile(id: string, name: string) {
  const s = $state.get();
  if (!s.profiles[id] || !name.trim()) return;
  $state.set({ ...s, profiles: { ...s.profiles, [id]: { ...s.profiles[id], name: name.trim() } } });
}

export function deleteProfile(id: string) {
  const s = $state.get();
  const ids = Object.keys(s.profiles);
  if (ids.length <= 1 || !s.profiles[id]) return;
  const { [id]: _removed, ...rest } = s.profiles;
  $state.set({
    ...s,
    profiles: rest,
    activeProfile: s.activeProfile === id ? Object.keys(rest)[0] : s.activeProfile,
  });
}

/**
 * `applyProfileImport` for someone arriving from the app's old address: the empty profile a first
 * visit starts with is dropped when nothing was done with it, so the profiles brought along are not
 * joined by a stray one.
 */
export function applyArrival(
  imp: ProfileImport,
  mode: "replace" | "copy",
  copyName: (n: string) => string,
) {
  const before = Object.values($state.get().profiles);
  applyProfileImport(imp, mode, copyName);
  const arrived = new Set(imp.file.profiles.map((p) => p.id));
  for (const p of before) if (!arrived.has(p.id) && isUntouched(p)) deleteProfile(p.id);
}

export function buildExport(ids?: string[]): ExportFile {
  const s = $state.get();
  const profiles = (ids ?? Object.keys(s.profiles)).map((id) => s.profiles[id]).filter(Boolean);
  return { app: APP_ID, kind: "profile", version: STATE_VERSION, profiles };
}

/** A checked profile export, and which existing profiles it would replace. */
export interface ProfileImport {
  file: ExportFile;
  /** Names of profiles here with the same id as one in the file. */
  replaces: string[];
}

/**
 * Reads and validates a profile export without changing anything (an export of version 3 is
 * migrated first). Returns an error message, or the import to confirm.
 */
export async function readProfileImport(json: string): Promise<string | ProfileImport> {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return "Not valid JSON";
  }
  let parsed = await readProfileFile(data, adoptedV3);
  if (!parsed) return "Not a Georama Workshop export";
  // A guide or plan with a built-in plan's id gets a fresh one, its ticks and its row moved along.
  const reserved = await builtinIds();
  parsed = { ...parsed, profiles: parsed.profiles.map((p) => renameReserved(p, reserved)) };
  // Plans and guides reference weapons, items and chapters: make sure they all exist first.
  const { validateContent } = await import("./content/validate");
  const errors = parsed.profiles.flatMap((p) => validateContent(p).map((e) => `${p.name} / ${e}`));
  if (errors.length) return errors.slice(0, 5).join("\n");
  const current = $state.get().profiles;
  return {
    file: parsed,
    replaces: parsed.profiles.flatMap((p) => (current[p.id] ? [current[p.id].name] : [])),
  };
}

function renameReserved(p: Profile, reserved: (id: string) => boolean): Profile {
  const renamed = new Map(
    [...p.guides, ...p.plans].filter((g) => reserved(g.id)).map((g) => [g.id, importedId(g.id)]),
  );
  return renameIds(p, renamed);
}

/** Applies a read import: replace same-id profiles, or add everything as copies. */
export function applyProfileImport(
  imp: ProfileImport,
  mode: "replace" | "copy",
  copyName: (n: string) => string,
) {
  const s = $state.get();
  $state.set(
    mode === "replace"
      ? importProfiles(s, imp.file)
      : importProfilesAsCopies(s, imp.file, () => createProfile("").id, copyName),
  );
}

// ---------- drawn maps ----------

const newMapId = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** A new map of the active profile's, listed first; returns its id. */
export function createMap(m: Omit<DrawnMap, "id">): string {
  const id = newMapId();
  updateProfile((p) => ({
    ...p,
    maps: [
      {
        ...m,
        id,
        name: freeTitle(
          m.name,
          p.maps.map((x) => x.name),
        ),
      },
      ...p.maps,
    ],
  }));
  return id;
}

/** One of the profile's maps changed (its name or its drawing). */
export function updateMap(id: string, patch: Partial<Pick<DrawnMap, "name" | "map">>) {
  updateProfile((p) => ({
    ...p,
    maps: p.maps.map((m) => (m.id === id ? { ...m, ...patch } : m)),
  }));
}

/** A copy of one of the profile's maps, listed after it; returns its id. */
export function duplicateMap(id: string): string | undefined {
  const m = $profile.get().maps.find((x) => x.id === id);
  if (!m) return undefined;
  const copy = newMapId();
  updateProfile((p) => {
    const at = p.maps.findIndex((x) => x.id === id);
    const name = freeTitle(
      m.name,
      p.maps.map((x) => x.name),
    );
    return { ...p, maps: p.maps.toSpliced(at + 1, 0, { ...structuredClone(m), id: copy, name }) };
  });
  return copy;
}

export function deleteMap(id: string) {
  updateProfile((p) => ({ ...p, maps: p.maps.filter((m) => m.id !== id) }));
}
