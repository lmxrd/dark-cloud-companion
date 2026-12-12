import { atom, computed } from "nanostores";
import { mergeGuides, type ContentFile, type MergeSummary } from "./content/file";
import { adoptPlans, foreignGuideIds } from "../guide/compat/adopt";
import { startedCopy } from "../guide/edit/ops";
import { movedCollection, movedGuide } from "../guide/view/order";
import type { Guide } from "../guide/types";
import { addGoal, type GoalInput } from "../shopping/goals";
import {
  STATE_VERSION,
  STORAGE_KEY,
  createProfile,
  emptyShopping,
  importProfiles,
  importProfilesAsCopies,
  isUntouched,
  initialState,
  parseProfileExport,
  loadState,
  type AppState,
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
 * the plans it was using (see guide/compat/adopt.ts). The plans are only loaded when a profile refers to a
 * guide that isn't its own; a state that needs nothing comes back as it is.
 */
async function adopted(s: AppState): Promise<AppState> {
  if (!Object.values(s.profiles).some((p) => foreignGuideIds(p).size)) return s;
  const [{ cataloguePlan }, { releasedPlan }] = await Promise.all([
    import("../plans/builtin"),
    import("../guide/compat/released"),
  ]);
  // The released content where there is one: that is what the profile's ticks belong to.
  const source = (id: string) => releasedPlan(id) ?? cataloguePlan(id);
  let changed = false;
  const profiles = Object.fromEntries(
    Object.entries(s.profiles).map(([id, p]) => {
      const next = adoptPlans(p, source);
      changed ||= next !== p;
      return [id, next];
    }),
  );
  return changed ? { ...s, profiles } : s;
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
  // Nearly always there is nothing to adopt and the app is ready at once. Otherwise it waits for
  // the copies (the islands show nothing stored until then); if the plans can't be loaded, it goes
  // on with the state as stored and tries again on the next load.
  if (Object.values(loaded.state.profiles).some((p) => foreignGuideIds(p).size))
    adopted(loaded.state).then(
      (s) => {
        begin(s);
        if (s !== loaded.state) persist(s);
      },
      () => begin(loaded.state),
    );
  else begin(loaded.state);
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
    const receive = (s: AppState) => {
      receiving = true;
      try {
        $state.set(s);
      } finally {
        receiving = false;
      }
    };
    // (A tab still running the first release may write plans followed in place: the copies made
    // for them here are new, and saved.)
    adopted(next.state).then(
      (s) => {
        receive(s);
        if (s !== next.state) persist(s);
      },
      () => receive(next.state),
    );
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
    const { shopping, ticks } = completeGoal(p.shopping, goalId, (id) => findGuide(id, p.guides));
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

export function toggleGuide(id: string, on: boolean) {
  toggleGuides([id], on);
}

/**
 * Starts a built-in plan: copies it into the profile's own guides and switches the copy on. The
 * copy is what is followed and ticked; it keeps the plan's content as it is now. Returns the
 * copy's id.
 */
export async function startPlan(planId: string): Promise<string | undefined> {
  // (The built-in guides are large: loaded on demand.)
  const { cataloguePlan } = await import("../plans/builtin");
  const plan = cataloguePlan(planId);
  if (!plan) return undefined;
  const s = $state.get();
  const copy = startedCopy(plan.guide, plan.version, s.profiles[s.activeProfile].guides);
  saveGuide(copy, { activate: true });
  return copy.id;
}

/**
 * Saves the plans of a combined plan (see `combinedCopies`) as guides of the user's own. A plan
 * made from one of the user's own guides takes over its step ticks and its place on the dashboard
 * (the guide it was made from is switched off), so progress isn't lost and nothing shows twice.
 * Plans made from built-in ones are not switched on: that is done under My guides, like any guide.
 * `replace` names a collection the new one takes the place of (fitting its plans again): its
 * guides are removed and the new ones are listed where they were.
 */
export function saveCollection(
  copies: { guide: Guide; source: Guide }[],
  opts: { replace?: string } = {},
) {
  updateProfile((p) => {
    const checks = { ...p.checks };
    let active = [...p.activeGuides];
    for (const { guide, source } of copies) {
      const prefix = `g:${source.id}:`;
      for (const k of Object.keys(p.checks))
        if (k.startsWith(prefix)) checks[`g:${guide.id}:${k.slice(prefix.length)}`] = true;
      // The same plan combined twice: only the first copy takes its place.
      if (active.includes(source.id))
        active = active.map((id) => (id === source.id ? guide.id : id));
    }
    const gone = opts.replace
      ? p.guides.filter((g) => g.collection?.id === opts.replace).map((g) => g.id)
      : [];
    for (const k of Object.keys(checks))
      if (gone.some((id) => k.startsWith(`g:${id}:`))) delete checks[k];
    // The new collection is listed where the one it replaces was (at the end otherwise).
    const at = p.guides.findIndex((g) => gone.includes(g.id));
    const kept = p.guides.filter((g) => !gone.includes(g.id));
    const before = at < 0 ? kept.length : at;
    // A shopping goal on a plan of the collection replaced follows the plan to its new copy.
    const copyOf = new Map(copies.map((c) => [c.source.id, c.guide.id]));
    const goals = p.shopping.goals.flatMap((g) => {
      if (g.kind !== "build" || !gone.includes(g.guideId)) return [g];
      const copy = copyOf.get(g.guideId);
      return copy ? [{ ...g, guideId: copy }] : [];
    });
    return {
      ...p,
      guides: [...kept.slice(0, before), ...copies.map((c) => c.guide), ...kept.slice(before)],
      activeGuides: active.filter((id) => !gone.includes(id)),
      checks,
      shopping: { ...p.shopping, goals },
    };
  });
}

/**
 * Moves a guide (one of the user's own, or the main walkthrough) a place up (-1) or down (1)
 * under My guides, which is also the order of the switched-on guides on the dashboard. A plan of
 * a collection moves among its plans.
 */
export function moveGuide(id: string, by: -1 | 1) {
  updateProfile((p) => ({ ...p, ...movedGuide(p, id, by) }));
}

/** Moves a whole collection a place up or down under My guides. */
export function moveCollection(collectionId: string, by: -1 | 1) {
  updateProfile((p) => ({ ...p, ...movedCollection(p, collectionId, by) }));
}

/** Switches several guides on or off together (a collection). */
export function toggleGuides(ids: string[], on: boolean) {
  updateProfile((p) => ({
    ...p,
    activeGuides: on
      ? [...new Set([...p.activeGuides, ...ids])]
      : p.activeGuides.filter((g) => !ids.includes(g)),
  }));
}

/** Creates or replaces one of the user's own guides. */
export function saveGuide(g: Guide, opts: { activate?: boolean } = {}) {
  updateProfile((p) => {
    const next: Guide = {
      ...g,
      kind: "custom",
      updatedAt: Date.now(),
      createdAt: g.createdAt ?? Date.now(),
    };
    const exists = p.guides.some((x) => x.id === g.id);
    return {
      ...p,
      guides: exists ? p.guides.map((x) => (x.id === g.id ? next : x)) : [...p.guides, next],
      activeGuides: opts.activate ? [...new Set([...p.activeGuides, g.id])] : p.activeGuides,
    };
  });
}

export function deleteGuide(id: string) {
  deleteGuides([id]);
}

/** Deletes several of the user's guides (a collection) with their progress and their shopping goals. */
export function deleteGuides(ids: string[]) {
  updateProfile((p) => ({
    ...p,
    guides: p.guides.filter((g) => !ids.includes(g.id)),
    activeGuides: p.activeGuides.filter((g) => !ids.includes(g)),
    // Drop the guides' own ticks so stale progress doesn't linger (shared data-item ticks stay).
    checks: Object.fromEntries(
      Object.entries(p.checks).filter(([k]) => !ids.some((id) => k.startsWith(`g:${id}:`))),
    ) as typeof p.checks,
    // A goal on a guide that is gone could never be resolved again.
    shopping: {
      ...p.shopping,
      goals: p.shopping.goals.filter((g) => g.kind !== "build" || !ids.includes(g.guideId)),
    },
  }));
}

const importedId = (old: string) =>
  `${old}-i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Built-in guide ids (loaded on demand: the built-in guides are large). */
async function builtinIds(): Promise<(id: string) => boolean> {
  const { builtinGuideById } = await import("../plans/builtin");
  return (id) => builtinGuideById.has(id);
}

/** Merges validated imported guides into the active profile; returns what happened. */
export async function applyContent(file: ContentFile): Promise<MergeSummary> {
  const reserved = await builtinIds();
  let summary: MergeSummary = { added: 0, copied: 0, skipped: 0 };
  updateProfile((p) => {
    const merged = mergeGuides(p.guides, file.guides as Guide[], importedId, reserved);
    summary = merged.summary;
    return { ...p, guides: merged.guides };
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
  return { app: "dark-chronicle-companion", version: STATE_VERSION, profiles };
}

/** A checked profile export, and which existing profiles it would replace. */
export interface ProfileImport {
  file: ExportFile;
  /** Names of profiles here with the same id as one in the file. */
  replaces: string[];
}

/**
 * Reads and validates a profile export without changing anything. Returns an error message, or the
 * import to confirm.
 */
export async function readProfileImport(json: string): Promise<string | ProfileImport> {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return "Not valid JSON";
  }
  let parsed = parseProfileExport(data);
  if (!parsed) return "Not a Georama Workshop export";
  // A guide with a built-in guide's id gets a fresh one, its ticks and switch moved along.
  const reserved = await builtinIds();
  parsed = { ...parsed, profiles: parsed.profiles.map((p) => renameReserved(p, reserved)) };
  // An export from the first release: plans followed in place become the profile's own copies.
  const withCopies = await adopted({
    version: STATE_VERSION,
    activeProfile: parsed.profiles[0].id,
    profiles: Object.fromEntries(parsed.profiles.map((p, i) => [String(i), p])),
  });
  parsed = { ...parsed, profiles: parsed.profiles.map((_, i) => withCopies.profiles[String(i)]) };
  // Guides reference weapons, items and chapters: make sure they all exist before accepting.
  const { validateGuide } = await import("./content/validate");
  const errors = parsed.profiles.flatMap((p) =>
    p.guides.flatMap((g) => validateGuide(g).map((e) => `${p.name} / ${g.title}: ${e}`)),
  );
  if (errors.length) return errors.slice(0, 5).join("\n");
  const current = $state.get().profiles;
  return {
    file: parsed,
    replaces: parsed.profiles.flatMap((p) => (current[p.id] ? [current[p.id].name] : [])),
  };
}

function renameReserved(p: Profile, reserved: (id: string) => boolean): Profile {
  const renamed = new Map(
    p.guides.filter((g) => reserved(g.id)).map((g) => [g.id, importedId(g.id)]),
  );
  if (!renamed.size) return p;
  const tick = (k: string) => {
    const m = k.match(/^g:([^:]+):(.*)$/);
    return m && renamed.has(m[1]) ? `g:${renamed.get(m[1])}:${m[2]}` : k;
  };
  return {
    ...p,
    guides: p.guides.map((g) => (renamed.has(g.id) ? { ...g, id: renamed.get(g.id)! } : g)),
    activeGuides: p.activeGuides.flatMap((id) => (renamed.has(id) ? [id, renamed.get(id)!] : [id])),
    checks: Object.fromEntries(
      Object.keys(p.checks).map((k) => [tick(k), true]),
    ) as Profile["checks"],
  };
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
