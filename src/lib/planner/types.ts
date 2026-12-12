// A weapon build's parts, as plans and guides store them: schemas, with their types inferred.
import * as z from "zod/mini";
import type { AbilityId, Stats } from "@/lib/weapons/schemas";

/** A chapter of the story, 1 to 8. */
const Chapter = z.int().check(z.minimum(1), z.maximum(8));
type Chapter = z.infer<typeof Chapter>;
/** An amount of gilda. */
const Gilda = z.number().check(z.minimum(0));
type Gilda = z.infer<typeof Gilda>;

/** How a weapon enters the plan. */
export const Acquire = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("have") }),
  z.object({ kind: z.literal("shop"), shop: z.string(), price: Gilda, chapter: Chapter }),
  z.object({ kind: z.literal("invent"), chapter: Chapter, gilda: Gilda }),
]);
export type Acquire = z.infer<typeof Acquire>;

/** What having a weapon that way costs in gilda (nothing when it is already had, or not said). */
export const acquireGilda = (a: Acquire | undefined): number =>
  a?.kind === "shop" ? a.price : a?.kind === "invent" ? a.gilda : 0;

/** The first chapter a weapon can be had that way (1 when it is already had). */
export const acquireChapter = (a: Acquire): number => (a.kind === "have" ? 1 : a.chapter);

export const ItemUse = z.object({
  kind: z.literal("item"),
  /** Synth item name (see `synthItems`). */
  name: z.string(),
  count: z.int().check(z.minimum(1)),
  /** Won or found rather than bought (a guide's recipe that wins it at Spheda): costs no gilda. */
  found: z.optional(z.literal(true)),
});
export type ItemUse = z.infer<typeof ItemUse>;

const SphereUse = z.object({
  kind: z.literal("sphere"),
  get recipe(): typeof Recipe {
    return Recipe;
  },
  /**
   * Made earlier (in a guide's prepare step) and kept until now: its levelling and items are counted
   * there, so here it only costs the SP to synth it.
   */
  prepared: z.optional(z.boolean()),
  /**
   * With `prepared`: the side weapon was only bought and levelled earlier (the prepare step has it
   * without what its last stage takes, see `unfilled`). Those items go into it here, and are
   * counted here.
   */
  itemsHere: z.optional(z.boolean()),
});
export type SphereUse = z.infer<typeof SphereUse>;

export const SynthUse = z.discriminatedUnion("kind", [ItemUse, SphereUse]);
export type SynthUse = z.infer<typeof SynthUse>;

/**
 * One stage = one weapon form: level it, synth things onto it, then (if another stage follows)
 * build it up into the next stage's weapon.
 */
export const Stage = z.object({
  weaponId: z.string(),
  /** Level to reach on this form before synthing / building up. Never below the level already held. */
  levelTo: z.int().check(z.minimum(0), z.maximum(99)),
  get synths(): z.ZodMiniArray<typeof SynthUse> {
    return z.array(SynthUse);
  },
});
export type Stage = z.infer<typeof Stage>;

/** A weapon prepared from scratch, e.g. a sphere weapon. The last stage is what gets used. */
export const Recipe = z.object({
  acquire: Acquire,
  get stages(): z.ZodMiniArray<typeof Stage> {
    return z.array(Stage).check(z.minLength(1));
  },
});
export type Recipe = z.infer<typeof Recipe>;

export interface Plan {
  stages: Stage[];
}

export interface Cost {
  abs: number;
  gilda: number;
  /** Number of discrete player actions (level blocks, synth batches, build-ups, acquisitions). */
  steps: number;
}

/** The weapon right after one synth (see `LogEntry`). */
export interface AfterSynth {
  /** Position of the synth in its stage's `synths`. */
  at: number;
  sp: number;
  stats: Stats;
  abilities: string[];
  /** The weapon just before the synth. */
  before: { stats: Stats };
  /** What the synth carries (its gains), even where a stat at its maximum takes less of it. */
  carried: Partial<Stats>;
}

export type LogEntry =
  | { type: "acquire"; weaponId: string; acquire: Acquire; depth: number }
  | { type: "level"; weaponId: string; from: number; to: number; abs: number; depth: number }
  | {
      type: "item";
      name: string;
      count: number;
      sp: number;
      gilda: number;
      after: AfterSynth;
      depth: number;
    }
  | {
      type: "sphere";
      weaponId: string;
      level: number;
      sp: number;
      /** The stats it passes on, durability included. */
      gains: Partial<Stats>;
      /** Abilities it passes on. */
      abilities: AbilityId[];
      after: AfterSynth;
      depth: number;
    }
  | { type: "buildup"; from: string; to: string; depth: number }
  /** Snapshot after a stage's level-ups and synths, just before any build-up. */
  | {
      type: "state";
      weaponId: string;
      level: number;
      sp: number;
      stats: Stats;
      abilities: string[];
      /** The weapon when the stage began (after any build-up into it). */
      start: { level: number; stats: Stats };
      depth: number;
    };

export interface SimulationResult {
  cost: Cost;
  log: LogEntry[];
  /** Rule violations; an empty list means the plan is valid. */
  errors: string[];
  /** Per top-level stage: its own errors and cost (only set by `simulatePlan`). */
  stages?: { errors: string[]; cost: Cost }[];
}
