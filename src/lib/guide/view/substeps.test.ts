// Sub-steps: text and a checklist under a step, ticked like the step's own entries, filtered by
// the same view filters, and checked when a guide is imported.
import { describe, expect, test } from "vitest";
import { checklist } from "@/lib/gamedata/checklist/data";
import { validateGuide } from "@/lib/state/content/validate";
import { hasOwnTick, isStepDone, stepTickIds } from "./progress";
import { shownSteps, visibleSubsteps, type StepFilters } from "./shown";
import { substepTickId, textTickId, type Guide, type Step } from "../types";

const all: StepFilters = { hideDone: false, hidePostgame: false, showFacts: true, needle: "" };
const item = checklist[0];
const step: Step = {
  id: "s1",
  title: "Palm Brinks",
  notes: "",
  entries: [],
  substeps: [
    { id: "a", title: "Talk to Cedric", notes: "In his workshop.", entries: [] },
    {
      id: "b",
      title: "Before leaving",
      notes: "",
      entries: [
        { kind: "text", id: "t1", text: "Buy bread" },
        { kind: "item", ref: item.id },
      ],
    },
  ],
};
const guide: Guide = { id: "g", title: "Mine", kind: "custom", steps: [step] };

describe("sub-steps", () => {
  test("a sub-step is ticked by its checklist, or by its own tick when it has none", () => {
    expect(hasOwnTick(step)).toBe(false);
    expect(stepTickIds(guide, step)).toEqual([
      substepTickId(guide, "s1", "a"),
      textTickId(guide, "s1", "t1"),
      item.id,
    ]);
    const checks = Object.fromEntries(stepTickIds(guide, step).map((id) => [id, true as const]));
    expect(isStepDone(guide, step, checks)).toBe(true);
  });

  test("the view filters hide finished sub-steps and those the search doesn't match", () => {
    const done = { [substepTickId(guide, "s1", "a")]: true as const };
    const hideDone = { ...all, hideDone: true };
    expect(visibleSubsteps(guide, step, done, hideDone).map((x) => x.sub.id)).toEqual(["b"]);
    expect(visibleSubsteps(guide, step, {}, { ...all, needle: "workshop" })).toHaveLength(1);
    expect(visibleSubsteps(guide, step, {}, { ...all, needle: "bread" })[0].entries).toEqual([
      step.substeps![1].entries[0],
    ]);
    // A step whose sub-steps are all done and hidden is not shown.
    const finished = Object.fromEntries(stepTickIds(guide, step).map((id) => [id, true as const]));
    expect(shownSteps(guide, [{ step }], finished, hideDone)).toEqual([]);
    expect(shownSteps(guide, [{ step }], {}, hideDone)).toHaveLength(1);
  });

  test("an imported guide's sub-steps are checked like its steps", () => {
    expect(validateGuide(guide)).toEqual([]);
    const clash: Guide = {
      ...guide,
      steps: [
        {
          ...step,
          entries: [{ kind: "text", id: "a", text: "Same id as a sub-step" }],
          substeps: [
            { ...step.substeps![0] },
            { ...step.substeps![1], entries: [{ kind: "item", ref: "nope" }] },
          ],
        },
      ],
    };
    expect(validateGuide(clash)).toEqual([
      "step 1 sub-step 1: duplicate checklist id",
      'step 1 sub-step 2: unknown item "nope"',
    ]);
  });
});
