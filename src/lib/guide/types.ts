// Unified guide model (D15). A guide is an ordered list of steps; a step may be pinned to a chapter/section,
// carries a checklist of entries, and may be one stage of a weapon build.
import { z } from "zod";
import { abilityId, STAT_KEYS, type StatKey } from "@/lib/schemas";
import type { Recipe, Stage } from "@/lib/planner/types";

const stat = z.number().int().min(0).max(999);
const stats = z.object(
  Object.fromEntries(STAT_KEYS.map((k) => [k, stat])) as Record<StatKey, typeof stat>,
);

/** Free-text checklist line; ticked per guide. */
export const textEntry = z.object({
  kind: z.literal("text"),
  id: z.string().min(1),
  text: z.string().max(500),
});

/** Reference to a data item (collectable, Ridepod part, …); its tick is shared by every guide. */
export const itemEntry = z.object({
  kind: z.literal("item"),
  /** Id of the referenced item, e.g. a checklist item id. */
  ref: z.string().min(1),
  /** Listed where it is already there but is to be left for later: shown with a warning, not ticked. */
  notYet: z.literal(true).optional(),
});

/** Reference to a section: shows its facts and its medal/prize checkboxes. */
export const sectionEntry = z.object({
  kind: z.literal("section"),
  ref: z.string().min(1),
});

export const entry = z.discriminatedUnion("kind", [textEntry, itemEntry, sectionEntry]);
export type Entry = z.infer<typeof entry>;

/** One stage of a weapon build (planner `Stage`); stats and costs are derived, never stored. */
const stage = z.custom<Stage>(
  (v) =>
    typeof v === "object" &&
    v !== null &&
    typeof (v as Stage).weaponId === "string" &&
    typeof (v as Stage).levelTo === "number" &&
    Array.isArray((v as Stage).synths),
);

/**
 * A sub-step of a step: text and a checklist only (never weapon work, which stays one step per
 * stage). Ticked like the step's own entries; one without entries has a tick of its own.
 */
export const substep = z.object({
  id: z.string().min(1),
  title: z.string().max(200),
  /** Free text shown as written (never interpreted as markup). */
  notes: z.string().max(20000),
  entries: z.array(entry).max(300),
});
export type Substep = z.infer<typeof substep>;

export const step = z.object({
  id: z.string().min(1),
  title: z.string().max(200),
  /** Free text shown as written (never interpreted as markup). */
  notes: z.string().max(20000),
  /** Optional placement: a chapter ("1"…"8") and a section of that chapter. */
  chapterId: z.string().optional(),
  sectionId: z.string().optional(),
  /**
   * The chapter from which the step can be done, when a combined plan has put it in a later one
   * (`chapterId`). Fitting the plans together again starts from here, not from where it was put.
   */
  sinceChapterId: z.string().optional(),
  /** And the section of that chapter where its plan had it, if it had one. */
  sinceSectionId: z.string().optional(),
  entries: z.array(entry).max(300),
  /** Sub-steps, after the step's own checklist (optional; guides from before them have none). */
  substeps: z.array(substep).max(100).optional(),
  /** Present when this step is a stage of the guide's weapon build (work on one weapon). */
  build: stage.optional(),
  /**
   * Present when this step builds the weapon up into another one. Without such a step, two build
   * steps on different weapons still imply the build-up between them (guides from before it).
   */
  buildUp: z.object({ weaponId: z.string() }).optional(),
  /**
   * Present when this step prepares side weapons for spheres ahead of time: they are levelled (and
   * filled) here and kept until a later work step on `weaponId` synths them (marked `prepared`).
   */
  prepare: z
    .object({
      weaponId: z.string(),
      recipes: z.array(
        z.custom<Recipe>(
          (v) =>
            typeof v === "object" &&
            v !== null &&
            "acquire" in v &&
            Array.isArray((v as Recipe).stages),
        ),
      ),
    })
    .optional(),
});
export type Step = z.infer<typeof step>;

/** Start state of a build: a weapon and its current specs. */
export const buildStart = z.object({
  weaponId: z.string(),
  level: z.number().int().min(0).max(99),
  abs: z.number().min(0),
  stats,
  du: z.number().int().min(0),
  sp: z.number().int().min(0).max(999),
  abilities: z.array(abilityId),
  /** Extra SP per level from the matching support character. */
  spBonus: z.number().int().min(0).max(1),
  /** How the start weapon is obtained (for the first line of a generated guide). */
  acquire: z
    .custom<import("@/lib/planner/types").Acquire>(
      (v) => typeof v === "object" && v !== null && "kind" in v,
    )
    .optional(),
});
export type BuildStart = z.infer<typeof buildStart>;

const TITLE_MAX = 200;

export const guide = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(TITLE_MAX),
  description: z.string().max(2000).optional(),
  /** Built-in guides are generated and read-only; custom guides are the user's. */
  kind: z.enum(["builtin", "custom"]),
  /**
   * A started built-in plan (the user's copy of it): the plan it was copied from and that plan's
   * version at the time. The copy never changes with the app; a different version of the plan
   * today means a newer one is available.
   */
  from: z.object({ id: z.string().min(1), version: z.string().min(1) }).optional(),
  /**
   * The collection the guide belongs to: guides made together to be followed together (the plans
   * of a combined plan). My guides lists a collection as one group with one switch.
   */
  collection: z
    .object({
      id: z.string().min(1),
      name: z.string().min(1).max(TITLE_MAX),
      /**
       * How the plans were fitted together (see `combinePlans`): what the Combine tab starts from
       * when the combined plan is edited. Absent on collections saved before it was kept.
       */
      fit: z
        .object({
          /** Grinding accepted per chapter, as a share of what the story pays (0.3 = 30%). */
          buffer: z.number().min(0).max(10),
          /** What a chapter leaves over is used ahead (`levelAhead`, `makeAhead` and `coinsAhead` together). */
          ahead: z.boolean().default(true),
        })
        .optional(),
    })
    .optional(),
  /** Context for build steps (absent for guides without any). */
  build: buildStart.optional(),
  steps: z.array(step).max(1000),
  createdAt: z.number().optional(),
  updatedAt: z.number().optional(),
});
export type Guide = z.infer<typeof guide>;

/** The built-in main walkthrough's id. */
export const MAIN_GUIDE_ID = "main";

/** A title with a suffix such as " (copy)", shortened to stay within the limit. */
export const titleWith = (title: string, suffix: string) =>
  title.slice(0, TITLE_MAX - suffix.length) + suffix;

// ---------- ids for progress ----------

/** Tick id of a step (done) or of a text entry inside it. Item/section entries use the data item's own ids. */
export const stepTickId = (guideId: string, stepId: string) => `g:${guideId}:${stepId}`;
export const textTickId = (guideId: string, stepId: string, entryId: string) =>
  `g:${guideId}:${stepId}:${entryId}`;
/** A sub-step's own tick (one without a checklist); its id is unique among the step's ids. */
export const substepTickId = textTickId;

export function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}
