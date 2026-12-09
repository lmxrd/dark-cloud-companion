// Markdown reports of the CLI's planner.
import { names } from "@/lib/gamedata";
import { STAT_KEYS, type Stats } from "@/lib/schemas";
import { statTotal, type Needs } from "./needs.ts";

const weapon = (id: string) => names.weapons[id] ?? id;
const ability = (id: string) => names.abilities[id] ?? id;
const STAT_HEAD = STAT_KEYS.map((k) => k[0].toUpperCase() + k.slice(1));

function table(head: string[], rows: (string | number)[][]): string {
  const line = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
  return [line(head), line(head.map(() => "---")), ...rows.map(line)].join("\n");
}

const statRow = (s: Stats) => [...STAT_KEYS.map((k) => s[k]), statTotal(s)];

/** The backward pass, as Markdown: the route, the stats each weapon needs, and the abilities. */
export function needsReport(title: string, needs: Needs): string {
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
    "A route weapon that brings an ability carries it on; a sphere for one must go after the last route weapon that brings its opposite. Side weapons are those that can be bought or invented, earliest first (the first three).",
    "",
    table(
      ["Ability", "Brought by", "Cancelled by", "Sphere from", "Side weapons (ch., gilda)", "Coin"],
      needs.abilities.map((a) => [
        ability(a.ability),
        a.broughtBy ? weapon(a.broughtBy) : "–",
        a.cancelledBy.map(weapon).join(", ") || "–",
        a.sphereFrom ? weapon(a.sphereFrom) : "not needed",
        a.carriers
          .filter((c) => c.chapter !== undefined)
          .slice(0, 3)
          .map((c) => `${weapon(c.weaponId)} (${c.chapter}, ${c.gilda})`)
          .join("; ") || "none bought or invented",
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
  ].join("\n");
}
