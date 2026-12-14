// Reading stored state back: the current version as it is, version 3 migrated (`migrate/to-v4.ts`),
// anything else unreadable, and data from a newer app never used (so it is never written over).
import { AppState, Profile, STATE_VERSION, initialState } from "./profiles";
import { AppStateV3, ProfileV3 } from "./migrate/v3";
import { migrateProfile, migrateState } from "./migrate/to-v4";

/**
 * Why stored data could not be used as is: none of it could be read (`corrupt`), only some of the
 * profiles could (`partial`), or it is from a newer version of the app (`newer`).
 */
export type LoadProblem = "corrupt" | "partial" | "newer";

export interface LoadResult {
  state: AppState;
  /** Set when the stored data was not used; the caller must not lose it. */
  problem?: LoadProblem;
  /** The version 3 state it was migrated from: the caller keeps a copy of what was stored. */
  from3?: AppStateV3;
}

/** The active profile must exist; fall back to the first profile instead of discarding everything. */
function withActiveProfile(s: AppState): AppState | null {
  if (s.profiles[s.activeProfile]) return s;
  const first = Object.keys(s.profiles)[0];
  return first ? { ...s, activeProfile: first } : null;
}

const versionOf = (data: unknown) =>
  data && typeof data === "object" && "version" in data
    ? (data as { version: unknown }).version
    : undefined;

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
  const version = versionOf(data);
  if (typeof version === "number" && version > STATE_VERSION)
    return { state: fresh(), problem: "newer" };
  if (version === 3) {
    const old = AppStateV3.safeParse(data);
    // (Migrated data must be what version 4 reads back, or a profile would be lost on the next
    // load: one that is not is salvaged apart below.)
    const migrated = old.success ? AppState.safeParse(migrateState(old.data)) : undefined;
    if (old.success && migrated?.success) {
      const s = withActiveProfile(migrated.data);
      return s ? { state: s, from3: old.data } : { state: fresh() };
    }
  } else {
    const parsed = AppState.safeParse(data);
    if (parsed.success) {
      const s = withActiveProfile(parsed.data);
      return s ? { state: s } : { state: fresh() };
    }
  }
  // One profile that doesn't parse must not cost the others: keep every one that does.
  const salvaged = salvageProfiles(data);
  return salvaged
    ? {
        state: salvaged.state,
        problem: "partial",
        ...(salvaged.from3 ? { from3: salvaged.from3 } : {}),
      }
    : { state: fresh(), problem: "corrupt" };
}

/**
 * The profiles of `data` (version 3 or 4) that parse on their own (a version 3 one also once
 * migrated), or null when there are none; with version 3 the profiles kept, as they were stored.
 */
function salvageProfiles(data: unknown): { state: AppState; from3?: AppStateV3 } | null {
  const d = data as { version?: unknown; activeProfile?: unknown; profiles?: unknown };
  if (
    (d?.version !== STATE_VERSION && d?.version !== 3) ||
    !d.profiles ||
    typeof d.profiles !== "object"
  )
    return null;
  const profiles: Record<string, Profile> = {};
  const old: Record<string, ProfileV3> = {};
  for (const [id, p] of Object.entries(d.profiles)) {
    if (d.version === 3) {
      const parsed = ProfileV3.safeParse(p);
      const migrated = parsed.success ? Profile.safeParse(migrateProfile(parsed.data)) : undefined;
      if (parsed.success && migrated?.success) {
        profiles[id] = migrated.data;
        old[id] = parsed.data;
      }
    } else {
      const parsed = Profile.safeParse(p);
      if (parsed.success) profiles[id] = parsed.data;
    }
  }
  const state = withActiveProfile({
    version: STATE_VERSION,
    activeProfile: typeof d.activeProfile === "string" ? d.activeProfile : "",
    profiles,
  });
  if (!state) return null;
  return d.version === 3
    ? { state, from3: { version: 3, activeProfile: state.activeProfile, profiles: old } }
    : { state };
}

/** Stored state, or a fresh one when it can't be used (see `loadState` for the reason). */
export const parseState = (raw: string | null): AppState => loadState(raw).state;
