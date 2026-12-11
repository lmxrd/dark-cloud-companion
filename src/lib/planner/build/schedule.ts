// The route schedule (`BuildOptions.schedule`; design in .local/planner/route-schedule.md): which
// weapon on the route a plan holds at the end of each chapter, set before the plan is built. The
// weapon held must be good enough for the next chapter's enemies (`attackGoal`: four of its full
// combos for the median enemy of its first floor, Attack alone); the builder works toward it, grinding in that chapter when the
// story's pay falls short, and spreads the rest of the work by each chapter's pay as before.
import { firstFloorGoal } from "@/lib/weapons/goals";
import { killChapter } from "./dates";
import { getWeapon } from "../inputs/sources";

/**
 * The Attack `chapter` calls for from a weapon of `weaponId`'s kind and combo: its first floor's
 * middle enemy (the median) within four full combos (`GOAL_COMBOS`; three until 2026-12-11; asked for 2026-12-11: a weapon is strong enough
 * for a chapter when it manages its first floor; it grows through the chapter). Read from the table
 * the game-data export works out (`goals.ts`), so that the planner does not load the bestiary.
 */
export const attackGoal = (weaponId: string, chapter: number) => firstFloorGoal(weaponId, chapter);

/** A route weapon can be had in `chapter`: every build-up up to it has its kills by then. */
const reachable = (route: readonly string[], from: number, i: number, chapter: number) =>
  route.slice(from + 1, i + 1).every((id) => killChapter(id) <= chapter);

/**
 * The milestones of a plan: for each chapter from `startChapter` to the last but one before
 * `finishBy` (index = chapter), the index in `route` of the weapon to hold at its end. It is the
 * first weapon from the one before that the next chapter's enemies find good enough (its maximum
 * Attack at least `attackGoal`) and that can be had by then; when none can, the furthest that can.
 * Never before the weapon held at the start (`startAt`) or the milestone before.
 */
export function milestones(
  route: readonly string[],
  startAt: number,
  startChapter: number,
  finishBy: number,
): number[] {
  const out: number[] = [];
  let at = startAt;
  for (let c = startChapter; c < finishBy; c++) {
    let furthest = at;
    let pick: number | undefined;
    for (let i = at; i < route.length; i++) {
      if (!reachable(route, startAt, i, c)) break;
      furthest = i;
      if (getWeapon(route[i]).maxStats.at >= attackGoal(route[i], c + 1)) {
        pick = i;
        break;
      }
    }
    at = pick ?? furthest;
    out[c] = at;
  }
  return out;
}
