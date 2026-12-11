// A plan's stages as a guide, placed on the story, with the guide passes run over it.
import { chapterIdOf } from "@/lib/gamedata/planner";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { buildUpSection, type PlacedStage } from "@/lib/planner/story/timeline";
import type { Acquire, Stage } from "@/lib/planner/types";
import type { WeaponState } from "@/lib/weapons/mechanics";
import { tidySpheres } from "./tidy";
import { dropIdleSteps } from "./idle";
import { joinSameSection } from "./join";
import { levelsForItems } from "./levels";
import { placeOnSections } from "./sections";
import { newGuideId } from "../../guide/edit/ops";
import { splitStepsEarly, splitWithinChapters, type SplitBudget } from "./split";
import type { BuildStart, Guide, Step } from "../../guide/types";
import { num } from "@/lib/app/format";
import { simulatePlan } from "@/lib/planner/simulate";
import { STAT_KEYS } from "@/lib/weapons/stat-keys";

export function stateToBuildStart(s: WeaponState, spBonus: number, acquire?: Acquire): BuildStart {
  return {
    weaponId: s.weaponId,
    level: s.level,
    abs: s.abs,
    stats: { ...s.stats },
    sp: s.sp,
    abilities: [...s.abilities],
    spBonus: spBonus ? 1 : 0,
    ...(acquire ? { acquire } : {}),
  };
}

/**
 * Whether two stages on one weapon can be one step: a step levels before its synths, and a
 * sphere's Attack depends on the weapon's Attack when it goes in, so where the later stage levels
 * after the earlier one's synths the step is kept only when the weapon comes out of it at least
 * as strong, in every stat and SP, and as valid (the plan stays what was simulated, or better).
 */
function asStrong(
  start: WeaponState,
  spBonus: number,
  before: Stage[],
  stage: Stage,
  merged: Stage,
): boolean {
  const prev = before.at(-1)!;
  if (prev.synths.length === 0 || stage.levelTo <= prev.levelTo) return true;
  const apart = simulatePlan(start, { stages: [...before, stage] }, { spBonus });
  const one = simulatePlan(start, { stages: [...before.slice(0, -1), merged] }, { spBonus });
  return (
    one.errors.length <= apart.errors.length &&
    one.state.sp >= apart.state.sp &&
    STAT_KEYS.every((k) => one.state.stats[k] >= apart.state.stats[k])
  );
}

/**
 * Turns a plan's stages into a guide: a step per stage (the work on one weapon) and a separate step
 * for each build-up into the next weapon. Each is placed at the section `placement` gives (with a
 * note on ABS to grind); a build-up waits for the enemies the next weapon needs defeated. Then the
 * guide passes: the split of work into earlier steps (with `splitEarly`), the side weapons' items
 * shared out the tidy way (`tidySpheres`) and levels for items where cheaper (`levelsForItems`),
 * idle steps dropped, each step to its section, and work on one weapon at one section joined
 * (`joinSameSection`).
 */
export function stagesToGuide(args: {
  id?: string;
  title: string;
  description?: string;
  stages: Stage[];
  start: WeaponState;
  spBonus: number;
  acquire?: Acquire;
  kind?: Guide["kind"];
  createdAt?: number;
  /** Where each stage falls in the story (`placeResult` in planner/timeline). */
  placement: PlacedStage[];
  /** Story plans: do what can be done earlier on a weapon in an earlier step (`splitStepsEarly`). */
  splitEarly?: SplitBudget;
}): Guide {
  if (!args.stages.length) throw new Error("no plan to convert");
  // Work on one weapon that falls in the same chapter is one step: merge consecutive stages on the
  // same weapon placed in the same chapter (the later one's level and placement win), where the
  // weapon comes out as strong (`asStrong`).
  const stages: Stage[] = [];
  const placements: PlacedStage[] = [];
  args.stages.forEach((stage, i) => {
    const placed = args.placement[i];
    const prev = stages.at(-1);
    const prevPlaced = placements.at(-1);
    const merged = prev && {
      weaponId: stage.weaponId,
      levelTo: Math.max(prev.levelTo, stage.levelTo),
      synths: [...prev.synths, ...stage.synths],
    };
    if (
      prev &&
      merged &&
      prev.weaponId === stage.weaponId &&
      prevPlaced?.chapter === placed.chapter &&
      asStrong(args.start, args.spBonus, stages, stage, merged)
    ) {
      stages[stages.length - 1] = merged;
      placements[placements.length - 1] = {
        ...placed,
        grindAbs: placed.grindAbs + prevPlaced.grindAbs,
        grindGilda: placed.grindGilda + prevPlaced.grindGilda,
      };
      return;
    }
    stages.push(stage);
    placements.push(placed);
  });
  // Step ids name what is done (weapon and level, or the build-up target), not its position, so a
  // step's tick stays with what was done when the plan is regenerated, and drops away when it's gone.
  const used = new Set<string>();
  const uniqueId = (base: string) => {
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    return id;
  };
  const steps: Step[] = [];
  stages.forEach((stage, i) => {
    const placed = placements[i];
    // An empty last stage only marks the weapon the build ends in: the build-up step says it.
    const emptyEnd =
      i === stages.length - 1 && i > 0 && stage.levelTo === 0 && stage.synths.length === 0;
    if (!emptyEnd)
      steps.push({
        id: uniqueId(`${stage.weaponId}+${stage.levelTo}`),
        title: getWeapon(stage.weaponId).name,
        notes: [
          placed.grindAbs &&
            `Grind about ${num(placed.grindAbs)} ABS more than the story gives by this point.`,
          placed.grindGilda &&
            `Farm about ${num(placed.grindGilda)} gilda more than the story pays by this point.`,
        ]
          .filter(Boolean)
          .join(" "),
        chapterId: chapterIdOf(placed.chapter),
        sectionId: placed.sectionId,
        entries: [],
        build: stage,
      });
    // A next stage on the same weapon continues it (an in-between step): no build-up yet.
    const next = stages[i + 1];
    if (!next || next.weaponId === stage.weaponId) return;
    const at = buildUpSection(placed.sectionId, next.weaponId);
    steps.push({
      id: uniqueId(`to-${next.weaponId}`),
      title: `${getWeapon(stage.weaponId).name} → ${getWeapon(next.weaponId).name}`,
      notes: "",
      chapterId: chapterIdOf(at.chapter),
      sectionId: at.sectionId,
      entries: [],
      buildUp: { weaponId: next.weaponId },
    });
  });
  const guide: Guide = {
    id: args.id ?? newGuideId(),
    title: args.title,
    ...(args.description ? { description: args.description } : {}),
    kind: args.kind ?? "custom",
    build: stateToBuildStart(args.start, args.spBonus, args.acquire),
    steps,
    createdAt: args.createdAt ?? Date.now(),
    updatedAt: args.createdAt ?? Date.now(),
  };
  const split = args.splitEarly ? splitStepsEarly(guide, args.splitEarly) : guide;
  // After the split, which can bring copies of one side weapon together in a step.
  const tidied = levelsForItems(tidySpheres(split));
  // The split may have moved work into a step that had none; then each step to the point in its
  // chapter where what it uses can be had (the passes before only know chapters).
  const placed = placeOnSections(dropIdleSteps(tidied));
  // And what of a step can be had earlier in its chapter than the rest, into a step there; last,
  // work on one weapon at one point of the story joined, as Combine plans would join it.
  return joinSameSection(args.splitEarly ? splitWithinChapters(placed, args.splitEarly) : placed);
}
