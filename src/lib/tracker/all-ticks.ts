// Every tick id the app can record from the game data (not the ticks of a user's own guides):
// checklist items and medals, the trackers' and the main walkthrough's own step ticks. Used to
// guard released tick ids (see ticks.test.ts and data/released-ticks.json), not by the app itself.
import { allMedals, checklist } from "./data";
import { collectables } from "../game/data";
import { ridepod } from "../game/data/ridepod";
import { tick } from "../game/data/ticks";
import { weapons } from "../game/data/weapons";
import { mainWalkthrough } from "../guide/main";
import { stepTickIds } from "../guide/progress";

export function allTickIds(): string[] {
  return [
    ...new Set([
      ...checklist.map((i) => i.id),
      ...allMedals.map((m) => m.id),
      ...ridepod.parts.map((p) => tick.ridepodPart(p.id)),
      ...ridepod.cores.map((c) => tick.ridepodCore(c.id)),
      ...collectables.monsterClasses.flatMap((c) => [tick.badge(c.id), tick.mastered(c.id)]),
      ...weapons.weapons.filter((w) => w.type === "club").map((w) => tick.weapon(w.id)),
      ...mainWalkthrough.steps.flatMap((s) => stepTickIds(mainWalkthrough, s)),
    ]),
  ].sort();
}
