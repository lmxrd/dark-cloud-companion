// What a built-in plan's own page says about it to search engines and to a first-time reader: its
// weapon, where it starts, how many build-ups, when it is done and what it costs, all from the plan.
import { chapterById } from "@/lib/gamedata/checklist/data";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { buildTarget, planVariant } from "./builtin";
import type { Guide } from "../guide/types";
import type { Weapon } from "@/lib/weapons/schemas";
import { derivedFor } from "../guide/view/use-derived";

export interface PlanSummary {
  /** The weapon the plan ends in. */
  weapon: string;
  /** Max's or Monica's. */
  character: Weapon["character"];
  /** The weapon it starts from. */
  start: string;
  /** The weapons on the way, the start and the end included. */
  weapons: string[];
  /** Its variant ("balanced", "gilda-max", "junglejim" or any other). */
  variant?: string;
  /** The chapter of the plan's last step (a main-story chapter's number), when it has one. */
  doneBy?: number;
  abs: number;
  gilda: number;
}

/** A built-in plan's facts, for its title, description and intro. */
export function planSummary(guide: Guide): PlanSummary | undefined {
  const targetId = buildTarget(guide);
  const startId = guide.build?.weaponId;
  if (!targetId || !startId) return undefined;
  const weapons: string[] = [];
  for (const s of guide.steps) {
    for (const id of [s.build?.weaponId, s.buildUp?.weaponId]) {
      if (id && weapons.at(-1) !== id) weapons.push(id);
    }
  }
  if (weapons[0] !== startId) weapons.unshift(startId);
  if (weapons.at(-1) !== targetId) weapons.push(targetId);
  const last = guide.steps.findLast((s) => s.chapterId);
  const chapter = last?.chapterId ? chapterById.get(last.chapterId) : undefined;
  const { total } = derivedFor(guide);
  const target = getWeapon(targetId);
  return {
    weapon: target.name,
    character: target.character,
    start: getWeapon(startId).name,
    weapons: weapons.map((id) => getWeapon(id).name),
    variant: planVariant(guide.id),
    doneBy: chapter?.phase === "main" ? chapter.number : undefined,
    abs: total.abs,
    gilda: total.gilda,
  };
}
