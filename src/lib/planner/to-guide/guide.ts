// A plan of the builder as a guide: its stages placed on the story in the chapters the builder
// chose, side weapons' items shared out the tidy way. A built-in plan (the CLI writes it into the
// tree) or the player's own (the planner page). Pure: runs in the browser as well as in Node.
import { stagesToGuide } from "@/lib/planner/to-guide/from-stages";
import type { Guide } from "@/lib/guide/types";
import { names } from "@/lib/gamedata/planner";
import { num } from "@/lib/app/format";
import { getWeapon, shopItems, synthSourceByName } from "@/lib/planner/inputs/sources";
import { simulatePlan } from "@/lib/planner/simulate";
import { placeResult } from "@/lib/planner/story/timeline";
import { freshState } from "@/lib/weapons/mechanics";
import { deriveBuild, problems } from "@/lib/guide/derive";
import { storyTotals } from "@/lib/planner/story/story";
import { RULE, SCHEDULE_RULE, risingFloor, startState, type BuildResult } from "../build/build";

export interface GuideInfo {
  /** Default: a new id. */
  id?: string;
  title: string;
  /** Default `builtin`: a built-in plan; the planner page makes the player's own. */
  kind?: Guide["kind"];
  /** In place of the description made from the plan. */
  description?: string;
  /** The plan's label, first in the description ("Balanced"). */
  label: string;
  /** What the plan aims for, second in the description ("maxed stats"). */
  goal?: string;
  spBonus: number;
}

/** Whether ABS spent per chapter (index = chapter) rises as `risingFloor` asks, from `first` on. */
function loadRises(load: number[], first: number): boolean {
  const spent = load.map((abs) => ({ abs }));
  for (let c = first + 1; c <= 7; c++) if (load[c] + 1 < risingFloor(spent, c, first)) return false;
  return true;
}

/** ABS (or gilda) a guide spends in each chapter (index = chapter). */
function guideLoad(g: Guide, what: "abs" | "gilda" = "abs"): number[] {
  const d = deriveBuild(g);
  const load = Array<number>(9).fill(0);
  for (const s of g.steps) load[Number(s.chapterId ?? 8)] += d.steps.get(s.id)?.cost[what] ?? 0;
  return load;
}

/**
 * Whether the guide never spends more ABS and gilda by the end of a chapter than the plan as built
 * did, or than the story has paid by then (the passes move spending earlier, never past either).
 */
function withinStory(g: Guide, r: BuildResult): boolean {
  const before = r.start.chapter > 2 ? r.start.chapter - 1 : 0;
  for (const what of ["abs", "gilda"] as const) {
    const load = guideLoad(g, what);
    let spent = 0;
    let built = 0;
    for (let c = r.start.chapter; c <= 8; c++) {
      spent += load[c];
      built += r.spent[c]?.[what] ?? 0;
      const paid = storyTotals[what][c] - (before ? storyTotals[what][before] : 0);
      if (spent > Math.max(paid, built) + 1) return false;
    }
  }
  return true;
}

/**
 * The plan as a built-in guide (`kind: "builtin"`), placed on the story. As in every story plan,
 * what can be done earlier on a weapon is moved into an earlier step (`splitStepsEarly`), as
 * far as each chapter still costs at least the one before (`rising`, unless the plan was built
 * without it) and the simulator agrees; otherwise the plan as built. (Side weapons made ahead are
 * the app's to suggest, in Combine plans, never part of the plan.)
 */
export function resultToGuide(r: BuildResult, info: GuideInfo): Guide {
  const first = r.start.chapter;
  const budget = first > 2 ? { fromChapter: first } : {};
  const split = guideOf(r, info, { splitEarly: budget });
  const ok =
    !problems(deriveBuild(split)) && withinStory(split, r) && loadRises(guideLoad(split), first);
  return withRecruitNotes(ok ? split : guideOf(r, info, {}));
}

/**
 * A note on each step that synths an item sold only until an ally is recruited (Dark and
 * Indestructible Coins, until Donny; bought only by a plan that recruits him late, `recruitLate`):
 * to buy it before recruiting them.
 */
function withRecruitNotes(guide: Guide): Guide {
  return {
    ...guide,
    steps: guide.steps.map((step) => {
      const lines = [
        ...new Set(
          (step.build?.synths ?? []).flatMap((u) => {
            const ally =
              u.kind === "item" ? synthSourceByName.get(u.name)?.untilRecruit : undefined;
            if (!ally || u.kind !== "item") return [];
            const name = names.npcs[ally] ?? ally;
            const shops = shopItems.get(u.name)?.shops.join(" and ") ?? "The shop";
            return [`Buy the ${u.name} before recruiting ${name}: ${shops} stops selling it then.`];
          }),
        ),
      ];
      if (!lines.length) return step;
      return { ...step, notes: [step.notes, ...lines].filter(Boolean).join("\n\n") };
    }),
  };
}

function guideOf(
  r: BuildResult,
  info: GuideInfo,
  passes: Pick<Parameters<typeof stagesToGuide>[0], "splitEarly">,
): Guide {
  const stages = r.steps.map(({ weaponId, levelTo, synths }) => ({ weaponId, levelTo, synths }));
  const start = r.acquire
    ? freshState(getWeapon(stages[0].weaponId))
    : startState(r.start, info.spBonus);
  const simulation = simulatePlan(start, { stages }, { spBonus: info.spBonus });
  const placement = placeResult(
    {
      plan: { stages },
      simulation,
      ...(r.acquire ? { acquire: r.acquire } : {}),
      stageChapters: r.steps.map((s) => s.chapter),
    },
    r.start.chapter,
  );
  const done = placement.at(-1)!;
  const abs = r.spent.reduce((n, x) => n + x.abs, 0);
  const gilda = r.spent.reduce((n, x) => n + x.gilda, 0);
  const description =
    info.description ??
    [
      info.label,
      ...(info.goal ? [info.goal] : []),
      // (A plan in chapter 8 alone, Gilda max, spreads nothing over the story.)
      ...(r.steps.every((x) => x.chapter === 8) ? [] : [r.schedule ? SCHEDULE_RULE : RULE]),
      `from ${getWeapon(stages[0].weaponId).name}`,
      `done after ${names.sections[done.sectionId]} (chapter ${done.chapter})`,
      `${num(abs)} ABS · ${num(gilda)} gilda`,
    ].join(" · ");
  // Not checked against the guide schema here: whoever takes the guide checks it (`runPlanner` on
  // the page, the CLI), as any guide that reaches the app.
  return stagesToGuide({
    ...(info.id ? { id: info.id } : {}),
    title: info.title,
    description,
    kind: info.kind ?? "builtin",
    stages,
    start,
    spBonus: info.spBonus,
    ...(r.acquire ? { acquire: r.acquire } : {}),
    ...((info.kind ?? "builtin") === "builtin" ? { createdAt: 0 } : {}),
    placement,
    ...passes,
  });
}
