// Deep validation for user-supplied guides (imports and editor). Structural zod checks run first; these checks make
// sure everything a page will look up (weapons, items, chapters, sections, referenced data) actually exists.
import { chapterById, sectionById } from "@/lib/gamedata/checklist/data";
import { knownItemIds, knownSectionIds } from "@/lib/guide/refs";
import type { Entry, Guide } from "@/lib/guide/types";
import { synthSourceByName, weaponById } from "@/lib/planner/inputs/sources";
import type { Acquire, Recipe, Stage } from "@/lib/planner/types";

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** How a side weapon is had: the simulator reads its kind and what it costs. */
const validAcquire = (a: Acquire | undefined) =>
  !!a &&
  (a.kind === "have" ||
    (a.kind === "shop" && isNumber(a.price)) ||
    (a.kind === "invent" && isNumber(a.gilda)));

// A step's own stage has been through the guide schema; the stages inside sphere recipes have not,
// so their shape is checked here too: the simulator reads every one of them.
function checkStage(stage: Stage, path: string, errors: string[], depth = 0) {
  if (depth > 3) {
    errors.push(`${path}: sphere recipes nested too deeply`);
    return;
  }
  if (!stage || !isNumber(stage.levelTo) || !Array.isArray(stage.synths)) {
    errors.push(`${path}: not a build stage`);
    return;
  }
  if (!weaponById.has(stage.weaponId)) errors.push(`${path}: unknown weapon "${stage.weaponId}"`);
  for (const s of stage.synths) {
    if (s.kind === "item") {
      if (!synthSourceByName.has(s.name)) errors.push(`${path}: unknown item "${s.name}"`);
      if (!Number.isFinite(s.count) || s.count < 1) errors.push(`${path}: bad item count`);
    } else if (s.kind === "sphere") {
      checkRecipe(s.recipe, `${path} sphere`, errors, depth + 1);
    } else {
      errors.push(`${path}: unknown synth kind`);
    }
  }
}

function checkRecipe(r: Recipe, path: string, errors: string[], depth: number) {
  if (!r || !Array.isArray(r.stages) || r.stages.length === 0) {
    errors.push(`${path}: recipe has no stages`);
    return;
  }
  if (!validAcquire(r.acquire)) errors.push(`${path}: side weapon without a way to get it`);
  r.stages.forEach((s, i) => checkStage(s, `${path} stage ${i + 1}`, errors, depth));
}

export function validateGuide(g: Guide): string[] {
  const errors: string[] = [];
  if (g.build && !weaponById.has(g.build.weaponId))
    errors.push(`unknown start weapon "${g.build.weaponId}"`);
  if (g.steps.some((s) => s.build || s.buildUp) && !g.build)
    errors.push("has build steps but no start weapon");
  const stepIds = new Set<string>();
  g.steps.forEach((s, i) => {
    const at = `step ${i + 1}`;
    if (stepIds.has(s.id)) errors.push(`${at}: duplicate id`);
    stepIds.add(s.id);
    if (s.chapterId && !chapterById.has(s.chapterId))
      errors.push(`${at}: unknown chapter "${s.chapterId}"`);
    // The section a step is first possible in is only shown beside it. One the app no longer has
    // (sections have been renamed since plans were first saved) is no reason to refuse a guide or
    // a profile backup: the step is then shown without it.
    const sec = s.sectionId ? sectionById.get(s.sectionId) : undefined;
    if (sec && s.chapterId && sec.chapterId !== s.chapterId)
      errors.push(`${at}: section "${s.sectionId}" is not in ${s.chapterId}`);
    // Checklist lines and sub-steps are ticked by their id within the step: no two may share one.
    const textIds = new Set<string>();
    const own = (id: string, where: string) => {
      if (textIds.has(id)) errors.push(`${where}: duplicate checklist id`);
      textIds.add(id);
    };
    const checkEntries = (entries: Entry[], where: string) => {
      for (const e of entries) {
        if (e.kind === "text") own(e.id, where);
        else if (e.kind === "item" && !knownItemIds.has(e.ref))
          errors.push(`${where}: unknown item "${e.ref}"`);
        else if (e.kind === "section" && !knownSectionIds.has(e.ref))
          errors.push(`${where}: unknown section "${e.ref}"`);
      }
    };
    checkEntries(s.entries, at);
    (s.substeps ?? []).forEach((sub, n) => {
      own(sub.id, `${at} sub-step ${n + 1}`);
      checkEntries(sub.entries, `${at} sub-step ${n + 1}`);
    });
    if (s.build) checkStage(s.build, at, errors);
    for (const r of s.prepare?.recipes ?? []) checkRecipe(r, `${at} side weapon`, errors, 1);
    if (s.prepare && !weaponById.has(s.prepare.weaponId))
      errors.push(`${at}: unknown weapon "${s.prepare.weaponId}"`);
    if (s.buildUp && !weaponById.has(s.buildUp.weaponId))
      errors.push(`${at}: unknown weapon "${s.buildUp.weaponId}"`);
  });
  return errors;
}
