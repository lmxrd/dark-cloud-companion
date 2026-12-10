import type { AbilityId, Stats } from "@/lib/schemas";

/** How a weapon enters the plan. */
export type Acquire =
  | { kind: "have" }
  | { kind: "shop"; shop: string; price: number; chapter: number }
  | { kind: "invent"; chapter: number; gilda: number };

/** What having a weapon that way costs in gilda (nothing when it is already had, or not said). */
export const acquireGilda = (a: Acquire | undefined): number =>
  a?.kind === "shop" ? a.price : a?.kind === "invent" ? a.gilda : 0;

/** The first chapter a weapon can be had that way (1 when it is already had). */
export const acquireChapter = (a: Acquire): number => (a.kind === "have" ? 1 : a.chapter);

export interface ItemUse {
  kind: "item";
  /** Synth item name (see `synthItems`). */
  name: string;
  count: number;
  /** Won or found rather than bought (a guide's recipe that wins it at Spheda): costs no gilda. */
  found?: true;
}

export interface SphereUse {
  kind: "sphere";
  recipe: Recipe;
  /**
   * Made earlier (in a guide's prepare step) and kept until now: its levelling and items are counted
   * there, so here it only costs the SP to synth it.
   */
  prepared?: boolean;
  /**
   * With `prepared`: the side weapon was only bought and levelled earlier (the prepare step has it
   * without what its last stage takes, see `unfilled`). Those items go into it here, and are
   * counted here.
   */
  itemsHere?: boolean;
}

export type SynthUse = ItemUse | SphereUse;

/**
 * One stage = one weapon form: level it, synth things onto it, then (if another stage follows)
 * build it up into the next stage's weapon.
 */
export interface Stage {
  weaponId: string;
  /** Level to reach on this form before synthing / building up. Never below the level already held. */
  levelTo: number;
  synths: SynthUse[];
}

/** A weapon prepared from scratch, e.g. a sphere weapon. The last stage is what gets used. */
export interface Recipe {
  acquire: Acquire;
  stages: Stage[];
}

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
  du: number;
  abilities: string[];
  /** The weapon just before the synth. */
  before: { stats: Stats; du: number };
  /** What the synth carries (its gains), even where a stat at its maximum takes less of it. */
  carried: Partial<Stats> & { du?: number };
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
      gains: Partial<Stats>;
      /** Durability it passes on. */
      du: number;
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
      du: number;
      abilities: string[];
      /** The weapon when the stage began (after any build-up into it). */
      start: { level: number; stats: Stats; du: number };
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
