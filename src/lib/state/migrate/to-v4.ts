// State version 3 → 4: a profile's guides split into guides (notes on the story) and plans (weapon
// work), combined plans made collections, the switches and the order one list (`followed`), and
// every tick moved with what it belongs to. Used for stored state and for files of version 3; the
// rest of the app knows only version 4.
import { MAIN_GUIDE_ID, type Guide as View } from "@/lib/guide/types";
import type { Collection, Followed, Guide, Plan } from "@/lib/content/schemas";
import { isWorkStep, viewToPlan } from "@/lib/content/plan-view";
import { viewToGuide } from "@/lib/content/guide-view";
import type { AppState, Profile, ShoppingGoal } from "../profiles";
import type { AppStateV3, GuideV3, ProfileV3 } from "./v3";

/** A version 3 guide seen as the shown model it was stored in. */
const asView = (g: GuideV3): View => {
  const { from: _from, collection: _collection, ...rest } = g;
  return rest;
};

/** The guide a mixed version 3 guide's notes go to when its weapon work becomes a plan. */
export const notesGuideId = (id: string) => `${id.slice(0, 194)}-notes`;

export interface MigratedGuide {
  plan?: Plan;
  guide?: Guide;
  /** Old tick → new, for every tick of the guide's own (`g:<id>:…`). */
  tick: (k: string) => string | undefined;
}

/**
 * One version 3 guide as version 4 keeps it: its weapon work a plan under the same id (when it has
 * a start weapon), the rest a guide (`<id>-notes` beside a plan) with a note per step and per
 * checklist line, so every tick has a place to go.
 */
export function migrateGuide(g: GuideV3): MigratedGuide {
  const view = asView(g);
  const plan = viewToPlan(view);
  const workIds = new Set(plan ? view.steps.filter(isWorkStep).map((s) => s.id) : []);
  const rest = view.steps.filter((s) => !workIds.has(s.id));
  const saved =
    !plan || rest.length
      ? viewToGuide({ ...view, steps: rest }, { id: plan ? notesGuideId(g.id) : g.id })
      : undefined;
  const keepGuide = saved && (!plan || saved.guide.notes.length > 0);
  const prefix = `g:${g.id}:`;
  return {
    ...(plan ? { plan } : {}),
    ...(keepGuide ? { guide: saved.guide } : {}),
    tick: (k) => {
      if (!k.startsWith(prefix)) return undefined;
      const renamed = saved?.ticks.get(k);
      if (renamed) return keepGuide ? renamed : undefined;
      const step = k.slice(prefix.length).split(":")[0];
      return workIds.has(step) ? `p:${g.id}:${k.slice(prefix.length)}` : undefined;
    },
  };
}

/** One row of the version 3 order: a guide of its own, or the guides of one collection. */
interface Unit {
  collection?: NonNullable<GuideV3["collection"]>;
  guides: GuideV3[];
}

function units(guides: GuideV3[]): Unit[] {
  const out: Unit[] = [];
  const byCollection = new Map<string, Unit>();
  for (const g of guides) {
    if (!g.collection) {
      out.push({ guides: [g] });
      continue;
    }
    let u = byCollection.get(g.collection.id);
    if (!u) {
      u = { collection: g.collection, guides: [] };
      byCollection.set(g.collection.id, u);
      out.push(u);
    }
    u.guides.push(g);
  }
  return out;
}

export function migrateProfile(p: ProfileV3): Profile {
  const on = new Set(p.activeGuides);
  const migrated = new Map(p.guides.map((g) => [g.id, migrateGuide(g)]));
  const guides: Guide[] = [];
  const plans: Plan[] = [];
  for (const m of migrated.values()) {
    if (m.plan) plans.push(m.plan);
    if (m.guide) guides.push(m.guide);
  }
  const members = (g: GuideV3) => {
    const m = migrated.get(g.id)!;
    return {
      plans: m.plan ? [m.plan.id] : [],
      guides: m.guide ? [m.guide.id] : [],
    };
  };

  const collections: Collection[] = [];
  const rows: Followed[] = [];
  const all = units(p.guides);
  for (const u of all) {
    if (u.collection) {
      const ids = u.guides.map(members);
      collections.push({
        id: u.collection.id,
        name: u.collection.name,
        guideIds: ids.flatMap((m) => m.guides),
        planIds: ids.flatMap((m) => m.plans),
        // The plans were saved where they were fitted: they are followed as they are.
        combine: { mode: "as-is" },
      });
      rows.push({
        kind: "collection",
        id: u.collection.id,
        on: u.guides.some((g) => on.has(g.id)),
      });
      continue;
    }
    const g = u.guides[0];
    const m = members(g);
    for (const id of m.plans) rows.push({ kind: "plan", id, on: on.has(g.id) });
    for (const id of m.guides) rows.push({ kind: "guide", id, on: on.has(g.id) });
  }
  // The story goes where the walkthrough was: after the last row that holds a guide named in
  // `walkthroughAfter` (first when none).
  const before = new Set(p.walkthroughAfter ?? []);
  const unitRows = all.map((u) => (u.collection ? 1 : Math.max(1, rowsOf(members(u.guides[0])))));
  const lastBefore = all.findLastIndex((u) => u.guides.some((g) => before.has(g.id)));
  const storyAt = unitRows.slice(0, lastBefore + 1).reduce((a, b) => a + b, 0);
  const followed: Followed[] = [
    ...rows.slice(0, storyAt),
    { kind: "story", on: on.has(MAIN_GUIDE_ID) },
    ...rows.slice(storyAt),
  ];

  const checks: Record<string, true> = {};
  for (const k of Object.keys(p.checks)) {
    const owner = /^g:([^:]+):/.exec(k)?.[1];
    const m = owner !== undefined ? migrated.get(owner) : undefined;
    if (!m) {
      checks[k] = true;
      continue;
    }
    const next = m.tick(k);
    if (next) checks[next] = true;
  }

  const planIds = new Set(plans.map((x) => x.id));
  const goals = p.shopping.goals.flatMap((goal): ShoppingGoal[] => {
    if (goal.kind !== "build") return [goal];
    const { guideId, ...rest } = goal;
    return planIds.has(guideId) ? [{ ...rest, planId: guideId }] : [];
  });

  const { activeGuides: _a, walkthroughAfter: _w, guides: _g, ...kept } = p;
  return {
    ...kept,
    checks,
    guides,
    plans,
    collections,
    followed,
    shopping: { ...p.shopping, goals },
  };
}

const rowsOf = (m: { plans: string[]; guides: string[] }) => m.plans.length + m.guides.length;

export function migrateState(s: AppStateV3): AppState {
  return {
    version: 4,
    activeProfile: s.activeProfile,
    profiles: Object.fromEntries(
      Object.entries(s.profiles).map(([id, p]) => [id, migrateProfile(p)]),
    ),
  };
}
