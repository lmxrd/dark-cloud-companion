import { describe, expect, it } from "vitest";
import { measurePlan } from "../../../../scripts/planner/plan-measure";
import { buildPlan } from "../build/build";
import { guide as guideSchema } from "@/lib/guide/types";
import { resultToGuide } from "./guide";

const ROUTE = [
  "long-sword",
  "broad-sword",
  "sax",
  "brave-ark",
  "rulers-sword",
  "cross-heinder",
  "sword-of-zeus",
  "island-king",
];
const WANTED = [
  "poison",
  "stop",
  "abs-up",
  "steal",
  "wealth",
  "dark",
  "durable",
  "absorb",
] as const;

describe("a plan as a guide", () => {
  it("is a valid built-in guide that costs what the builder counted, in its chapters", async () => {
    const r = await buildPlan({ route: ROUTE, wanted: WANTED, spBonus: 1 });
    const guide = resultToGuide(r, {
      id: "island-king-test",
      title: "Island King — Balanced",
      label: "Balanced",
      spBonus: 1,
    });
    // The worker doesn't check it (no zod there): the guide passes the schema unchanged.
    expect(guideSchema.parse(guide)).toEqual(guide);
    expect(guide.kind).toBe("builtin");
    const m = measurePlan(guide, WANTED);
    expect(m.errors).toBe(0);
    expect(m.abs).toBe(Math.round(r.spent.reduce((n, x) => n + x.abs, 0)));
    expect(m.finish).toBe(7);
    expect(m.grind).toBe(0);
    for (const a of WANTED) expect(m.abilities[a]).toBeLessThanOrEqual(7);
  }, 300_000);
});
