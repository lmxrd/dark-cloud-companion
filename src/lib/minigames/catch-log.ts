// The catch log as a CSV file, in the columns of the catch-log template: one row a catch, the rod's
// stats as they were, names as the game shows them.
import { names } from "@/lib/gamedata";
import type { FishCatch } from "@/lib/state/profiles";
import { spotOf } from "./fishing";
import { rodStats } from "./fishing-rods";

const field = (v: string | number | undefined) => {
  const s = v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

const placeName = (key: string | undefined) => {
  const s = key ? spotOf(key) : undefined;
  if (!s) return "";
  const place = s.sectionId
    ? names.sections[s.sectionId]
    : s.dungeonId
      ? names.dungeons[s.dungeonId]
      : names.towns[s.townId!];
  return [place, s.spot].filter(Boolean).join(" · ");
};

/** The log as CSV text, oldest catch first. */
export function catchesToCsv(catches: FishCatch[]): string {
  const header = [
    "species",
    "length_cm",
    "fp",
    "rod",
    "tackle",
    ...rodStats.map((s) => s.id),
    "place",
    "notes",
  ];
  const rows = [...catches]
    .sort((a, b) => a.at - b.at)
    .map((c) => [
      names.fish[c.fishId] ?? c.fishId,
      c.centimeters,
      c.fp,
      c.rod,
      c.tackleId ? (names.items[c.tackleId] ?? c.tackleId) : undefined,
      ...rodStats.map((s) => c.stats[s.id]),
      placeName(c.spot),
      c.notes,
    ]);
  return [header, ...rows].map((r) => r.map(field).join(",")).join("\n") + "\n";
}
