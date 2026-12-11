// Unified guide model (D15). A guide is an ordered list of steps; a step may be pinned to a chapter/section,
// carries a checklist of entries, and may be one stage of a weapon build.
import * as z from "zod/mini";
import { abilityId, STAT_KEYS, type StatKey } from "@/lib/weapons/schemas";
import type { Recipe, Stage } from "@/lib/planner/types";
import { TITLE_MAX } from "./ids";

const stat = z.int().check(z.minimum(0), z.maximum(999));
const stats = z.object(
  Object.fromEntries(STAT_KEYS.map((k) => [k, stat])) as Record<StatKey, typeof stat>,
);

/** Free-text checklist line; ticked per guide. */
const textEntry = z.object({
  kind: z.literal("text"),
  id: z.string().check(z.minLength(1)),
  text: z.string().check(z.maxLength(500)),
});

/** Reference to a data item (collectable, Ridepod part, …); its tick is shared by every guide. */
const itemEntry = z.object({
  kind: z.literal("item"),
  /** Id of the referenced item, e.g. a checklist item id. */
  ref: z.string().check(z.minLength(1)),
  /** Listed where it is already there but is to be left for later: shown with a warning, not ticked. */
  notYet: z.optional(z.literal(true)),
});

/** Reference to a section: shows its facts and its medal/prize checkboxes. */
const sectionEntry = z.object({
  kind: z.literal("section"),
  ref: z.string().check(z.minLength(1)),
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
  id: z.string().check(z.minLength(1)),
  title: z.string().check(z.maxLength(200)),
  /** Free text shown as written (never interpreted as markup). */
  notes: z.string().check(z.maxLength(20000)),
  entries: z.array(entry).check(z.maxLength(300)),
});
export type Substep = z.infer<typeof substep>;

export const step = z.object({
  id: z.string().check(z.minLength(1)),
  title: z.string().check(z.maxLength(200)),
  /** Free text shown as written (never interpreted as markup). */
  notes: z.string().check(z.maxLength(20000)),
  /** Optional placement: a chapter ("1"…"8") and a section of that chapter. */
  chapterId: z.optional(z.string()),
  sectionId: z.optional(z.string()),
  /**
   * The chapter from which the step can be done, when a combined plan has put it in a later one
   * (`chapterId`). Fitting the plans together again starts from here, not from where it was put.
   */
  sinceChapterId: z.optional(z.string()),
  /** And the section of that chapter where its plan had it, if it had one. */
  sinceSectionId: z.optional(z.string()),
  entries: z.array(entry).check(z.maxLength(300)),
  /** Sub-steps, after the step's own checklist (optional; guides from before them have none). */
  substeps: z.optional(z.array(substep).check(z.maxLength(100))),
  /** Present when this step is a stage of the guide's weapon build (work on one weapon). */
  build: z.optional(stage),
  /**
   * Present when this step builds the weapon up into another one. Without such a step, two build
   * steps on different weapons still imply the build-up between them (guides from before it).
   */
  buildUp: z.optional(z.object({ weaponId: z.string() })),
  /**
   * Present when this step prepares side weapons for spheres ahead of time: they are levelled (and
   * filled) here and kept until a later work step on `weaponId` synths them (marked `prepared`).
   */
  prepare: z.optional(
    z.object({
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
    }),
  ),
});
export type Step = z.infer<typeof step>;

/** Start state of a build: a weapon and its current specs (as saved; see `buildStart`). */
export const buildStartShape = z.object({
  weaponId: z.string(),
  level: z.int().check(z.minimum(0), z.maximum(99)),
  abs: z.number().check(z.minimum(0)),
  /** Its stats, durability included. */
  stats,
  sp: z.int().check(z.minimum(0), z.maximum(999)),
  abilities: z.array(abilityId),
  /** Extra SP per level from the matching support character. */
  spBonus: z.int().check(z.minimum(0), z.maximum(1)),
  /** How the start weapon is obtained (for the first line of a generated guide). */
  acquire: z.optional(
    z.custom<import("@/lib/planner/types").Acquire>(
      (v) => typeof v === "object" && v !== null && "kind" in v,
    ),
  ),
});
export type BuildStart = z.infer<typeof buildStartShape>;

/** Stats as saved before durability was one of them (2026-12-11). */
const statsWithoutDu = z.omit(stats, { du: true });
type OldStart = { du: number; stats: z.output<typeof statsWithoutDu> } & Record<string, unknown>;

/**
 * A build start in today's shape (`start`: `buildStartShape`, or a part of it), or as saved before
 * durability was one of the stats, with `du` beside them: read with it moved in, after Attack as
 * the stats are listed. Kept so saved guides, profiles, exports and plan files read.
 */
export function orDuBeside<S extends z.ZodMiniObject<{ stats: typeof stats }>>(start: S) {
  return z.union([
    start,
    z.pipe(
      z.extend(start, { stats: statsWithoutDu, du: stat }),
      z.transform((v) => {
        // What the schema just read (`extend` of a generic object has no type to destructure).
        const {
          du,
          stats: { at, ...others },
          ...rest
        } = v as unknown as OldStart;
        return { ...rest, stats: { at, du, ...others } } as z.output<S>;
      }),
    ),
  ]);
}

/** Start state of a build, older saved ones read too (`orDuBeside`). */
export const buildStart = orDuBeside(buildStartShape);

export const guide = z.object({
  id: z.string().check(z.minLength(1)),
  title: z.string().check(z.minLength(1), z.maxLength(TITLE_MAX)),
  description: z.optional(z.string().check(z.maxLength(2000))),
  /** Built-in guides are generated and read-only; custom guides are the user's. */
  kind: z.enum(["builtin", "custom"]),
  /**
   * A started built-in plan (the user's copy of it): the plan it was copied from and that plan's
   * version at the time. The copy never changes with the app; a different version of the plan
   * today means a newer one is available.
   */
  from: z.optional(
    z.object({
      id: z.string().check(z.minLength(1)),
      version: z.string().check(z.minLength(1)),
    }),
  ),
  /**
   * The collection the guide belongs to: guides made together to be followed together (the plans
   * of a combined plan). My guides lists a collection as one group with one switch.
   */
  collection: z.optional(
    z.object({
      id: z.string().check(z.minLength(1)),
      name: z.string().check(z.minLength(1), z.maxLength(TITLE_MAX)),
      /**
       * How the plans were fitted together (see `combinePlans`): what the Combine tab starts from
       * when the combined plan is edited. Absent on collections saved before it was kept.
       */
      fit: z.optional(
        z.object({
          /** Grinding accepted per chapter, as a share of what the story pays (0.3 = 30%). */
          buffer: z.number().check(z.minimum(0), z.maximum(10)),
          /** What a chapter leaves over is used ahead (`levelAhead`, `makeAhead` and `coinsAhead` together). */
          ahead: z._default(z.boolean(), true),
        }),
      ),
    }),
  ),
  /** Context for build steps (absent for guides without any). */
  build: z.optional(buildStart),
  steps: z.array(step).check(z.maxLength(1000)),
  createdAt: z.optional(z.number()),
  updatedAt: z.optional(z.number()),
});
export type Guide = z.infer<typeof guide>;

/** The built-in main walkthrough's id. */
export const MAIN_GUIDE_ID = "main";

export { newId, stepTickId, substepTickId, textTickId, titleWith } from "./ids";
