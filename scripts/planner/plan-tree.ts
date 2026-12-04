// Prints built-in plans as trees, for reviewing them: chapters, the steps in each, and under each
// step the side weapons synthed onto the weapon with what they carry.
//   pnpm exec vite-node --config vitest.config.ts scripts/planner/plan-tree.ts island-king/balanced [more keys…]
//   … plan-tree.ts --all            every committed plan
//   … plan-tree.ts --summary        one line per committed plan instead of the tree
//   … plan-tree.ts --file <path>    a plan file from anywhere (a run kept aside), not a committed one
import { readFileSync } from "node:fs";
import { deriveBuild } from "../../src/lib/guide/derive.ts";
import type { Guide } from "../../src/lib/guide/types.ts";
import { names } from "../../src/lib/gamedata/index.ts";
import { getWeapon } from "../../src/lib/planner/sources.ts";
import type { Recipe, SynthUse } from "../../src/lib/planner/types.ts";
import { readPlanFiles, type PlanFile } from "./plan-files.ts";

type Sphere = Extract<SynthUse, { kind: "sphere" }>;
const isSphere = (s: SynthUse): s is Sphere => s.kind === "sphere";

/** "12 Flour, 5 Gunpowder": the items among `synths`, the same item counted once, most first. */
function itemsText(synths: SynthUse[]): string {
  const counts = new Map<string, number>();
  for (const s of synths)
    if (s.kind === "item") counts.set(s.name, (counts.get(s.name) ?? 0) + s.count);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([name, n]) => `${n} ${name}`)
    .join(", ");
}

/**
 * A side weapon in one line: "Moon Armlet +5 ← 22 Gunpowder [Wealth]", with the weapons it is built
 * up from and the abilities it passes on.
 */
function sphereLine(r: Recipe, abilities: string[] = []): string {
  const last = r.stages.at(-1)!;
  const via = r.stages.slice(0, -1).map((st) => `${getWeapon(st.weaponId).name} +${st.levelTo}`);
  const items = itemsText(r.stages.flatMap((st) => st.synths));
  const passes = abilities.map((a) => names.abilities[a] ?? a).join(", ");
  return `${getWeapon(last.weaponId).name} +${last.levelTo}${via.length ? ` (from ${via.join(" → ")})` : ""} ← ${items || "no items"}${passes ? ` [${passes}]` : ""}`;
}

function tree(guide: Guide): string {
  const d = deriveBuild(guide);
  const out: string[] = [];
  let chapter = "";
  const steps = guide.steps.filter((s) => s.build || s.buildUp || s.prepare);
  steps.forEach((step, n) => {
    if (step.chapterId !== chapter) {
      chapter = step.chapterId ?? "";
      out.push(`Chapter ${chapter}`);
    }
    const lastInChapter = steps[n + 1]?.chapterId !== chapter;
    const pre = lastInChapter ? "└─ " : "├─ ";
    const sub = lastInChapter ? "   " : "│  ";
    if (step.buildUp) {
      out.push(`${pre}Build up → ${getWeapon(step.buildUp.weaponId).name}`);
      return;
    }
    const abs = d.steps.get(step.id)?.cost.abs ?? 0;
    const cost = abs ? ` · ${abs.toLocaleString("en")} ABS` : "";
    const lines: string[] = [];
    if (step.prepare) {
      out.push(`${pre}Prepare side weapons${cost}`);
      for (const r of step.prepare.recipes ?? []) lines.push(sphereLine(r as Recipe));
    } else {
      const b = step.build!;
      out.push(`${pre}${getWeapon(b.weaponId).name} to +${b.levelTo}${cost}`);
      const counts = new Map<string, number>();
      const passed = d.steps.get(step.id)?.spheres ?? [];
      (b.synths as SynthUse[]).filter(isSphere).forEach((s, i) => {
        const line = `${sphereLine(s.recipe, passed[i]?.abilities)}${s.prepared ? " (prepared)" : ""}`;
        counts.set(line, (counts.get(line) ?? 0) + 1);
      });
      for (const [t, c] of counts) lines.push(`${c > 1 ? `${c}× ` : ""}${t}`);
      const loose = itemsText(b.synths as SynthUse[]);
      if (loose) lines.push(`loose items: ${loose}`);
    }
    lines.forEach((l, i) => out.push(`${sub}${i === lines.length - 1 ? "└─ " : "├─ "}${l}`));
  });
  return out.join("\n");
}

function summary(guide: Guide): string {
  const d = deriveBuild(guide);
  const spheres = guide.steps.flatMap((s) =>
    ((s.build?.synths ?? []) as SynthUse[]).filter(isSphere),
  );
  const perStep = guide.steps.map(
    (s) => ((s.build?.synths ?? []) as SynthUse[]).filter(isSphere).length,
  );
  const finish = Math.max(0, ...guide.steps.map((s) => Number(s.chapterId ?? 0)));
  const errors = d.errors.length + [...d.steps.values()].reduce((n, s) => n + s.errors.length, 0);
  return `${spheres.length} spheres (most in a step ${Math.max(0, ...perStep)}) · ${Math.round(d.total.abs).toLocaleString("en")} ABS · ${d.total.gilda.toLocaleString("en")} gilda · finishes ch ${finish}${errors ? ` · ${errors} ERRORS` : ""}`;
}

const args = process.argv.slice(2);
const given = args.flatMap((a, i) => (args[i - 1] === "--file" ? [a] : []));
const keys = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--file");
const files = given.length
  ? given.map((path) => JSON.parse(readFileSync(path, "utf8")) as PlanFile)
  : readPlanFiles();
const chosen =
  given.length || args.includes("--all") || !keys.length
    ? files
    : files.filter((f) => keys.includes(f.spec ?? ""));
for (const f of chosen) {
  console.log(`${f.spec ?? f.guide.id}: ${f.guide.title} — ${summary(f.guide)}`);
  if (!args.includes("--summary")) console.log(`${tree(f.guide)}\n`);
}
