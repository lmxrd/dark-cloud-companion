// Markdown reports of the CLI's planner.
import { names } from "@/lib/gamedata";
import { STAT_KEYS, type Stats } from "@/lib/schemas";
import { statTotal, type Needs } from "./needs.ts";
import { everydayItemDates, firstSphere, type SphereDate } from "./dates.ts";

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
              a.coin.shop && `shop ch. ${a.coin.shop.chapter}, ${a.coin.shop.price}`,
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
