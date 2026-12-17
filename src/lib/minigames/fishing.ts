// Fishing, worked out from the game data: the spots (a place and a spot in it, with the fish that
// live there), which fish can bite on a bait or lure at a spot, the best spot and bait for a fish,
// breeding both ways, the baits that train an aquarium fish for racing, and what fishing is for
// (the fishing medals, recruits who want a fish, trophies, contest first wins).
import { collectables, core } from "@/lib/gamedata";
import { fishing } from "@/lib/gamedata/fishing";
import { misc } from "@/lib/gamedata/misc";
import { tick } from "@/lib/gamedata/checklist/ticks";
import type { Fish } from "@/lib/gamedata/types";

export type Habitat = Fish["habitats"][number];

/** A place to fish: a town, a dungeon or a floor, and the spot in it when the data names one. */
export interface Spot {
  key: string;
  townId?: string;
  dungeonId?: string;
  sectionId?: string;
  spot?: string;
  /** The chapter it can first be fished in. */
  chapter: number;
  /** The fish that live there. */
  fish: { fishId: string }[];
}

const sectionChapter = new Map(core.sections.map((s) => [s.id, s.chapterNumber]));
const dungeonChapter = new Map(core.dungeons.map((d) => [d.id, d.chapterNumber]));
/** A town can be fished from the chapter of its first dungeon (Palm Brinks: 1). */
const townChapter = new Map<string, number>();
for (const d of core.dungeons)
  if (d.townId && !(townChapter.get(d.townId)! <= d.chapterNumber))
    townChapter.set(d.townId, d.chapterNumber);

const fishById = new Map(fishing.fish.map((f) => [f.id, f]));
export const fishOf = (id: string) => fishById.get(id);

/** The key of the spot a habitat is in. */
export const spotKey = (h: Habitat) => `${h.sectionId ?? h.dungeonId ?? h.townId}:${h.spot ?? ""}`;

/** The chapter a habitat can first be fished in. */
export const habitatChapter = (h: Habitat) =>
  (h.sectionId
    ? sectionChapter.get(h.sectionId)
    : h.dungeonId
      ? dungeonChapter.get(h.dungeonId)
      : townChapter.get(h.townId!)) ?? 9;

/** The earliest chapter a fish bites somewhere. */
export const fishChapter = (f: Fish) => Math.min(9, ...f.habitats.map(habitatChapter));

/** Every spot, earliest chapter first, in the order the data lists them. */
export const spots: Spot[] = (() => {
  const byKey = new Map<string, Spot>();
  for (const f of fishing.fish)
    for (const h of f.habitats) {
      const key = spotKey(h);
      let s = byKey.get(key);
      if (!s) {
        s = {
          key,
          ...(h.townId ? { townId: h.townId } : {}),
          ...(h.dungeonId ? { dungeonId: h.dungeonId } : {}),
          ...(h.sectionId ? { sectionId: h.sectionId } : {}),
          ...(h.spot ? { spot: h.spot } : {}),
          chapter: habitatChapter(h),
          fish: [],
        };
        byKey.set(key, s);
      }
      s.fish.push({ fishId: f.id });
    }
  return [...byKey.values()].sort((a, b) => a.chapter - b.chapter);
})();
const spotByKey = new Map(spots.map((s) => [s.key, s]));
export const spotOf = (key: string) => spotByKey.get(key);

/**
 * The fish that can bite at a spot on a bait or lure: those living there that like it, and those
 * that bite whatever the bait (Gummy, Bon).
 */
export function biters(spot: Spot, tackleId: string): string[] {
  return spot.fish
    .map((x) => x.fishId)
    .filter((id) => {
      const f = fishById.get(id);
      return !!f && (f.rejectIn != null || f.tackle.includes(tackleId));
    });
}

/** At a spot, the baits and lures that bring the same fish. */
export interface BaitMatch {
  spot: Spot;
  tackle: string[];
  /** The fish that can bite, the one wanted first. */
  biters: string[];
}

/**
 * The spots and baits for a fish, the fewest other fish that can bite first, then the earliest
 * chapter; baits that bring the same fish at a spot are one match. Up to a chapter when given.
 */
export function baitMatches(fishId: string, upToChapter = 9): BaitMatch[] {
  const f = fishById.get(fishId);
  if (!f) return [];
  const out: BaitMatch[] = [];
  for (const key of new Set(f.habitats.map(spotKey))) {
    const spot = spotByKey.get(key)!;
    if (spot.chapter > upToChapter) continue;
    // A fish that bites whatever the bait is caught on any of them.
    const tackle = f.rejectIn != null ? fishing.tackle.map((x) => x.itemId) : f.tackle;
    const groups = new Map<string, BaitMatch>();
    for (const id of tackle) {
      const who = biters(spot, id);
      if (!who.includes(fishId)) continue;
      const ordered = [fishId, ...who.filter((x) => x !== fishId)];
      const sig = ordered.join(",");
      const g = groups.get(sig);
      if (g) g.tackle.push(id);
      else groups.set(sig, { spot, tackle: [id], biters: ordered });
    }
    out.push(...groups.values());
  }
  return out.sort((a, b) => a.biters.length - b.biters.length || a.spot.chapter - b.spot.chapter);
}

/** The best spot and bait for a fish in each of its spots: the first match per spot. */
export const bestPerSpot = (fishId: string, upToChapter = 9) => {
  const seen = new Set<string>();
  return baitMatches(fishId, upToChapter).filter(
    (m) => !seen.has(m.spot.key) && !!seen.add(m.spot.key),
  );
};

// ─── times of day ──────────────────────────────────────────────────────────────────────────────────

/** The game's times of day for bites, each with its hours and the fish's field for it. */
export const BITE_TIMES = [
  { id: "morning", from: 6, to: 9, key: "biteMorning" },
  { id: "day", from: 9, to: 17, key: "biteDay" },
  { id: "evening", from: 17, to: 21, key: "biteEvening" },
  { id: "night", from: 21, to: 6, key: "biteNight" },
] as const;

export interface HourRange {
  from: number;
  to: number;
}

/** The hours of the times of day `keep` picks, neighbours joined (night into morning too). */
function hourRanges(keep: boolean[]): HourRange[] {
  const n = BITE_TIMES.length;
  const start = keep.findIndex((k, i) => k && !keep[(i + n - 1) % n]);
  if (start < 0) return [];
  const out: HourRange[] = [];
  for (let j = 0; j < n; j++) {
    const i = (start + j) % n;
    if (!keep[i]) continue;
    const prev = out.at(-1);
    if (prev && keep[(i + n - 1) % n] && j > 0) prev.to = BITE_TIMES[i].to;
    else out.push({ from: BITE_TIMES[i].from, to: BITE_TIMES[i].to });
  }
  return out;
}

/**
 * When a fish bites, from the game's weights by time of day: `hours` the hours it bites at all,
 * when that is not every hour, and `best` the hours it bites more than usual, when it has any.
 */
export function biteTimes(f: Fish): { hours?: HourRange[]; best?: HourRange[] } {
  const w = BITE_TIMES.map((x) => f[x.key]);
  const out: { hours?: HourRange[]; best?: HourRange[] } = {};
  if (w.some((x) => x === 0)) out.hours = hourRanges(w.map((x) => x > 0));
  if (w.some((x) => x > 1)) out.best = hourRanges(w.map((x) => x > 1));
  return out;
}

// ─── breeding ─────────────────────────────────────────────────────────────────────────────────────

/** What two fish can produce in the Breeding Tank, whichever order they are given in. */
export function breedingOutcomes(a: string, b: string): string[] {
  return [
    ...new Set(
      fishing.breeding
        .filter(
          (x) =>
            (x.parentAId === a && x.parentBId === b) || (x.parentAId === b && x.parentBId === a),
        )
        .map((x) => x.childId),
    ),
  ];
}

/** The pairs that can produce a fish. */
export const pairsFor = (childId: string): [string, string][] =>
  fishing.breeding.filter((x) => x.childId === childId).map((x) => [x.parentAId, x.parentBId]);

/** What a fish can produce, with the fish it is paired with. */
export const offspringOf = (fishId: string) =>
  fishing.breeding
    .filter((x) => x.parentAId === fishId || x.parentBId === fishId)
    .map((x) => ({
      partnerId: x.parentAId === fishId ? x.parentBId : x.parentAId,
      childId: x.childId,
    }));

// ─── racing ───────────────────────────────────────────────────────────────────────────────────────

/** The stats a race uses, each with the fish's multiplier for it. */
export const RACE_STATS = [
  { id: "boost", key: "raceBoost" },
  { id: "endurance", key: "raceEndurance" },
  { id: "tenacity", key: "raceTenacity" },
  { id: "stamina", key: "raceStamina" },
  { id: "strength", key: "raceStrength" },
] as const;

/** A species' race multipliers that differ from 1, strongest first. */
export const raceEdges = (f: Fish) =>
  RACE_STATS.map((s) => ({ stat: s.id, multiplier: f[s.key] }))
    .filter((x) => x.multiplier !== 1)
    .sort((a, b) => b.multiplier - a.multiplier);

/** The most a stat can be, and the most a fish's stats can add up to. */
export const STAT_CAP = 100;
export const STATS_TOTAL_CAP = 400;

/** A young fish's stat from its parents' values: the higher plus a seventh of the lower, rounded down. */
export const youngStat = (x: number, y: number) =>
  Math.min(STAT_CAP, Math.max(x, y) + Math.floor(Math.min(x, y) / 7));

/** The aquarium stats a bait can change, in the game's order. */
export const RACING_STATS = [
  "boost",
  "endurance",
  "tenacity",
  "stamina",
  "weight",
  "gender",
] as const;
export type RacingStat = (typeof RACING_STATS)[number];

/** The baits that change a stat when fed, and how, with what else each one changes. */
export const baitsForStat = (stat: RacingStat) =>
  fishing.feedEffects
    .filter((e) => e.stat === stat)
    .map((e) => ({
      itemId: e.itemId,
      change: e.change,
      also: fishing.feedEffects.filter((x) => x.itemId === e.itemId && x.stat !== stat),
    }));

// ─── goals ────────────────────────────────────────────────────────────────────────────────────────

/** Something fishing is for. Medals and recruits are ticked; trophies and first wins are not. */
export type FishingGoal =
  | {
      kind: "medal";
      tickId: string;
      sectionId: string;
      chapter: number;
      centimeters: number;
      /** The fish that live on the floor (on the floor itself, or on any fishing floor of its dungeon). */
      fish: string[];
    }
  | {
      kind: "recruit";
      tickId: string;
      npcId: string;
      chapter: number;
      fishId: string;
      centimeters: number | undefined;
    }
  | { kind: "trophy"; trophyId: string; name: string; chapter: number; fishId: string }
  | {
      kind: "first-win";
      contestId: string;
      classId: number | undefined;
      chapter: number;
      prize: { itemId: string | undefined; weaponId: string | undefined };
    };

export const fishingGoals: FishingGoal[] = (() => {
  const medals: FishingGoal[] = core.sections
    .filter((s) => s.medalFishingCentimeters != null)
    .map((s) => ({
      kind: "medal",
      tickId: tick.medal(s.id, "fishing"),
      sectionId: s.id,
      chapter: s.chapterNumber,
      centimeters: s.medalFishingCentimeters!,
      fish: fishing.fish
        .filter((f) =>
          f.habitats.some(
            (h) => h.sectionId === s.id || (!!h.dungeonId && h.dungeonId === s.dungeonId),
          ),
        )
        .map((f) => f.id),
    }));
  const recruits: FishingGoal[] = collectables.recruits.flatMap((r) =>
    r.requirements
      .filter((q) => q.fishId)
      .map((q) => ({
        kind: "recruit" as const,
        tickId: tick.recruit(r.npcId),
        npcId: r.npcId,
        chapter: r.chapterNumber,
        fishId: q.fishId!,
        centimeters: q.minimumCentimeters,
      })),
  );
  const trophies: FishingGoal[] = misc.trophies
    .filter((x) => x.fishId)
    .map((x) => ({
      kind: "trophy",
      trophyId: x.id,
      name: x.name,
      chapter: fishChapter(fishById.get(x.fishId!)!),
      fishId: x.fishId!,
    }));
  const wins: FishingGoal[] = fishing.contests.flatMap((c) =>
    c.prizes
      .filter((p) => p.prizeSet === "first-win")
      .map((p) => ({
        kind: "first-win" as const,
        contestId: c.id,
        classId: p.classId,
        chapter: c.fromChapterNumber ?? 9,
        prize: { itemId: p.itemId, weaponId: p.weaponId },
      })),
  );
  return [...medals, ...recruits, ...trophies, ...wins].sort((a, b) => a.chapter - b.chapter);
})();

/** The goals that ask for a fish: recruits and trophies naming it, medals on floors where it lives. */
export const goalsForFish = (fishId: string) =>
  fishingGoals.filter((g) =>
    g.kind === "medal" ? g.fish.includes(fishId) : "fishId" in g && g.fishId === fishId,
  );

/** A catch's weight in grams: its length times its species' grams per centimeter. */
export const fishWeight = (f: Pick<Fish, "gramsPerCentimeter">, cm: number) =>
  f.gramsPerCentimeter * cm;

/**
 * The lengths a species is caught at (on a short cast), in centimeters: none shorter than half its
 * median or longer than twice its typical max less the median.
 */
export const lengthRange = (f: Pick<Fish, "medianLength" | "typicalMaxLength">) => ({
  min: Math.ceil(f.medianLength / 2),
  median: f.medianLength,
  typicalMax: f.typicalMaxLength,
  max: 2 * f.typicalMaxLength - f.medianLength,
});

/** Every species, heaviest typical big catch first (for the weigh-in). */
export const heaviestFish = () =>
  [...fishing.fish].sort(
    (a, b) =>
      fishWeight(b, b.typicalMaxLength) - fishWeight(a, a.typicalMaxLength) ||
      a.name.localeCompare(b.name),
  );
