import { describe, expect, it } from "vitest";
import { collectables } from "@/lib/gamedata";
import { tick } from "@/lib/gamedata/checklist/ticks";
import { monsterProgress, sphedaMedals, sphedaProgress } from "./reference";
import { badgePath, firstForm } from "@/lib/minigames/monsters";

describe("database home tracker counts", () => {
  it("counts a badge and a mastery per monster class", () => {
    const classes = collectables.monsterClasses;
    expect(monsterProgress({}).total).toBe(classes.length * 2);
    expect(
      monsterProgress({ [tick.badge(classes[0].id)]: true, [tick.mastered(classes[0].id)]: true })
        .done,
    ).toBe(2);
  });

  it("counts a badge mastered by evolving it to its last form", () => {
    const c = collectables.monsterClasses[0];
    // Follow the first evolution of each form to a form that evolves no further.
    const forms: string[] = [];
    for (let f = firstForm(c.id); f?.evolvesInto.length; f = badgePath(c.id, forms).at(-1))
      forms.push(f.evolvesInto[0].toId);
    expect(forms.length).toBeGreaterThan(0);
    const p = monsterProgress({ [tick.badge(c.id)]: true }, { [c.id]: { forms, level: 99 } });
    expect(p).toMatchObject({ owned: 1, mastered: 1, done: 2 });
    // Not owned: not counted.
    expect(monsterProgress({}, { [c.id]: { forms, level: 99 } }).mastered).toBe(0);
  });

  it("counts the Spheda medals, chapter 8 included", () => {
    expect(sphedaMedals.length).toBe(119);
    expect(sphedaProgress({ [sphedaMedals[0].id]: true })).toEqual({
      done: 1,
      total: sphedaMedals.length,
    });
  });
});
