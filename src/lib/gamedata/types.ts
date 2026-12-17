/**
 * Shapes of the game-data files that `cli/db/export.ts` writes from `drizzle/game.db` into
 * `src/gamedata/` (generated, not committed). Row types come straight from the database schema, so
 * a schema change shows up here as a type error. Empty values are left out of the files, which is
 * why every nullable column is an optional field.
 */
import type * as db from "@/db/schema";

/** A table row as exported: nullable columns become optional fields without `null`. */
export type Row<T> = {
  [K in keyof T as null extends T[K] ? never : K]: T[K];
} & {
  [K in keyof T as null extends T[K] ? K : never]?: Exclude<T[K], null>;
};
type Select<T extends { $inferSelect: unknown }> = Row<T["$inferSelect"]>;

/** Something you can get: exactly one of these ids is set. */
export interface ProductRef {
  itemId?: string;
  weaponId?: string;
  ridepodPartId?: string;
  ridepodCoreId?: string;
}
/** A reward or prize: what, and how many. */
export type Reward = ProductRef & { quantity: number };

// ─── names.json (always loaded) ──────────────────────────────────────────────────────────────────

/** Display names by id, so every other file can reference things by id only. */
export interface Names {
  items: Record<string, string>;
  weapons: Record<string, string>;
  ridepodParts: Record<string, string>;
  ridepodCores: Record<string, string>;
  enemies: Record<string, string>;
  photos: Record<string, string>;
  inventions: Record<string, string>;
  npcs: Record<string, string>;
  sections: Record<string, string>;
  towns: Record<string, string>;
  dungeons: Record<string, string>;
  georamaParts: Record<string, string>;
  fish: Record<string, string>;
  shops: Record<string, string>;
  abilities: Record<string, string>;
  monsterClasses: Record<string, string>;
}

// ─── core.json (always loaded) ───────────────────────────────────────────────────────────────────

export type Chapter = Select<typeof db.chapters>;
/**
 * A section; `sphedaPrize` is its first-win Spheda prize (the medal prize). Derived: `abs` and
 * `gilda` for clearing it once (Star Key areas left out), set when not zero.
 */
export type Section = Select<typeof db.sections> & {
  sphedaPrize?: Reward;
  abs?: number;
  gilda?: number;
};
export type Dungeon = Select<typeof db.dungeons>;
export type Town = Select<typeof db.towns>;

export interface Core {
  chapters: Chapter[];
  /** All sections in play order (chapter, then position). */
  sections: Section[];
  dungeons: Dungeon[];
  towns: Town[];
}

// ─── collectables.json: everything that can be ticked off ────────────────────────────────────────

export type Photo = Select<typeof db.photos> & {
  /** The enemy it is a photo of (a scoop taken while that enemy is about). */
  enemyId?: string;
};
export type Invention = Select<typeof db.inventions> & {
  /** Photo ids per recipe; the first is the main recipe. */
  recipes: string[][];
  /** Materials it costs. */
  items: { itemId: string; quantity: number }[];
};
export type Pickup = Select<typeof db.pickups>;
export type Recruit = Select<typeof db.recruits> & {
  requirements: Omit<Select<typeof db.recruitRequirements>, "id" | "npcId">[];
  /** What the person gives: when asked to join or once joined. */
  gifts: Omit<Select<typeof db.recruitGifts>, "id" | "npcId">[];
};
export type GeoramaGoal = Omit<Select<typeof db.georamaGoals>, "taskId"> & {
  /** Where its requirement is found: the Geostone's floor or the recruit's point in the story. */
  foundSectionId?: string;
};
export type GeoramaTask = Select<typeof db.georamaTasks> & {
  goals: GeoramaGoal[];
  /** For a task without goals of its own: the floor whose Geostone reveals it. */
  foundSectionId?: string;
};
export type MonsterClass = Select<typeof db.monsterClasses>;

export interface Collectables {
  photos: Photo[];
  inventions: Invention[];
  pickups: Pickup[];
  recruits: Recruit[];
  /** Per town, in order; the goals are what gets ticked. */
  georamaTasks: GeoramaTask[];
  /** The badges to collect, one per class. */
  monsterClasses: MonsterClass[];
  photoLevels: Select<typeof db.photoLevels>[];
}

// ─── chapter/<n>.json: per-floor detail, loaded with the chapter ─────────────────────────────────

/** An enemy on a floor; `type` is set for bosses, sub-bosses and mimics. */
export type FloorEnemy = Omit<Select<typeof db.sectionEnemies>, "sectionId"> & {
  type?: Exclude<(typeof db.ENEMY_TYPES)[number], "normal">;
};
export interface FloorDetail {
  enemies: FloorEnemy[];
  /** Georama materials found on the floor. */
  georamaItems: string[];
  /** Georama parts its geostone unlocks. */
  geostoneParts: string[];
  /** first / second / repeat win. */
  sphedaPrizes: Partial<Record<(typeof db.SPHEDA_PRIZE_TIERS)[number], Reward>>;
  rewards: (Reward & { character?: (typeof db.CHARACTERS)[number] })[];
  exits: { toSectionId: string; type: (typeof db.EXIT_TYPES)[number] }[];
  /** Derived: ABS and gilda of all enemies outside / inside the Star Key area. */
  totals: { abs: number; gilda: number; starAreaAbs?: number; starAreaGilda?: number };
  /** What its chests can hold, heaviest first. */
  chest: Omit<Select<typeof db.sectionChestItems>, "id" | "sectionId">[];
}
/** Floors and fights of one chapter, by section id. */
export type ChapterDetail = Record<string, FloorDetail>;

// ─── where things come from (weapons.json, items.json) ───────────────────────────────────────────

/** When a shop listing can be bought (the `availability()` columns of the schema). */
export interface Availability {
  fromChapterNumber?: number;
  afterSectionId?: string;
  afterRecruitNpcId?: string;
  afterGeoramaTaskId?: number;
  untilChapterNumber?: number;
  untilSectionId?: string;
  untilRecruitNpcId?: string;
}

/** Every way to get one thing. Lists are left out when empty. */
export interface Sources {
  shops?: (Availability & { shopId: string; price?: number; purchaseLimit?: number })[];
  inventions?: string[];
  drops?: { enemyId: string; method?: (typeof db.DROP_METHODS)[number] }[];
  pickups?: number[];
  dungeons?: string[];
  /**
   * Floors whose chests can hold it; derived: its chance per chest there, in percent. Not in the
   * exported files (the browser never needs it): the database pages add it, `withChests`.
   */
  chests?: { sectionId: string; quantity: number; percent: number }[];
  sphedaPrizes?: {
    sectionId: string;
    tier: (typeof db.SPHEDA_PRIZE_TIERS)[number];
    quantity: number;
  }[];
  sectionRewards?: {
    sectionId: string;
    character?: (typeof db.CHARACTERS)[number];
    quantity: number;
  }[];
  georamaRewards?: { townId: string; quantity: number }[];
  contestPrizes?: {
    contestId: string;
    classId?: number;
    place: number;
    prizeSet: (typeof db.PRIZE_SETS)[number];
    /** Its number in the placing's list, where the order is known. */
    position?: number;
    quantity: number;
  }[];
  monsterRewards?: { classId: string; level: number; quantity: number }[];
  photoLevels?: number[];
  startingEquipment?: (typeof db.EQUIPMENT_OWNERS)[number][];
  /** Given by a person when asked to join or once joined. */
  recruitGifts?: {
    npcId: string;
    moment: (typeof db.RECRUIT_GIFT_MOMENTS)[number];
    quantity: number;
  }[];
  /** Weapons: built up from these weapons. */
  buildUpFrom?: string[];
}

export type Weapon = Select<typeof db.weapons> & {
  abilities: string[];
  /** Weapons it can be built up into. */
  buildsInto: string[];
  /** Enemies to defeat with it before it can be built up. */
  killRequirements: string[];
  /** When its Attack counts for more or less (Lamb's Sword), in the game's hours. */
  attackByTime?: Omit<Select<typeof db.weaponAttackByTime>, "weaponId">[];
  sources: Sources;
};
export type Ability = Select<typeof db.abilities>;
export interface Weapons {
  weapons: Weapon[];
  abilities: Ability[];
  /** Derived: the first chapter each kill-requirement enemy appears in. */
  killEnemyChapters: Record<string, number>;
  /** Derived: the first section (in play order) each kill-requirement enemy appears in. */
  killEnemySections: Record<string, string>;
}

export type Item = Select<typeof db.items> & {
  effects: Omit<Select<typeof db.itemEffects>, "id" | "itemId">[];
  sources: Sources;
};
export interface Items {
  items: Item[];
}

// ─── enemies.json ────────────────────────────────────────────────────────────────────────────────

export type Enemy = Select<typeof db.enemies> & {
  drops: Omit<Select<typeof db.enemyDrops>, "enemyId">[];
  /** Floors and fights it appears in. */
  sections: { sectionId: string; count: number; starArea?: boolean }[];
};
export interface Enemies {
  enemies: Enemy[];
}

// ─── shops.json ──────────────────────────────────────────────────────────────────────────────────

export type ShopStock = Omit<Select<typeof db.shopStock>, "shopId">;
export type Shop = Select<typeof db.shops> & { stock: ShopStock[] };
export interface Shops {
  shops: Shop[];
}

// ─── ridepod.json ────────────────────────────────────────────────────────────────────────────────

export type RidepodPart = Select<typeof db.ridepodParts> & {
  weapon?: Omit<Select<typeof db.ridepodWeapons>, "partId" | "partType">;
  body?: Omit<Select<typeof db.ridepodBodies>, "partId" | "partType">;
  legs?: Omit<Select<typeof db.ridepodLegs>, "partId" | "partType">;
  energyPack?: Omit<Select<typeof db.ridepodEnergyPacks>, "partId" | "partType">;
  sources: Sources;
};
export type RidepodCore = Select<typeof db.ridepodCores> & { sources: Sources };
export interface Ridepod {
  parts: RidepodPart[];
  cores: RidepodCore[];
  shieldKitCosts: Select<typeof db.shieldKitCosts>[];
}

// ─── georama.json ────────────────────────────────────────────────────────────────────────────────

export type GeoramaPart = Select<typeof db.georamaParts> & {
  items: { itemId: string; quantity: number }[];
};
export interface Georama {
  parts: GeoramaPart[];
  /** Per town: which parts it can build, and how many at most. */
  townParts: Select<typeof db.georamaTownParts>[];
  startingParts: Select<typeof db.georamaStartingParts>[];
  townRewards: Select<typeof db.georamaTownRewards>[];
  housingRequirements: Select<typeof db.npcHousingRequirements>[];
}

// ─── monsters.json ───────────────────────────────────────────────────────────────────────────────

export type MonsterForm = Select<typeof db.monsterForms> & {
  evolvesInto: Omit<Select<typeof db.monsterEvolutions>, "fromId">[];
};
export interface Monsters {
  forms: MonsterForm[];
  unlocks: Select<typeof db.monsterClassUnlocks>[];
  levelRewards: Select<typeof db.monsterClassLevelRewards>[];
  titles: Select<typeof db.monsterTitles>[];
}

// ─── fishing.json ────────────────────────────────────────────────────────────────────────────────

export type Fish = Select<typeof db.fish> & {
  habitats: Omit<Select<typeof db.fishHabitats>, "id" | "fishId">[];
  /** Baits and lures that attract it. */
  tackle: string[];
};
export type FishingContest = Select<typeof db.fishingContests> & {
  classes: Omit<Select<typeof db.fishingContestClasses>, "contestId">[];
  prizes: Omit<Select<typeof db.fishingContestPrizes>, "contestId">[];
};
export interface Fishing {
  fish: Fish[];
  breeding: Select<typeof db.fishBreeding>[];
  tackle: Select<typeof db.fishingTackle>[];
  feedEffects: Select<typeof db.fishFeedEffects>[];
  rodStats: Select<typeof db.fishingRodStats>[];
  contests: FishingContest[];
}

// ─── misc.json ───────────────────────────────────────────────────────────────────────────────────

export type Trophy = Select<typeof db.trophies> & { weapons?: string[] };
export type Npc = Select<typeof db.npcs> & {
  skills: Omit<Select<typeof db.npcSkills>, "npcId">[];
};
export interface Misc {
  /** What breaking things in dungeons gives, by story stage (the stage's start first). */
  throwableDrops: Omit<Select<typeof db.throwableDrops>, "id">[];
  trophies: Trophy[];
  npcs: Npc[];
}

// ─── planner.json: what the weapon planner reads, nothing more ───────────────────────────────────
// The planner runs in a web worker; this file holds only the rows and fields it uses, cut from the
// files above, so that the worker doesn't load them whole.

type PlannerSources = Pick<Sources, "shops"> & {
  sphedaPrizes?: Pick<NonNullable<Sources["sphedaPrizes"]>[number], "sectionId">[];
};
export interface PlannerData {
  weapons: {
    weapons: (Omit<
      Weapon,
      "description" | "sources" | "gameId" | "nameJa" | "baseWhp" | "sellPrice" | "attackByTime"
    > & {
      sources: Pick<Sources, "shops">;
    })[];
    killEnemyChapters: Weapons["killEnemyChapters"];
    killEnemySections: Weapons["killEnemySections"];
  };
  /** Items that are synth materials, coins or invention materials. */
  items: {
    items: (Omit<
      Item,
      | "description"
      | "effects"
      | "sources"
      | "gameId"
      | "nameJa"
      | "sellPrice"
      | "equipCharacter"
      | "equipSlot"
      | "powerupCharacter"
      | "powerupStat"
      | "powerupAmount"
    > & { sources: PlannerSources })[];
  };
  shops: { shops: Omit<Shop, "stock" | "name">[] };
  /** Allies whose skills help build weapons. */
  misc: {
    npcs: (Pick<Npc, "id" | "name"> & { skills: Pick<Npc["skills"][number], "weaponType">[] })[];
  };
  collectables: {
    recruits: Pick<Recruit, "npcId" | "chapterNumber" | "sectionId" | "untilChapterNumber">[];
    photos: Pick<Photo, "id" | "chapterNumber" | "sectionId">[];
    inventions: (Pick<Invention, "weaponId" | "recipes" | "items"> & { weaponId: string })[];
  };
  core: { sections: Pick<Section, "id" | "chapterNumber" | "abs" | "gilda">[] };
  names: Pick<Names, "items" | "enemies" | "shops" | "sections" | "npcs">;
}
