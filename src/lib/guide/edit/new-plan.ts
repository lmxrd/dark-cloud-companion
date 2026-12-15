import { stateToBuildStart } from "../../planner/to-guide/from-stages";
import { getWeapon } from "../../planner/inputs/sources";
import { freshState } from "../../weapons/mechanics";
import type { Guide } from "../types";
import { emptyGuide } from "./ops";

/** A new plan's start: a fresh Battle Wrench, as the game hands it over. */
export const freshPlanStart = () => stateToBuildStart(freshState(getWeapon("battle-wrench")), 1);

/** A new, empty weapon plan for the editor: its start and no steps yet. */
export const emptyPlan = (): Guide => ({
  ...emptyGuide(""),
  source: "plan",
  build: freshPlanStart(),
  steps: [],
});
