// The model guides and plans are shown and edited in: an ordered list of steps, each pinned to a
// chapter/section, with a checklist of entries, and maybe one stage of a weapon build. Never stored:
// the story's walkthrough is built in it from the game data, and the guides and plans the player
// keeps (content/schemas.ts) are seen in it (content/view.ts) and saved back from it.
import * as z from "zod/mini";
import { AbilityId, Stat, Stats } from "@/lib/weapons/schemas";
import { Acquire, Recipe, Stage } from "@/lib/planner/types";
import { TITLE_MAX } from "./ids";

/** Free-text checklist line; ticked per guide. */
const TextEntry = z.object({
  kind: z.literal("text"),
  id: z.string().check(z.minLength(1)),
  text: z.string().check(z.maxLength(500)),
});
export type TextEntry = z.infer<typeof TextEntry>;

/** Reference to a data item (collectable, Ridepod part, …); its tick is shared by every guide. */
const ItemEntry = z.object({
  kind: z.literal("item"),
  /** Id of the referenced item, e.g. a checklist item id. */
  ref: z.string().check(z.minLength(1)),
  /** Listed where it is already there but is to be left for later: shown with a warning, not ticked. */
  notYet: z.optional(z.literal(true)),
});
export type ItemEntry = z.infer<typeof ItemEntry>;

/** Reference to a section: shows its facts and its medal/prize checkboxes. */
const SectionEntry = z.object({
  kind: z.literal("section"),
  ref: z.string().check(z.minLength(1)),
});
export type SectionEntry = z.infer<typeof SectionEntry>;

export const Entry = z.discriminatedUnion("kind", [TextEntry, ItemEntry, SectionEntry]);
export type Entry = z.infer<typeof Entry>;

/**
 * A sub-step of a step: text and a checklist only (never weapon work, which stays one step per
 * stage). Ticked like the step's own entries; one without entries has a tick of its own.
 */
export const Substep = z.object({
  id: z.string().check(z.minLength(1)),
  title: z.string().check(z.maxLength(200)),
  /** Free text shown as written (never interpreted as markup). */
  notes: z.string().check(z.maxLength(20000)),
  entries: z.array(Entry).check(z.maxLength(300)),
});
export type Substep = z.infer<typeof Substep>;

/**
 * A block of a note after its text: more text, or a code block, shown in a fixed-width font as
 * written (a map drawn in characters, a table lined up in columns). Neither is read as markup.
 */
export const NoteBlock = z.strictObject({
  kind: z.enum(["text", "code"]),
  text: z.string().check(z.maxLength(20000)),
});
export type NoteBlock = z.infer<typeof NoteBlock>;

export const Step = z.object({
  id: z.string().check(z.minLength(1)),
  title: z.string().check(z.maxLength(200)),
  /** Free text shown as written (never interpreted as markup). */
  notes: z.string().check(z.maxLength(20000)),
  /** A guide's note's blocks after its text (`NoteBlock`). */
  blocks: z.optional(z.array(NoteBlock).check(z.maxLength(50))),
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
  /** A guide's note on the section's own card rather than after it. */
  onSection: z.optional(z.literal(true)),
  /** A guide's note just before the section rather than after it. */
  beforeSection: z.optional(z.literal(true)),
  /**
   * Whether the step has a tick of its own (a guide's note: whether it is tickable). Absent: a
   * build step, or one with nothing else to tick (`hasOwnTick`).
   */
  ownTick: z.optional(z.boolean()),
  entries: z.array(Entry).check(z.maxLength(300)),
  /** Sub-steps, after the step's own checklist (optional; guides from before them have none). */
  substeps: z.optional(z.array(Substep).check(z.maxLength(100))),
  /**
   * Present when this step is a stage of the guide's weapon build (work on one weapon); its stats
   * and costs are derived, never stored.
   */
  build: z.optional(Stage),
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
      recipes: z.array(Recipe),
    }),
  ),
});
export type Step = z.infer<typeof Step>;

/** Start state of a build: a weapon and its current specs (as saved; see `BuildStart`). */
export const BuildStartShape = z.object({
  weaponId: z.string(),
  level: z.int().check(z.minimum(0), z.maximum(99)),
  abs: z.number().check(z.minimum(0)),
  /** Its stats, durability included. */
  stats: Stats,
  sp: z.int().check(z.minimum(0), z.maximum(999)),
  abilities: z.array(AbilityId),
  /** Extra SP per level from the matching support character. */
  spBonus: z.int().check(z.minimum(0), z.maximum(1)),
  /** How the start weapon is obtained (for the first line of a generated guide). */
  acquire: z.optional(Acquire),
});
export type BuildStartShape = z.infer<typeof BuildStartShape>;

/** Stats as saved before durability was one of them (2026-12-11). */
const StatsWithoutDu = z.omit(Stats, { du: true });
type StatsWithoutDu = z.infer<typeof StatsWithoutDu>;
type OldStart = { du: number; stats: StatsWithoutDu } & Record<string, unknown>;

/**
 * A build start in today's shape (`start`: `BuildStartShape`, or a part of it), or as saved before
 * durability was one of the stats, with `du` beside them: read with it moved in, after Attack as
 * the stats are listed. Kept so players' guides, profiles and exports saved before 2026-12-11 read,
 * and the released plans (`compat/released.ts`); to be removed with those (issue #35).
 */
export function orDuBeside<S extends z.ZodMiniObject<{ stats: typeof Stats }>>(start: S) {
  return z.union([
    start,
    z.pipe(
      z.extend(start, { stats: StatsWithoutDu, du: Stat }),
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
export const BuildStart = orDuBeside(BuildStartShape);
export type BuildStart = z.infer<typeof BuildStart>;

export const Guide = z.object({
  id: z.string().check(z.minLength(1)),
  title: z.string().check(z.minLength(1), z.maxLength(TITLE_MAX)),
  description: z.optional(z.string().check(z.maxLength(2000))),
  /** Who wrote the guide, by name (absent: not said). Not set or shown by the app yet. */
  author: z.optional(z.string().check(z.minLength(1), z.maxLength(TITLE_MAX))),
  /** Built-in guides are generated and read-only; custom guides are the user's. */
  kind: z.enum(["builtin", "custom"]),
  /**
   * The ticks of its steps are `<tick>:<step>[:<entry>]`: `n:<guide>` for a guide's notes,
   * `p:<plan>` for a plan's steps (absent: `g:<id>`, the story's walkthrough and drafts).
   */
  tick: z.optional(z.string()),
  /** What it shows: the story, a guide's notes or a plan (absent: a draft not yet saved). */
  source: z.optional(z.enum(["story", "guide", "plan"])),
  /** The collection it is followed in (shown as one group with one switch). */
  collection: z.optional(
    z.object({
      id: z.string().check(z.minLength(1)),
      name: z.string().check(z.minLength(1), z.maxLength(TITLE_MAX)),
    }),
  ),
  /** Context for build steps (absent for guides without any). */
  build: z.optional(BuildStart),
  steps: z.array(Step).check(z.maxLength(1000)),
  createdAt: z.optional(z.number()),
  updatedAt: z.optional(z.number()),
});
export type Guide = z.infer<typeof Guide>;

/** The built-in main walkthrough's id. */
export const MAIN_GUIDE_ID = "main";

export {
  newId,
  stepTickId,
  substepTickId,
  textTickId,
  tickBase,
  titleWith,
  type TickOwner,
} from "./ids";
