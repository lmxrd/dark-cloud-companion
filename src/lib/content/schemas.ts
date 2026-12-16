// What the player keeps and shares (content version 4): guides, which are notes placed on the
// story; plans, which build a weapon; collections, which join guides and plans to be followed
// together; and maps the player has drawn. The story itself (chapters, sections, floors, what each holds, each floor's medals) is
// the game database's, never part of any of them. Built-in and the player's own guides and plans
// share these shapes: the app knows a built-in one by where it loaded it from.
import * as z from "zod/mini";
import { BuildStartShape, NoteBlock } from "@/lib/guide/types";
import { Recipe, Stage } from "@/lib/planner/types";
import { TITLE_MAX } from "@/lib/guide/ids";
import { APP_ID, OLD_APP_ID } from "@/lib/app/names";
import { MapData } from "@/lib/maps/schema";

export const CONTENT_VERSION = 4;

const Id = z.string().check(z.minLength(1), z.maxLength(200), z.regex(/^[^:]+$/));
const Title = z.string().check(z.minLength(1), z.maxLength(TITLE_MAX));

/**
 * A note: free text, the game things it points at, and whether it is a step to tick off. Its tick
 * is its own (`n:<guide>:<note>`, or `p:<plan>:<step>:<note>` on a plan's step); the things in
 * `refs` keep their own ticks, shared by everything that shows them.
 */
export const Note = z.object({
  id: Id,
  title: z.optional(z.string().check(z.maxLength(200))),
  /** Shown as written, never read as markup. */
  text: z.string().check(z.maxLength(20000)),
  /** More text or code blocks after it, in order (a guide's notes; plans keep to `text`). */
  blocks: z.optional(z.array(NoteBlock).check(z.maxLength(50))),
  /** Game things it points at by their database ids: checklist items, sections (a floor's facts and medals). */
  refs: z.optional(z.array(z.string().check(z.minLength(1))).check(z.maxLength(300))),
  /** A step to tick off rather than only a note. */
  tickable: z.optional(z.literal(true)),
});
export type Note = z.infer<typeof Note>;

/**
 * Where a guide's note sits on the story, by database ids: under a chapter's heading, on a
 * section's card (a story moment, a dungeon floor or a boss fight), between a section and the
 * next, or just before a section (an introduction to the floors that follow). Without one it is
 * not tied to a place.
 */
export const Place = z.union([
  z.strictObject({ chapterId: z.string().check(z.minLength(1)) }),
  z.strictObject({ sectionId: z.string().check(z.minLength(1)) }),
  z.strictObject({ afterSectionId: z.string().check(z.minLength(1)) }),
  z.strictObject({ beforeSectionId: z.string().check(z.minLength(1)) }),
]);
export type Place = z.infer<typeof Place>;

export const GuideNote = z.extend(Note, { at: z.optional(Place) });
export type GuideNote = z.infer<typeof GuideNote>;

/** A guide: notes placed on the story. */
export const Guide = z.object({
  id: Id,
  title: Title,
  description: z.optional(z.string().check(z.maxLength(2000))),
  author: z.optional(Title),
  notes: z.array(GuideNote).check(z.maxLength(3000)),
  createdAt: z.optional(z.number()),
  updatedAt: z.optional(z.number()),
});
export type Guide = z.infer<typeof Guide>;

/** The weapon work of a plan's step. */
export const Work = z.discriminatedUnion("kind", [
  /** Work on one weapon: level it and synth onto it. */
  z.object({ kind: z.literal("build"), stage: Stage }),
  /** Build the weapon up into another one. */
  z.object({ kind: z.literal("buildUp"), weaponId: z.string() }),
  /**
   * Side weapons made ahead of time for a later work step on `weaponId`, which synths them
   * (marked `prepared`).
   */
  z.object({ kind: z.literal("prepare"), weaponId: z.string(), recipes: z.array(Recipe) }),
]);
export type Work = z.infer<typeof Work>;

export const PlanStep = z.object({
  id: Id,
  title: z.optional(z.string().check(z.maxLength(200))),
  /** The chapter it is done in ("1"…"8"). */
  chapterId: z.string().check(z.minLength(1)),
  /** The section after which it can first be done (absent: from the chapter's start). */
  sectionId: z.optional(z.string().check(z.minLength(1))),
  work: Work,
  notes: z.optional(z.array(Note).check(z.maxLength(1000))),
});
export type PlanStep = z.infer<typeof PlanStep>;

/** A plan: the steps that build one weapon from a start weapon. */
export const Plan = z.object({
  id: Id,
  title: Title,
  description: z.optional(z.string().check(z.maxLength(2000))),
  author: z.optional(Title),
  /** The weapon the plan finishes. */
  target: z.string().check(z.minLength(1)),
  /** Its kind ("balanced", "gilda-max", …): its column in the weapon builds table. */
  variant: z.optional(z.string().check(z.regex(/^[a-z0-9-]+$/))),
  start: BuildStartShape,
  steps: z.array(PlanStep).check(z.maxLength(1000)),
  createdAt: z.optional(z.number()),
  updatedAt: z.optional(z.number()),
});
export type Plan = z.infer<typeof Plan>;

/** How a collection's plans are placed on the story. */
export const Combine = z.discriminatedUnion("mode", [
  /** Every step where its plan put it. */
  z.object({ mode: z.literal("as-is") }),
  /** Steps moved so that no chapter needs more grinding than allowed (Combine plans). */
  z.object({
    mode: z.literal("fit"),
    /** Grinding allowed per chapter, as a share of what the story pays (0.3 = 30%). */
    grinding: z.number().check(z.minimum(0), z.maximum(10)),
    /** A chapter's unused ABS and gilda buy coins, levels and side weapons ahead. */
    useLeftover: z.boolean(),
  }),
]);
export type Combine = z.infer<typeof Combine>;

/** Guides and plans followed together. The plans themselves are never copied or changed by it. */
export const Collection = z.object({
  id: Id,
  name: Title,
  guideIds: z.array(z.string()).check(z.maxLength(200)),
  planIds: z.array(z.string()).check(z.maxLength(200)),
  combine: Combine,
});
export type Collection = z.infer<typeof Collection>;

/** What a map shows: a town and its things (pins), or only a town's Georama layout (a shape for each part, no pins). */
export const MapKind = z.enum(["town", "georama"]);
export type MapKind = z.infer<typeof MapKind>;

/** A map the player has drawn. */
export const DrawnMap = z.object({
  id: Id,
  name: Title,
  kind: MapKind,
  /** What it is a map of, by its database id: a town, for both kinds so far; none for a map drawn freely. */
  place: z.optional(z.string().check(z.minLength(1), z.maxLength(100))),
  map: MapData,
});
export type DrawnMap = z.infer<typeof DrawnMap>;

/**
 * One row of what the player follows, in the order Home, Tracking and the Guides page show them:
 * the story, a guide, a plan or a collection, each switched on or off.
 */
export const Followed = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("story"), on: z.boolean() }),
  z.object({ kind: z.enum(["guide", "plan", "collection"]), id: z.string(), on: z.boolean() }),
]);
export type Followed = z.infer<typeof Followed>;

const Listed = <T extends z.ZodMiniType>(t: T) => z.optional(z.array(t).check(z.maxLength(500)));

/** The `app` of a file: the app's name, or its old one in a file written before it was renamed. */
export const AppId = z.enum([APP_ID, OLD_APP_ID]);
export type AppId = z.infer<typeof AppId>;

/** The file guides, plans, collections and maps are shared in (any list may be left out or empty). */
export const ContentFile = z.object({
  app: AppId,
  kind: z.literal("content"),
  version: z.literal(CONTENT_VERSION),
  guides: Listed(Guide),
  plans: Listed(Plan),
  /** Each names guides and plans in this file by id. */
  collections: Listed(Collection),
  maps: Listed(DrawnMap),
});
export type ContentFile = z.infer<typeof ContentFile>;

/** A content file of `content`, the lists left out when empty. */
export function contentFile(content: {
  guides?: Guide[];
  plans?: Plan[];
  collections?: Collection[];
  maps?: DrawnMap[];
}): ContentFile {
  return {
    app: APP_ID,
    kind: "content",
    version: CONTENT_VERSION,
    ...(content.guides?.length ? { guides: content.guides } : {}),
    ...(content.plans?.length ? { plans: content.plans } : {}),
    ...(content.collections?.length ? { collections: content.collections } : {}),
    ...(content.maps?.length ? { maps: content.maps } : {}),
  };
}

/** Tick ids of a guide's note, a plan's step and a note on a plan's step. */
export const noteTick = (guideId: string, noteId: string) => `n:${guideId}:${noteId}`;
export const planStepTick = (planId: string, stepId: string) => `p:${planId}:${stepId}`;
