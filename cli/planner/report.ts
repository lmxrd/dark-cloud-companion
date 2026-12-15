// Markdown reports of the planner's runs (`pnpm cli plans`).
import { names } from "@/lib/gamedata";
import { STAT_KEYS, type AbilityId, type Stats } from "@/lib/weapons/schemas";
import { STRENGTH_CHAPTERS, type PlanMeasure } from "../../src/lib/plans/measure.ts";
import { statTotal, type Needs } from "@/lib/planner/build/needs";
import { everydayItemDates, firstSphere, type SphereDate } from "@/lib/planner/build/dates";
import { RULE, SCHEDULE_RULE, STEPS, type BuildResult } from "@/lib/planner/build/build";

/** The rule a plan was built by. */
const ruleOf = (r: BuildResult | undefined) => (r?.schedule ? SCHEDULE_RULE : RULE);
import { ABS_PER_FLOOR } from "@/lib/planner/story/story";
import { storyTotals } from "@/lib/planner/story/story";
import type { SynthUse } from "@/lib/planner/types";

const weapon = (id: string) => names.weapons[id] ?? id;
const ability = (id: string) => names.abilities[id] ?? id;
const STAT_HEAD = STAT_KEYS.map((k) => k[0].toUpperCase() + k.slice(1));

function table(head: string[], rows: (string | number)[][]): string {
  const line = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
  return [line(head), line(head.map(() => "---")), ...rows.map(line)].join("\n");
}

const STAT_NAME = Object.fromEntries(STAT_KEYS.map((k, i) => [k, STAT_HEAD[i]]));

/** A sphere in a few words: "Bone Rapier +5 (ch. 2; 1024 ABS, 710 g)", with what it is built up from. */
const sphere = (x?: SphereDate) =>
  !x
    ? "none by chapter 8"
    : `${weapon(x.weaponId)} +${x.level}${x.chain.length > 1 ? ` from ${x.chain.slice(0, -1).map(weapon).join(" → ")}` : ""} (ch. ${x.affordable}; ${x.abs} ABS, ${x.gilda} g)`;

/** Distinct side weapons the story pays for (as a sphere, alone) by the end of each chapter. */
function spheresByChapter(spheres: SphereDate[]): (string | number)[][] {
  return [2, 3, 4, 5, 6, 7, 8].map((c) => {
    const by = spheres.filter((x) => x.affordable !== undefined && x.affordable <= c);
    return [
      c,
      new Set(by.map((x) => x.weaponId)).size,
      new Set(by.flatMap((x) => x.abilities)).size,
    ];
  });
}

const statRow = (s: Stats) => [...STAT_KEYS.map((k) => s[k]), statTotal(s)];

/** The backward pass, as Markdown: the route, the stats each weapon needs, and the abilities. */
export function needsReport(title: string, needs: Needs, spheres: SphereDate[]): string {
  const ws = needs.weapons;
  return [
    `# ${title}: what the route needs`,
    "",
    `Route: ${needs.route.map(weapon).join(" → ")}. Target on ${weapon(needs.route.at(-1)!)}: ${STAT_KEYS.map((k, i) => `${STAT_HEAD[i]} ${needs.target[k]}`).join(", ")}.`,
    "",
    "## The route",
    "",
    "A weapon can be held from the chapter its build-up's kills are met (the first: when it can be had and work can start). Without kills, only its stats hold a build-up back.",
    "",
    table(
      ["Weapon", "Held from ch.", "Build-up needs kills", "Brings"],
      ws.map((w) => [
        weapon(w.weaponId),
        w.from,
        w.kills.join(", ") || "–",
        w.abilities.map(ability).join(", ") || "–",
      ]),
    ),
    "",
    "## Stats to reach before each build-up",
    "",
    "The requirement to build up into the next weapon (the last weapon: the target).",
    "",
    table(
      ["Weapon", ...STAT_HEAD, "Sum"],
      ws.map((w) => [weapon(w.weaponId), ...statRow(w.leaves)]),
    ),
    "",
    "## The least each weapon must be given",
    "",
    `Built up into with exactly its requirement met, a weapon holds its base stats; this is what it must gain from there. In all: ${needs.leastTotal} stat points.`,
    "",
    table(
      ["Weapon", ...STAT_HEAD, "Sum"],
      ws.map((w) => [weapon(w.weaponId), ...statRow(w.least)]),
    ),
    "",
    "## Room above the requirement",
    "",
    "What each weapon can hold beyond what its build-up needs: the free work a balancing rule spreads (stats carry over a build-up, up to the next weapon's maximum).",
    "",
    table(
      ["Weapon", ...STAT_HEAD, "Sum"],
      ws.map((w) => [weapon(w.weaponId), ...statRow(w.room)]),
    ),
    "",
    "## Abilities",
    "",
    "A route weapon that brings an ability carries it on; a sphere for one must go after the last route weapon that brings its opposite. The earliest sphere is the side weapon carrying it that the story pays for first (its ABS and gilda alone, by the end of the chapter), then the one with the least ABS.",
    "",
    table(
      ["Ability", "Brought by", "Cancelled by", "Sphere from", "Earliest sphere", "Coin"],
      needs.abilities.map((a) => [
        ability(a.ability),
        a.broughtBy ? weapon(a.broughtBy) : "–",
        a.cancelledBy.map(weapon).join(", ") || "–",
        a.sphereFrom ? weapon(a.sphereFrom) : "not needed",
        sphere(firstSphere(spheres, (x) => x.abilities.includes(a.ability))),
        a.coin
          ? [
              a.coin.name,
              a.coin.shop &&
                `shop ch. ${a.coin.shop.chapter}${a.coin.shop.untilRecruit ? ` until ${a.coin.shop.untilRecruit} is recruited` : ""}, ${a.coin.shop.price}`,
              a.coin.spheda !== undefined && `Spheda ch. ${a.coin.spheda}`,
            ]
              .filter(Boolean)
              .join(" · ")
          : "–",
      ]),
    ),
    "",
    "## Earliest dates",
    "",
    "### Everyday items",
    "",
    "The items the plan synths (bought only). Power Crystal goes on the final weapon only.",
    "",
    table(
      ["Item", "Adds", "Price", "Sold from ch."],
      everydayItemDates().map((i) => [
        i.name,
        Object.entries(i.gains)
          .map(([k, v]) => `${STAT_NAME[k]} +${v}`)
          .join(", "),
        i.price,
        i.chapter,
      ]),
    ),
    "",
    "### The smallest sphere",
    "",
    `${sphere(firstSphere(spheres, (x) => x.weaponId === "true-battle-wrench" && x.level === 5))}: Battle Wrench +3 built up to True Battle Wrench +5. Battle Wrench +5 is never used as a sphere.`,
    "",
    "### Spheres by chapter",
    "",
    "Side weapons the story pays for as a sphere (each alone) by the end of each chapter, and the abilities they carry.",
    "",
    table(["Ch.", "Side weapons", "Abilities"], spheresByChapter(spheres)),
    "",
  ].join("\n");
}

const pct = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((100 * part) / whole)}%` : "–";
const n = (x: number) => Math.round(x).toLocaleString("en-GB");

/** What a synth is, in a few words: "Bundle of Hay ×4", "Kubera's Hand +5 sphere". */
function synthLabel(use: SynthUse): string {
  if (use.kind === "item") return `${use.name} ×${use.count}`;
  const last = use.recipe.stages.at(-1)!;
  const chain = [...new Set(use.recipe.stages.map((s) => s.weaponId))];
  const from = chain.length > 1 ? ` from ${chain.slice(0, -1).map(weapon).join(" → ")}` : "";
  return `${weapon(last.weaponId)} +${last.levelTo} sphere${from}`;
}

/** The cap a rule was built with, in words: "37% of the pay". */
const capLabel = (r: BuildResult) =>
  r.level === undefined ? "–" : `${pct(r.level, 1)} of the pay`;

const payOf = (r: BuildResult, c: number) =>
  c === r.start.chapter && c <= 2
    ? storyTotals.abs[c]
    : storyTotals.abs[c] - storyTotals.abs[c - 1];
/** A plan in the comparison: its levelling. */
const planLabel = (r: BuildResult) => r.levelling;

/** The start weapon as held: "as built up into (+0)", or what the start gives. */
function heldLabel(st: BuildResult["start"]) {
  if (!st.level && !st.stats && st.sp === undefined && !st.abilities)
    return "as built up into (+0)";
  const parts = [`+${st.level ?? 0}`];
  if (st.stats)
    parts.push(
      Object.entries(st.stats)
        .map(([k, v]) => `${k.toUpperCase()} ${v}`)
        .join(", "),
    );
  if (st.sp !== undefined) parts.push(`${st.sp} SP`);
  if (st.abilities) parts.push(`abilities: ${st.abilities.join(", ") || "none"}`);
  return `held at ${parts.join("; ")}`;
}

/** Where the plan starts, and its grinding, in a sentence (empty for neither). */
const startLine = (r: BuildResult) =>
  [
    r.acquire
      ? ""
      : `Starts in chapter ${r.start.chapter} with ${weapon(r.start.weaponId)} ${heldLabel(r.start)}.`,
    r.grind.abs || r.grind.gilda
      ? `Grinds ${n(r.grind.abs)} ABS and ${n(r.grind.gilda)} gilda in the last chapter to finish.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
const totals = (r: BuildResult) => ({
  abs: r.spent.reduce((s, x) => s + x.abs, 0),
  gilda: r.spent.reduce((s, x) => s + x.gilda, 0),
});
const finishedLabel = (r: BuildResult) =>
  r.finished !== undefined ? `ch. ${r.finished}` : "not by ch. 8";
const verdict = (r: BuildResult) => (r.errors.length ? `${r.errors.length} errors` : "valid");

/** A built plan, as Markdown: the totals, each chapter's spending and weapon, and the steps. */
export function buildReport(title: string, r: BuildResult): string {
  const { abs, gilda } = totals(r);
  let gildaSoFar = 0;
  let had: string[] = [];
  const chapterRows = r.ends.map(({ chapter: c, state }) => {
    gildaSoFar += r.spent[c].gilda;
    const fresh = state.abilities.filter((a) => !had.includes(a));
    had = [...state.abilities];
    return [
      c,
      n(r.spent[c].abs),
      n(payOf(r, c)),
      pct(r.spent[c].abs, payOf(r, c)),
      (r.spent[c].abs / (ABS_PER_FLOOR[c] || 1)).toFixed(1),
      n(gildaSoFar),
      n(storyTotals.gilda[c]),
      `${weapon(state.weaponId)} +${state.level}`,
      statTotal(state.stats),
      state.sp,
      fresh.map(ability).join(", ") || "–",
    ];
  });
  const stepRows = r.steps.map((s) => [
    s.chapter,
    weapon(s.weaponId),
    `+${s.levelTo}`,
    s.synths.map(synthLabel).join(", ") || "–",
    n(s.abs),
    n(s.gilda),
  ]);
  return [
    `# ${title}`,
    "",
    `Built by the planner (\`src/lib/planner/build/build.ts\`), chapter by chapter on its route: ${ruleOf(r)}.`,
    `Steps: ${STEPS}. Side weapons: any each step, the cheapest for what the weapon needs.`,
    ...(startLine(r) ? ["", startLine(r)] : []),
    "",
    table(
      ["Levelling", "Cap", "Finished", "ABS", "Gilda", "Steps", "Simulator"],
      [[r.levelling, capLabel(r), finishedLabel(r), n(abs), n(gilda), r.steps.length, verdict(r)]],
    ),
    ...(r.errors.length ? ["", ...r.errors.map((e) => `- ${e}`)] : []),
    "",
    "## By chapter",
    "",
    "ABS spent against the chapter's pay (chapter 2's includes chapter 1's) and in floors' worth of the",
    "chapter's ABS; gilda spent by the end of the chapter against what the story has paid by then; the",
    "weapon held at the end, its stat total and SP left; the abilities it gained.",
    "",
    table(
      [
        "Ch.",
        "ABS",
        "Pay",
        "Share",
        "Floors",
        "Gilda so far",
        "Paid so far",
        "Weapon",
        "Stats",
        "SP",
        "Abilities gained",
      ],
      chapterRows,
    ),
    "",
    "## Steps",
    "",
    "A stage of work: the weapon levelled to the level shown, then the synths in order.",
    "",
    table(["Ch.", "Weapon", "Level", "Synths", "ABS", "Gilda"], stepRows),
    "",
  ].join("\n");
}

/** The rules side by side: a summary row each, then each chapter's spending and strength. */
export function rulesReport(title: string, results: BuildResult[]): string {
  const chapters = [...new Set(results.flatMap((r) => r.ends.map((e) => e.chapter)))].sort(
    (a, b) => a - b,
  );
  const cell = (r: BuildResult, c: number, f: (r: BuildResult, c: number) => string) =>
    r.ends.some((e) => e.chapter === c) ? f(r, c) : "–";
  const head = ["Ch.", ...results.map(planLabel)];
  return [
    `# ${title}: the plans compared`,
    "",
    `Plans built by the planner (\`src/lib/planner/build/build.ts\`): ${ruleOf(results[0])}.`,
    ...(results[0] && startLine(results[0])
      ? ["", startLine({ ...results[0], grind: { abs: 0, gilda: 0 } })]
      : []),
    "",
    table(
      ["Plan", "Levelling", "Cap", "Finished", "ABS", "Gilda", "Grinding", "Steps", "Simulator"],
      results.map((r) => {
        const t = totals(r);
        return [
          planLabel(r),
          r.levelling,
          capLabel(r),
          finishedLabel(r),
          n(t.abs),
          n(t.gilda),
          r.grind.abs || r.grind.gilda ? `${n(r.grind.abs)} ABS, ${n(r.grind.gilda)} g` : "–",
          r.steps.length,
          verdict(r),
        ];
      }),
    ),
    "",
    "## ABS spent by chapter",
    "",
    "ABS spent in the chapter, and its share of what the chapter pays.",
    "",
    table(
      head,
      chapters.map((c) => [
        c,
        ...results.map((r) =>
          cell(r, c, (r, c) => `${n(r.spent[c].abs)} (${pct(r.spent[c].abs, payOf(r, c))})`),
        ),
      ]),
    ),
    "",
    "## The weapon at the end of each chapter",
    "",
    "The weapon held, its level and its stat total.",
    "",
    table(
      head,
      chapters.map((c) => [
        c,
        ...results.map((r) =>
          cell(r, c, (r, c) => {
            const s = r.ends.find((e) => e.chapter === c)!.state;
            return `${weapon(s.weaponId)} +${s.level}: ${statTotal(s.stats)}`;
          }),
        ),
      ]),
    ),
    "",
    "## When each ability arrives",
    "",
    table(
      ["Ability", ...results.map(planLabel)],
      [...new Set(results.flatMap((r) => r.state.abilities))].map((a) => [
        ability(a),
        ...results.map((r) => {
          const e = r.ends.find((e) => e.state.abilities.includes(a));
          return e ? `ch. ${e.chapter}` : "–";
        }),
      ]),
    ),
    "",
  ].join("\n");
}

/** A plan to set beside the others, measured from its guide (`measurePlan`). */
export interface MeasuredPlan {
  label: string;
  measure: PlanMeasure;
}

/**
 * The plans as guides, measured the way `pnpm cli plans compare` measures the committed plans (the
 * simulator on the guide, not the builder's own count): what they cost, what is beyond the story's
 * pay, when they finish, how strong the weapon is by chapter and when each wanted ability arrives.
 */
export function measuredReport(plans: MeasuredPlan[], wanted: readonly AbilityId[]): string {
  return [
    "## Measured as guides",
    "",
    "Each plan as a built-in guide (placed on the story, side weapons' items shared out the tidy way),",
    "measured like `pnpm cli plans compare` (`src/lib/plans/measure.ts`), beside the plan in the",
    "tree. Effort: each step's ABS in floors' worth of its chapter. Grind and farm: the most spent by",
    "the end of a chapter beyond what the story has paid.",
    "",
    table(
      [
        "Plan",
        "Simulator",
        "ABS",
        "Gilda",
        "Effort",
        "Grind",
        "Farm",
        "Finish",
        "Steps",
        "Spheres",
        "Coins",
      ],
      plans.map(({ label, measure: m }) => [
        label,
        m.errors ? `${m.errors} errors` : "valid",
        n(m.abs),
        n(m.gilda),
        m.effort.toFixed(1),
        n(m.grind),
        n(m.farm),
        m.finish,
        m.steps,
        m.spheres,
        m.coins.length,
      ]),
    ),
    "",
    "The share of the next chapter's first-floor enemies that take more than three full combos from the weapon held at the end of each chapter (less is stronger):",
    "",
    table(
      ["Plan", ...STRENGTH_CHAPTERS.map((c) => `Ch. ${c}`)],
      plans.map(({ label, measure: m }) => [
        label,
        ...m.beyond.map((b) => (b === undefined ? "-" : `${Math.round(b * 100)}%`)),
      ]),
    ),
    "",
    "The chapter each wanted ability is first on the weapon:",
    "",
    table(
      ["Plan", ...wanted.map((a) => ability(a))],
      plans.map(({ label, measure: m }) => [
        label,
        ...wanted.map((a) => ((m.abilities[a] ?? 9) > 8 ? "never" : String(m.abilities[a]))),
      ]),
    ),
    "",
  ].join("\n");
}
