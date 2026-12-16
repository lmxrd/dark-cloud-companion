/**
 * Checks on the game-data database that its tables can't enforce themselves: broken links, and rules
 * that span several rows. Used by `pnpm cli db check` and by the tests.
 */
import type { DatabaseSync } from "node:sqlite";

/** A rule: a query that returns one row per problem, and how to describe a problem row. */
interface Rule {
  name: string;
  sql: string;
  describe: (row: Record<string, unknown>) => string;
}

/** Sections in play order (`o`: chapter, then position), for rules about where things are filed. */
const PLAY_ORDER = `ord AS (SELECT id, chapter_number * 1000 + position AS o FROM sections)`;

const RULES: Rule[] = [
  {
    name: "filed in another chapter",
    sql: `SELECT x.kind, x.id, x.chapter_number, x.section FROM (
            SELECT 'photo' AS kind, id, chapter_number, section_id AS section FROM photos UNION ALL
            SELECT 'invention', id, chapter_number, section_id FROM inventions UNION ALL
            SELECT 'pickup', id, chapter_number, coalesce(section_id, after_section_id) FROM pickups UNION ALL
            SELECT 'recruit', npc_id, chapter_number, section_id FROM recruits UNION ALL
            SELECT 'monster class', id, chapter_number, section_id FROM monster_classes
          ) x JOIN sections s ON s.id = x.section WHERE s.chapter_number <> x.chapter_number`,
    describe: (r) =>
      `${r.kind} ${r.id} is in chapter ${r.chapter_number} but filed under ${r.section}, in another`,
  },
  {
    // The part comes from the first floor whose Geostone gives it, and can be placed from where
    // building the town starts. A part the town starts with is there before that.
    name: "photo of a Georama part not filed where the part can first be placed",
    sql: `WITH ${PLAY_ORDER}, need AS (
            SELECT p.id, p.section_id AS filed, t.georama_section_id AS start,
              (SELECT g.section_id FROM section_geostone_parts g JOIN ord ON ord.id = g.section_id
                WHERE g.georama_part_id = p.requires_georama_part_id ORDER BY ord.o LIMIT 1) AS geostone
            FROM photos p JOIN towns t ON t.id = p.town_id
            WHERE p.requires_georama_part_id IS NOT NULL AND t.georama_section_id IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM georama_starting_parts s
                WHERE s.town_id = t.id AND s.georama_part_id = p.requires_georama_part_id))
          SELECT id, filed, expected FROM (
            SELECT id, filed, CASE WHEN (SELECT o FROM ord WHERE id = geostone) >
              (SELECT o FROM ord WHERE id = start) THEN geostone ELSE start END AS expected FROM need)
          WHERE filed IS NOT expected`,
    describe: (r) =>
      `photo ${r.id} is filed under ${r.filed}; the part can first be placed at ${r.expected}`,
  },
  {
    name: "invention not filed where a recipe is first complete",
    sql: `WITH ${PLAY_ORDER}, recipe AS (
            SELECT x.invention_id AS inv, x.recipe, max(ord.o) AS o FROM invention_ideas x
            JOIN photos p ON p.id = x.photo_id JOIN ord ON ord.id = p.section_id GROUP BY 1, 2)
          SELECT i.id, i.section_id AS filed,
            (SELECT id FROM ord WHERE o = (SELECT min(o) FROM recipe WHERE inv = i.id)) AS expected
          FROM inventions i WHERE filed IS NOT expected`,
    describe: (r) =>
      `invention ${r.id} is filed under ${r.filed}; its first recipe is complete at ${r.expected}`,
  },
  {
    name: "variant of a variant",
    sql: `SELECT v.id FROM enemies v JOIN enemies m ON m.id = v.variant_of_id WHERE m.variant_of_id IS NOT NULL`,
    describe: (r) => `enemy ${r.id} is a variant of another variant`,
  },
  {
    name: "invention without a main recipe",
    sql: `SELECT i.id FROM inventions i WHERE NOT EXISTS (
            SELECT 1 FROM invention_ideas x WHERE x.invention_id = i.id AND x.recipe = 1)`,
    describe: (r) => `invention ${r.id} has no recipe 1`,
  },
  {
    name: "georama tasks don't add up to 100%",
    sql: `SELECT town_id, SUM(percent) AS total FROM georama_tasks GROUP BY town_id HAVING total <> 100`,
    describe: (r) => `georama tasks of ${r.town_id} add up to ${r.total}%`,
  },
  {
    name: "one-sided opposite abilities",
    sql: `SELECT a.id, a.opposite_id FROM abilities a JOIN abilities b ON b.id = a.opposite_id
          WHERE b.opposite_id IS NOT a.id`,
    describe: (r) => `ability ${r.id} cancels ${r.opposite_id}, but not the other way round`,
  },
  {
    name: "Ridepod part without its details",
    sql: `SELECT p.id, p.type FROM ridepod_parts p WHERE NOT EXISTS (
            SELECT 1 FROM ridepod_weapons w WHERE w.part_id = p.id UNION ALL
            SELECT 1 FROM ridepod_bodies b WHERE b.part_id = p.id UNION ALL
            SELECT 1 FROM ridepod_legs l WHERE l.part_id = p.id UNION ALL
            SELECT 1 FROM ridepod_energy_packs e WHERE e.part_id = p.id)`,
    describe: (r) => `Ridepod part ${r.id} (${r.type}) has no ${r.type} details`,
  },
  {
    name: "evolution across classes",
    sql: `SELECT e.from_id, e.to_id FROM monster_evolutions e
          JOIN monster_forms f ON f.id = e.from_id JOIN monster_forms t ON t.id = e.to_id
          WHERE f.class_id <> t.class_id`,
    describe: (r) => `${r.from_id} evolves into ${r.to_id} of another class`,
  },
  {
    name: "contest prize class from another contest",
    sql: `SELECT p.id FROM fishing_contest_prizes p JOIN fishing_contest_classes c ON c.id = p.class_id
          WHERE c.contest_id <> p.contest_id`,
    describe: (r) => `contest prize ${r.id} names a class of another contest`,
  },
  {
    name: "future area of a future area",
    sql: `SELECT f.id FROM towns f JOIN towns p ON p.id = f.present_town_id WHERE p.era <> 'present'`,
    describe: (r) => `town ${r.id} is the future of a town that isn't in the present`,
  },
  {
    name: "weapon tier",
    sql: `SELECT id, tier FROM weapons WHERE tier NOT BETWEEN 1 AND 9`,
    describe: (r) =>
      `weapon ${r.id} has tier ${r.tier}; tiers run 1 to 9 (the build-up charts' columns)`,
  },
  {
    name: "build-up into a lower tier",
    sql: `SELECT a.id AS fromId, b.id AS toId FROM weapon_build_ups u
          JOIN weapons a ON a.id = u.weapon_id JOIN weapons b ON b.id = u.target_id
          WHERE b.tier < a.tier`,
    describe: (r) => `${r.fromId} builds up into ${r.toId}, which is in a lower tier`,
  },
  {
    name: "dungeon floor off its floor map",
    sql: `SELECT id FROM sections WHERE dungeon_id IS NOT NULL
            AND (floor_number IS NULL OR map_x IS NULL OR map_y IS NULL)`,
    describe: (r) => `${r.id} is a floor of a dungeon without its number and cell on its floor map`,
  },
  {
    name: "floors sharing a number or a cell",
    sql: `SELECT a.id AS a, b.id AS b FROM sections a JOIN sections b
            ON b.dungeon_id = a.dungeon_id AND b.id > a.id
          WHERE b.floor_number = a.floor_number OR (b.map_x = a.map_x AND b.map_y = a.map_y)`,
    describe: (r) => `${r.a} and ${r.b} have one number or one cell on their dungeon's floor map`,
  },
  {
    name: "entrance or exit on a floor",
    sql: `SELECT d.id, s.id AS floor FROM dungeons d JOIN sections s ON s.dungeon_id = d.id
          WHERE (s.map_x = d.entrance_x AND s.map_y = d.entrance_y) OR (s.map_x = d.exit_x AND s.map_y = d.exit_y)`,
    describe: (r) => `${r.id}'s entrance or exit is in the cell of ${r.floor}`,
  },
  {
    name: "exit across the floor map",
    sql: `SELECT e.from_section_id AS a, e.to_section_id AS b FROM section_exits e
          JOIN sections a ON a.id = e.from_section_id JOIN sections b ON b.id = e.to_section_id
          WHERE a.dungeon_id IS NOT b.dungeon_id OR (a.map_x <> b.map_x AND a.map_y <> b.map_y)`,
    describe: (r) =>
      `${r.a} leads to ${r.b}, which is in another dungeon or neither in its row nor its column`,
  },
];

/** Every problem in the database, as readable lines; empty when all is well. */
export function checkDatabase(db: DatabaseSync): string[] {
  const problems: string[] = [];
  const integrity = db.prepare("PRAGMA integrity_check").all() as { integrity_check: string }[];
  for (const row of integrity)
    if (row.integrity_check !== "ok") problems.push(`integrity: ${row.integrity_check}`);
  const links = db.prepare("PRAGMA foreign_key_check").all() as Record<string, unknown>[];
  for (const row of links)
    problems.push(`broken link: ${row.table} row ${row.rowid} → ${row.parent}`);
  for (const rule of RULES)
    for (const row of db.prepare(rule.sql).all() as Record<string, unknown>[])
      problems.push(`${rule.name}: ${rule.describe(row)}`);
  return problems;
}
