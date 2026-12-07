import { chapters } from "@/lib/data";
import { enemyChapter, stageResourceChapter } from "@/lib/planner/timeline";
import type { PlanResult } from "@/lib/planner/plan";
import { getWeapon } from "@/lib/planner/sources";
import { buildUpSection, type PlacedStage } from "@/lib/planner/timeline";
import type { Acquire } from "@/lib/planner/types";
import type { WeaponState } from "@/lib/weapons/mechanics";
import { prepareSpheresEarly } from "./prepare";
import { tidySpheres } from "./tidy";
import { dropIdleSteps } from "./idle";
import { levelsForItems } from "./levels";
import { placeOnSections } from "./sections";
import { newGuideId } from "./ops";
import { splitStepsEarly, splitWithinChapters, type SplitBudget } from "./split";
import type { BuildStart, Guide, Step } from "./types";
import { num } from "@/lib/format";

const chapterIdOf = (n: number) => chapters.find((c) => c.number === n)?.id;

export function stateToBuildStart(s: WeaponState, spBonus: number, acquire?: Acquire): BuildStart {
  return {
    weaponId: s.weaponId,
    level: s.level,
    abs: s.abs,
    stats: { ...s.stats },
    du: s.du,
    sp: s.sp,
    abilities: [...s.abilities],
    spBonus: spBonus ? 1 : 0,
    ...(acquire ? { acquire } : {}),
  };
}

/**
 * Turns a planner result into a guide: a step per stage (the work on one weapon) and a separate step
 * for each build-up into the next weapon. Each is placed in the earliest workable chapter, or at the
 * section `placement` gives (with a note on ABS to grind); a build-up waits for the enemies the next
 * weapon needs defeated.
 */
export function planResultToGuide(args: {
  id?: string;
  title: string;
  description?: string;
  result: PlanResult;
  start: WeaponState;
  spBonus: number;
  acquire?: Acquire;
  kind?: Guide["kind"];
  createdAt?: number;
  /** Where each stage falls in the story (see planner/timeline); without it, steps get a chapter only. */
  placement?: PlacedStage[];
  /**
   * Every step in this chapter, whatever its items need: for a plan outside the story (everything
   * unlocked, as at the end of the game), where the chapter an item is first sold in means nothing.
   */
  chapter?: number;
  /** Level the side weapons for spheres in earlier chapters (prepare steps, see `prepareSpheresEarly`). */
  prepareSpheres?: boolean;
  /** Story plans: do what can be done earlier on a weapon in an earlier step (`splitStepsEarly`). */
  splitEarly?: SplitBudget;
  /**
   * Share the items of a step's copies of one side weapon out the tidy way (`tidySpheres`), and
   * level side weapons instead of buying items for their build-ups where that is cheaper
   * (`levelsForItems`).
   */
  tidySpheres?: boolean;
}): Guide {
  const { result } = args;
  if (!result.plan || !result.chain) throw new Error("no plan to convert");
  // Work on one weapon that falls in the same chapter is one step: merge consecutive stages on the
  // same weapon placed in the same chapter (the later one's level and placement win).
  const stages: typeof result.plan.stages = [];
  const placements: (PlacedStage | undefined)[] = [];
  result.plan.stages.forEach((stage, i) => {
    const placed = args.placement?.[i];
    const prev = stages.at(-1);
    const prevPlaced = placements.at(-1);
    if (
      prev &&
      prev.weaponId === stage.weaponId &&
      placed &&
      prevPlaced?.chapter === placed.chapter
    ) {
      stages[stages.length - 1] = {
        weaponId: stage.weaponId,
        levelTo: Math.max(prev.levelTo, stage.levelTo),
        synths: [...prev.synths, ...stage.synths],
      };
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
  let chapter = 1;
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
    chapter = Math.max(chapter, stageResourceChapter(stage));
    // An empty last stage only marks the weapon the build ends in: the build-up step says it.
    const emptyEnd =
      i === stages.length - 1 && i > 0 && stage.levelTo === 0 && stage.synths.length === 0;
    if (!emptyEnd)
      steps.push({
        id: uniqueId(`${stage.weaponId}+${stage.levelTo}`),
        title: getWeapon(stage.weaponId).name,
        notes: [
          placed?.grindAbs &&
            `Grind about ${num(placed.grindAbs)} ABS more than the story gives by this point.`,
          placed?.grindGilda &&
            `Farm about ${num(placed.grindGilda)} gilda more than the story pays by this point.`,
        ]
          .filter(Boolean)
          .join(" "),
        chapterId: chapterIdOf(args.chapter ?? (placed ? placed.chapter : Math.min(chapter, 8))),
        ...(placed && !args.chapter ? { sectionId: placed.sectionId } : {}),
        entries: [],
        build: stage,
      });
    // A next stage on the same weapon continues it (an in-between step): no build-up yet.
    const next = stages[i + 1];
    if (!next || next.weaponId === stage.weaponId) return;
    const kills = getWeapon(next.weaponId).requiresKills;
    chapter = Math.max(chapter, ...kills.map((e) => enemyChapter.get(e) ?? 8));
    const at = placed ? buildUpSection(placed.sectionId, next.weaponId) : undefined;
    steps.push({
      id: uniqueId(`to-${next.weaponId}`),
      title: `${getWeapon(stage.weaponId).name} → ${getWeapon(next.weaponId).name}`,
      notes: "",
      chapterId: chapterIdOf(args.chapter ?? (at ? at.chapter : Math.min(chapter, 8))),
      ...(at && !args.chapter ? { sectionId: at.sectionId } : {}),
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
  const tidied = args.tidySpheres ? levelsForItems(tidySpheres(split)) : split;
  const prepared = args.prepareSpheres ? prepareSpheresEarly(tidied) : tidied;
  // The split may have moved work into a step that had none; then each step to the point in its
  // chapter where what it uses can be had (the passes before only know chapters).
  const placed = placeOnSections(dropIdleSteps(prepared));
  // And what of a step can be had earlier in its chapter than the rest, into a step there.
  return args.splitEarly ? splitWithinChapters(placed, args.splitEarly) : placed;
}
