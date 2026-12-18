/**
 * The floors and enemies for Where to grind (`lib/weapons/grind.ts`), worked out at build time from
 * the whole database and passed to the page's island as a prop: every dungeon floor (picked as how
 * far the player is; those without enemies never rank) with its
 * enemies outside the Star Key area (no bosses), and those enemies' damage fields and rewards.
 */
import type { GrindData, GrindEnemy } from "@/lib/weapons/grind";
import { DAMAGE_KINDS } from "@/lib/weapons/hits";
import { byId, enemies, floors } from "./data";

/** The fields of an enemy the damage formula reads. */
const FIELDS = [
  "hp",
  "defense",
  ...DAMAGE_KINDS.filter((k) => k !== "plain"),
  "effectivenessFlame",
  "effectivenessChill",
  "effectivenessLightning",
  "effectivenessCyclone",
  "effectivenessSmash",
  "effectivenessExorcism",
  "effectivenessBeast",
  "effectivenessScale",
] as const;

export function grindData(): GrindData {
  const out: GrindEnemy[] = [];
  const index = new Map<string, number>();
  const at = (id: string) => {
    let i = index.get(id);
    if (i === undefined) {
      const e = byId.enemy.get(id)!;
      const enemy = { name: e.name, abs: e.abs ?? 0, gilda: e.gilda ?? 0 } as GrindEnemy;
      // Left out when empty or at the formula's default (no defense, 100% effectiveness).
      for (const k of FIELDS) {
        const v = e[k];
        if (v != null && v !== (k.startsWith("effectiveness") ? 100 : 0))
          (enemy as Record<string, unknown>)[k] = v;
      }
      i = out.push(enemy) - 1;
      index.set(id, i);
    }
    return i;
  };
  const dungeonName = (id: string | null | undefined) => (id && byId.dungeon.get(id)?.name) || "";
  const grindFloors = floors
    .filter((s) => s.type === "dungeon")
    .map((s) => {
      const met = new Map<string, number>();
      for (const e of enemies) {
        if (e.type === "boss" || e.type === "sub-boss") continue;
        for (const x of e.sections)
          if (x.sectionId === s.id && !x.starArea) met.set(e.id, (met.get(e.id) ?? 0) + x.count);
      }
      const closing = s.closedAfterSectionId ? byId.section.get(s.closedAfterSectionId) : undefined;
      const closedAfter = closing
        ? { chapter: closing.chapterNumber, position: closing.position }
        : undefined;
      return {
        id: s.id,
        title: s.title,
        ...(s.floorNumber ? { floorNumber: s.floorNumber } : {}),
        dungeon: dungeonName(s.dungeonId),
        chapter: s.chapterNumber,
        position: s.position,
        ...(closedAfter !== undefined ? { closedAfter } : {}),
        ...(s.medalTimeAttackSeconds ? { medalSeconds: s.medalTimeAttackSeconds } : {}),
        enemies: [...met].map(([id, count]) => ({ enemy: at(id), count })),
      };
    });
  return { enemies: out, floors: grindFloors };
}
