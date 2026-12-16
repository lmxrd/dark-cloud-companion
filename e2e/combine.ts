// Sets of built-in Balanced plans that show a behaviour of Combine plans, found with the app's own
// combinePlans (as the unit tests in src/lib/plans/combine/combined.test.ts find theirs), so that making
// the plans again doesn't break the tests that use them. Call these inside a test: the plans are
// assembled by the build the web server runs, so the app's modules are imported only then, through
// tsx (as the CLI runs them), which reads their JSON imports and path aliases.
import { tsImport } from "tsx/esm/api";
import type * as Builtin from "../src/lib/plans/builtin";
import type * as Combined from "../src/lib/plans/combine/combined";
import type { CombinedPlan } from "../src/lib/plans/combine/combined";
import type { Guide } from "../src/lib/guide/types";

/** Combine plans' options with its switch for what a chapter leaves over on (the page's default). */
const AHEAD = { levelAhead: true, makeAhead: true, coinsAhead: true } as const;

/**
 * The first pair of Balanced plans (in the plans' order) for which `ok` holds, given the plans
 * combined with a grinding buffer (a share) and with the switch on or off.
 */
export async function findPair(
  ok: (fit: (buffer: number, ahead?: boolean) => CombinedPlan, pair: [Guide, Guide]) => boolean,
): Promise<{ pair: [Guide, Guide]; fit: (buffer: number, ahead?: boolean) => CombinedPlan }> {
  const { planVariant, weaponGuides } = (await tsImport(
    "../src/lib/plans/builtin.ts",
    import.meta.url,
  )) as typeof Builtin;
  const { combinePlans } = (await tsImport(
    "../src/lib/plans/combine/combined.ts",
    import.meta.url,
  )) as typeof Combined;
  const balanced = weaponGuides.filter((g) => planVariant(g.id) === "balanced");
  for (let i = 0; i < balanced.length; i++)
    for (let j = i + 1; j < balanced.length; j++) {
      const pair: [Guide, Guide] = [balanced[i], balanced[j]];
      const fit = (buffer: number, ahead = true) =>
        combinePlans(pair, { buffer, ...(ahead ? AHEAD : {}) });
      if (ok(fit, pair)) return { pair, fit };
    }
  throw new Error("no pair of Balanced plans shows it");
}

/**
 * The first set of Balanced plans (in the plans' order) for which `ok` holds, of two plans, else of
 * three, else of four: for a behaviour no pair shows once the plans are made again (no pair makes a
 * side weapon ahead since the plans buy no Dark or Indestructible Coins).
 */
export async function findSet(
  ok: (fit: (buffer: number, ahead?: boolean) => CombinedPlan, set: Guide[]) => boolean,
): Promise<{ set: Guide[]; fit: (buffer: number, ahead?: boolean) => CombinedPlan }> {
  const { planVariant, weaponGuides } = (await tsImport(
    "../src/lib/plans/builtin.ts",
    import.meta.url,
  )) as typeof Builtin;
  const { combinePlans } = (await tsImport(
    "../src/lib/plans/combine/combined.ts",
    import.meta.url,
  )) as typeof Combined;
  const balanced = weaponGuides.filter((g) => planVariant(g.id) === "balanced");
  const pick = (size: number, from: number, chosen: Guide[]): ReturnType<typeof found> => {
    if (chosen.length === size) return found(chosen);
    for (let i = from; i < balanced.length; i++) {
      const got = pick(size, i + 1, [...chosen, balanced[i]]);
      if (got) return got;
    }
    return undefined;
  };
  const found = (set: Guide[]) => {
    const fit = (buffer: number, ahead = true) =>
      combinePlans(set, { buffer, ...(ahead ? AHEAD : {}) });
    return ok(fit, set) ? { set, fit } : undefined;
  };
  for (const size of [2, 3, 4]) {
    const got = pick(size, 0, []);
    if (got) return got;
  }
  throw new Error("no set of two to four Balanced plans shows it");
}

/** The plan's steps placed in chapter `n`. */
export const stepsIn = (c: CombinedPlan, n: number) =>
  c.chapters.find((ch) => ch.chapter === n)?.steps ?? [];
