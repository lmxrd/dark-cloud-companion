CREATE TABLE `monster_titles` (
	`class_id` text NOT NULL,
	`level` integer NOT NULL,
	`title` text NOT NULL,
	PRIMARY KEY(`class_id`, `level`),
	FOREIGN KEY (`class_id`) REFERENCES `monster_classes`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "monster_titles_level" CHECK("monster_titles"."level" BETWEEN 1 AND 99)
);
--> statement-breakpoint
CREATE TABLE `section_chest_items` (
	`id` integer PRIMARY KEY NOT NULL,
	`section_id` text NOT NULL,
	`item_id` text,
	`weapon_id` text,
	`quantity` integer DEFAULT 1 NOT NULL,
	`weight` integer NOT NULL,
	FOREIGN KEY (`section_id`) REFERENCES `sections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`weapon_id`) REFERENCES `weapons`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "section_chest_items_thing" CHECK(("section_chest_items"."item_id" IS NOT NULL) + ("section_chest_items"."weapon_id" IS NOT NULL) = 1),
	CONSTRAINT "section_chest_items_quantity" CHECK("section_chest_items"."quantity" >= 1),
	CONSTRAINT "section_chest_items_weight" CHECK("section_chest_items"."weight" >= 1)
);
--> statement-breakpoint
CREATE TABLE `throwable_drops` (
	`id` integer PRIMARY KEY NOT NULL,
	`from_section_id` text,
	`item_id` text NOT NULL,
	`chance_percent` real NOT NULL,
	FOREIGN KEY (`from_section_id`) REFERENCES `sections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "throwable_drops_chance" CHECK("throwable_drops"."chance_percent" > 0 AND "throwable_drops"."chance_percent" <= 100)
);
--> statement-breakpoint
CREATE TABLE `weapon_attack_by_time` (
	`weapon_id` text NOT NULL,
	`from_hour` integer NOT NULL,
	`to_hour` integer NOT NULL,
	`percent` integer NOT NULL,
	PRIMARY KEY(`weapon_id`, `from_hour`),
	FOREIGN KEY (`weapon_id`) REFERENCES `weapons`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "weapon_attack_by_time_from_hour" CHECK("weapon_attack_by_time"."from_hour" BETWEEN 0 AND 23),
	CONSTRAINT "weapon_attack_by_time_to_hour" CHECK("weapon_attack_by_time"."to_hour" BETWEEN 0 AND 23),
	CONSTRAINT "weapon_attack_by_time_percent" CHECK("weapon_attack_by_time"."percent" >= 0)
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_fish_habitats` (
	`id` integer PRIMARY KEY NOT NULL,
	`fish_id` text NOT NULL,
	`section_id` text,
	`dungeon_id` text,
	`town_id` text,
	`spot` text,
	FOREIGN KEY (`fish_id`) REFERENCES `fish`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`section_id`) REFERENCES `sections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`dungeon_id`) REFERENCES `dungeons`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`town_id`) REFERENCES `towns`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "fish_habitats_place" CHECK(("__new_fish_habitats"."section_id" IS NOT NULL) + ("__new_fish_habitats"."dungeon_id" IS NOT NULL) + ("__new_fish_habitats"."town_id" IS NOT NULL) = 1)
);
--> statement-breakpoint
INSERT INTO `__new_fish_habitats`("id", "fish_id", "section_id", "dungeon_id", "town_id", "spot") SELECT "id", "fish_id", "section_id", "dungeon_id", "town_id", "spot" FROM `fish_habitats`;--> statement-breakpoint
DROP TABLE `fish_habitats`;--> statement-breakpoint
ALTER TABLE `__new_fish_habitats` RENAME TO `fish_habitats`;--> statement-breakpoint
CREATE TABLE `__new_items` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`game_id` integer,
	`name_ja` text,
	`type` text,
	`description` text,
	`max_stack` integer,
	`photo_capacity` integer,
	`sell_price` integer,
	`equip_character` text,
	`equip_slot` text,
	`synth_category` text,
	`synth_point_cost` integer,
	`synth_attack` integer,
	`synth_flame` integer,
	`synth_chill` integer,
	`synth_lightning` integer,
	`synth_cyclone` integer,
	`synth_smash` integer,
	`synth_exorcism` integer,
	`synth_beast` integer,
	`synth_scale` integer,
	`synth_durability` integer,
	`ability_id` text,
	`powerup_character` text,
	`powerup_stat` text,
	`powerup_amount` integer,
	FOREIGN KEY (`ability_id`) REFERENCES `abilities`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "items_id" CHECK("__new_items"."id" GLOB '[a-z0-9]*' AND "__new_items"."id" NOT GLOB '*[^a-z0-9-]*'),
	CONSTRAINT "items_type" CHECK("__new_items"."type" IN ('material', 'functional', 'clothing', 'coin', 'badge', 'fishing', 'ridepod-accessory', 'synth-only', 'key')),
	CONSTRAINT "items_equip_character" CHECK("__new_items"."equip_character" IN ('max', 'monica')),
	CONSTRAINT "items_equip_slot" CHECK("__new_items"."equip_slot" IN ('clothes', 'hat', 'hair-ornament', 'shoes')),
	CONSTRAINT "items_equip" CHECK(("__new_items"."equip_character" IS NULL) + ("__new_items"."equip_slot" IS NULL) IN (0, 2)),
	CONSTRAINT "items_synth_category" CHECK("__new_items"."synth_category" IN ('attack', 'flame', 'chill', 'lightning', 'cyclone', 'smash', 'exorcism', 'beast', 'scale', 'gems', 'durable')),
	CONSTRAINT "items_synth_point_cost" CHECK("__new_items"."synth_point_cost" >= 0),
	CONSTRAINT "items_max_stack" CHECK("__new_items"."max_stack" >= 1),
	CONSTRAINT "items_photo_capacity" CHECK("__new_items"."photo_capacity" >= 1),
	CONSTRAINT "items_sell_price" CHECK("__new_items"."sell_price" >= 0),
	CONSTRAINT "items_powerup_character" CHECK("__new_items"."powerup_character" IN ('max', 'monica', 'either')),
	CONSTRAINT "items_powerup_stat" CHECK("__new_items"."powerup_stat" IN ('hp', 'defense')),
	CONSTRAINT "items_powerup" CHECK(("__new_items"."powerup_character" IS NULL) + ("__new_items"."powerup_stat" IS NULL) + ("__new_items"."powerup_amount" IS NULL) IN (0, 3)),
	CONSTRAINT "items_powerup_amount" CHECK("__new_items"."powerup_amount" >= 1)
);
--> statement-breakpoint
INSERT INTO `__new_items`("id", "name", "game_id", "name_ja", "type", "description", "max_stack", "photo_capacity", "sell_price", "equip_character", "equip_slot", "synth_category", "synth_point_cost", "synth_attack", "synth_flame", "synth_chill", "synth_lightning", "synth_cyclone", "synth_smash", "synth_exorcism", "synth_beast", "synth_scale", "synth_durability", "ability_id", "powerup_character", "powerup_stat", "powerup_amount") SELECT "id", "name", NULL, NULL, "type", "description", "max_stack", "photo_capacity", "sell_price", "equip_character", "equip_slot", "synth_category", "synth_point_cost", "synth_attack", "synth_flame", "synth_chill", "synth_lightning", "synth_cyclone", "synth_smash", "synth_exorcism", "synth_beast", "synth_scale", "synth_durability", "ability_id", "powerup_character", "powerup_stat", "powerup_amount" FROM `items`;--> statement-breakpoint
DROP TABLE `items`;--> statement-breakpoint
ALTER TABLE `__new_items` RENAME TO `items`;--> statement-breakpoint
CREATE UNIQUE INDEX `items_name_unique` ON `items` (`name`);--> statement-breakpoint
CREATE TABLE `__new_fish` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`game_id` integer,
	`name_ja` text,
	`reject_in` text,
	`item_id` text,
	`fp_per_centimeter` real NOT NULL,
	`grams_per_centimeter` integer NOT NULL,
	`median_length` integer NOT NULL,
	`typical_max_length` integer NOT NULL,
	`bite_morning` real NOT NULL,
	`bite_day` real NOT NULL,
	`bite_evening` real NOT NULL,
	`bite_night` real NOT NULL,
	`race_boost` real NOT NULL,
	`race_endurance` real NOT NULL,
	`race_tenacity` real NOT NULL,
	`race_stamina` real NOT NULL,
	`race_strength` real NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "fish_id" CHECK("__new_fish"."id" GLOB '[a-z0-9]*' AND "__new_fish"."id" NOT GLOB '*[^a-z0-9-]*'),
	CONSTRAINT "fish_reject_in" CHECK("__new_fish"."reject_in" IN ('fresh', 'ocean')),
	CONSTRAINT "fish_fp_per_centimeter" CHECK("__new_fish"."fp_per_centimeter" > 0),
	CONSTRAINT "fish_grams_per_centimeter" CHECK("__new_fish"."grams_per_centimeter" >= 1),
	CONSTRAINT "fish_median_length" CHECK("__new_fish"."median_length" >= 1),
	CONSTRAINT "fish_typical_max_length" CHECK("__new_fish"."typical_max_length" > "__new_fish"."median_length"),
	CONSTRAINT "fish_bite" CHECK("__new_fish"."bite_morning" BETWEEN 0 AND 2 AND "__new_fish"."bite_day" BETWEEN 0 AND 2 AND "__new_fish"."bite_evening" BETWEEN 0 AND 2 AND "__new_fish"."bite_night" BETWEEN 0 AND 2),
	CONSTRAINT "fish_race" CHECK("__new_fish"."race_boost" BETWEEN 0.5 AND 1.5 AND "__new_fish"."race_endurance" BETWEEN 0.5 AND 1.5 AND "__new_fish"."race_tenacity" BETWEEN 0.5 AND 1.5 AND "__new_fish"."race_stamina" BETWEEN 0.5 AND 1.5 AND "__new_fish"."race_strength" BETWEEN 0.5 AND 1.5)
);
--> statement-breakpoint
INSERT INTO `__new_fish`("id", "name", "game_id", "name_ja", "reject_in", "item_id", "fp_per_centimeter", "grams_per_centimeter", "median_length", "typical_max_length", "bite_morning", "bite_day", "bite_evening", "bite_night", "race_boost", "race_endurance", "race_tenacity", "race_stamina", "race_strength") SELECT "id", "name", NULL, NULL, "reject_in", "item_id", CASE "id" WHEN 'baku-baku' THEN 1.3 WHEN 'baron-garayan' THEN 2.0 WHEN 'bobo' THEN 1.0 WHEN 'bon' THEN 0.8 WHEN 'den' THEN 1.0 WHEN 'gobbler' THEN 1.2 WHEN 'gummy' THEN 0.5 WHEN 'hama-hama' THEN 1.4 WHEN 'heela' THEN 0.7 WHEN 'kaji' THEN 1.5 WHEN 'mardan-garayan' THEN 4.0 WHEN 'negie' THEN 0.8 WHEN 'niler' THEN 1.0 WHEN 'nonky' THEN 1.1 WHEN 'piccoly' THEN 0.7 WHEN 'priscleen' THEN 0.8 WHEN 'tarton' THEN 0.9 WHEN 'umadakara' THEN 1.4 END, CASE "id" WHEN 'baku-baku' THEN 50 WHEN 'baron-garayan' THEN 70 WHEN 'bobo' THEN 60 WHEN 'bon' THEN 40 WHEN 'den' THEN 60 WHEN 'gobbler' THEN 50 WHEN 'gummy' THEN 30 WHEN 'hama-hama' THEN 50 WHEN 'heela' THEN 30 WHEN 'kaji' THEN 60 WHEN 'mardan-garayan' THEN 80 WHEN 'negie' THEN 30 WHEN 'niler' THEN 40 WHEN 'nonky' THEN 45 WHEN 'piccoly' THEN 20 WHEN 'priscleen' THEN 60 WHEN 'tarton' THEN 60 WHEN 'umadakara' THEN 60 END, CASE "id" WHEN 'baku-baku' THEN 60 WHEN 'baron-garayan' THEN 80 WHEN 'bobo' THEN 50 WHEN 'bon' THEN 50 WHEN 'den' THEN 50 WHEN 'gobbler' THEN 60 WHEN 'gummy' THEN 40 WHEN 'hama-hama' THEN 50 WHEN 'heela' THEN 40 WHEN 'kaji' THEN 80 WHEN 'mardan-garayan' THEN 40 WHEN 'negie' THEN 40 WHEN 'niler' THEN 40 WHEN 'nonky' THEN 50 WHEN 'piccoly' THEN 40 WHEN 'priscleen' THEN 50 WHEN 'tarton' THEN 40 WHEN 'umadakara' THEN 60 END, CASE "id" WHEN 'baku-baku' THEN 100 WHEN 'baron-garayan' THEN 90 WHEN 'bobo' THEN 106 WHEN 'bon' THEN 80 WHEN 'den' THEN 80 WHEN 'gobbler' THEN 120 WHEN 'gummy' THEN 50 WHEN 'hama-hama' THEN 106 WHEN 'heela' THEN 50 WHEN 'kaji' THEN 145 WHEN 'mardan-garayan' THEN 80 WHEN 'negie' THEN 50 WHEN 'niler' THEN 65 WHEN 'nonky' THEN 130 WHEN 'piccoly' THEN 50 WHEN 'priscleen' THEN 80 WHEN 'tarton' THEN 80 WHEN 'umadakara' THEN 90 END, CASE "id" WHEN 'baku-baku' THEN 1 WHEN 'baron-garayan' THEN 0.5 WHEN 'bobo' THEN 1 WHEN 'bon' THEN 1 WHEN 'den' THEN 1 WHEN 'gobbler' THEN 1 WHEN 'gummy' THEN 1 WHEN 'hama-hama' THEN 0 WHEN 'heela' THEN 1 WHEN 'kaji' THEN 0 WHEN 'mardan-garayan' THEN 0.5 WHEN 'negie' THEN 0.5 WHEN 'niler' THEN 1 WHEN 'nonky' THEN 1 WHEN 'piccoly' THEN 0 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 1 WHEN 'umadakara' THEN 1.5 END, CASE "id" WHEN 'baku-baku' THEN 0.5 WHEN 'baron-garayan' THEN 1.5 WHEN 'bobo' THEN 0.5 WHEN 'bon' THEN 1 WHEN 'den' THEN 0.5 WHEN 'gobbler' THEN 0.5 WHEN 'gummy' THEN 1 WHEN 'hama-hama' THEN 1 WHEN 'heela' THEN 1 WHEN 'kaji' THEN 1 WHEN 'mardan-garayan' THEN 0 WHEN 'negie' THEN 1 WHEN 'niler' THEN 1 WHEN 'nonky' THEN 1 WHEN 'piccoly' THEN 1 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 0.5 WHEN 'umadakara' THEN 0.5 END, CASE "id" WHEN 'baku-baku' THEN 1 WHEN 'baron-garayan' THEN 0.5 WHEN 'bobo' THEN 1 WHEN 'bon' THEN 1 WHEN 'den' THEN 1 WHEN 'gobbler' THEN 1 WHEN 'gummy' THEN 1 WHEN 'hama-hama' THEN 0 WHEN 'heela' THEN 0.5 WHEN 'kaji' THEN 0.5 WHEN 'mardan-garayan' THEN 1.5 WHEN 'negie' THEN 1 WHEN 'niler' THEN 1 WHEN 'nonky' THEN 0.5 WHEN 'piccoly' THEN 1 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 1 WHEN 'umadakara' THEN 0 END, CASE "id" WHEN 'baku-baku' THEN 0.5 WHEN 'baron-garayan' THEN 0 WHEN 'bobo' THEN 1 WHEN 'bon' THEN 1 WHEN 'den' THEN 1 WHEN 'gobbler' THEN 0.5 WHEN 'gummy' THEN 1 WHEN 'hama-hama' THEN 1 WHEN 'heela' THEN 1 WHEN 'kaji' THEN 0 WHEN 'mardan-garayan' THEN 0.5 WHEN 'negie' THEN 1 WHEN 'niler' THEN 1 WHEN 'nonky' THEN 0.5 WHEN 'piccoly' THEN 0 WHEN 'priscleen' THEN 0.5 WHEN 'tarton' THEN 0.5 WHEN 'umadakara' THEN 0.5 END, CASE "id" WHEN 'baku-baku' THEN 1.02 WHEN 'baron-garayan' THEN 1.05 WHEN 'bobo' THEN 0.98 WHEN 'bon' THEN 0.95 WHEN 'den' THEN 1 WHEN 'gobbler' THEN 1.04 WHEN 'gummy' THEN 0.95 WHEN 'hama-hama' THEN 1.05 WHEN 'heela' THEN 0.96 WHEN 'kaji' THEN 1.02 WHEN 'mardan-garayan' THEN 1 WHEN 'negie' THEN 1.02 WHEN 'niler' THEN 1.05 WHEN 'nonky' THEN 0.98 WHEN 'piccoly' THEN 0.96 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 0.98 WHEN 'umadakara' THEN 0.9 END, CASE "id" WHEN 'baku-baku' THEN 0.98 WHEN 'baron-garayan' THEN 1.05 WHEN 'bobo' THEN 1.02 WHEN 'bon' THEN 0.98 WHEN 'den' THEN 1.02 WHEN 'gobbler' THEN 1 WHEN 'gummy' THEN 0.98 WHEN 'hama-hama' THEN 0.98 WHEN 'heela' THEN 0.98 WHEN 'kaji' THEN 1.02 WHEN 'mardan-garayan' THEN 1.04 WHEN 'negie' THEN 0.98 WHEN 'niler' THEN 0.98 WHEN 'nonky' THEN 1 WHEN 'piccoly' THEN 1 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 1 WHEN 'umadakara' THEN 1.05 END, CASE "id" WHEN 'baku-baku' THEN 0.98 WHEN 'baron-garayan' THEN 0.98 WHEN 'bobo' THEN 0.98 WHEN 'bon' THEN 0.98 WHEN 'den' THEN 0.98 WHEN 'gobbler' THEN 1 WHEN 'gummy' THEN 1 WHEN 'hama-hama' THEN 1.02 WHEN 'heela' THEN 1.02 WHEN 'kaji' THEN 0.96 WHEN 'mardan-garayan' THEN 1 WHEN 'negie' THEN 1.02 WHEN 'niler' THEN 0.98 WHEN 'nonky' THEN 1 WHEN 'piccoly' THEN 1.05 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 0.98 WHEN 'umadakara' THEN 1.05 END, CASE "id" WHEN 'baku-baku' THEN 1 WHEN 'baron-garayan' THEN 0.98 WHEN 'bobo' THEN 1.02 WHEN 'bon' THEN 0.96 WHEN 'den' THEN 0.96 WHEN 'gobbler' THEN 0.98 WHEN 'gummy' THEN 0.98 WHEN 'hama-hama' THEN 0.98 WHEN 'heela' THEN 1 WHEN 'kaji' THEN 1.02 WHEN 'mardan-garayan' THEN 1 WHEN 'negie' THEN 1 WHEN 'niler' THEN 0.98 WHEN 'nonky' THEN 1.02 WHEN 'piccoly' THEN 0.95 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 0.98 WHEN 'umadakara' THEN 1.02 END, CASE "id" WHEN 'baku-baku' THEN 1.02 WHEN 'baron-garayan' THEN 1.04 WHEN 'bobo' THEN 1 WHEN 'bon' THEN 1.02 WHEN 'den' THEN 1.02 WHEN 'gobbler' THEN 0.98 WHEN 'gummy' THEN 1 WHEN 'hama-hama' THEN 1 WHEN 'heela' THEN 0.98 WHEN 'kaji' THEN 1 WHEN 'mardan-garayan' THEN 1.02 WHEN 'negie' THEN 0.96 WHEN 'niler' THEN 0.98 WHEN 'nonky' THEN 1 WHEN 'piccoly' THEN 0.98 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 1 WHEN 'umadakara' THEN 1.02 END FROM `fish`;--> statement-breakpoint
DROP TABLE `fish`;--> statement-breakpoint
ALTER TABLE `__new_fish` RENAME TO `fish`;--> statement-breakpoint
CREATE UNIQUE INDEX `fish_name_unique` ON `fish` (`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `fish_itemId_unique` ON `fish` (`item_id`);--> statement-breakpoint
ALTER TABLE `abilities` ADD `game_id` integer;--> statement-breakpoint
ALTER TABLE `abilities` ADD `name_ja` text;--> statement-breakpoint
ALTER TABLE `abilities` ADD `game_flag` integer;--> statement-breakpoint
CREATE TABLE `__new_enemies` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`game_id` integer,
	`name_ja` text,
	`variant_of_id` text,
	`variant_label` text,
	`type` text DEFAULT 'normal' NOT NULL,
	`class_id` text,
	`notes_number` integer,
	`photo_id` text,
	`hp` integer,
	`attack` integer,
	`defense` integer,
	`abs` integer,
	`gilda` integer,
	`effectiveness_wrench` integer,
	`effectiveness_sword` integer,
	`effectiveness_gun` integer,
	`effectiveness_beam` integer,
	`effectiveness_grenade` integer,
	`effectiveness_magic` integer,
	`effectiveness_ridepod` integer,
	`effectiveness_flame` integer,
	`effectiveness_chill` integer,
	`effectiveness_lightning` integer,
	`effectiveness_cyclone` integer,
	`effectiveness_smash` integer,
	`effectiveness_exorcism` integer,
	`effectiveness_beast` integer,
	`effectiveness_scale` integer,
	`effectiveness_transform` integer,
	`effectiveness_ridepod_sword` integer,
	`effectiveness_ridepod_ranged` integer,
	`effectiveness_thrown` integer,
	`effectiveness_stone` integer,
	`effectiveness_fruit` integer,
	`rage` integer,
	`poisonable` integer,
	`stoppable` integer,
	`petrifiable` integer,
	`gooable` integer,
	`hits_to_stun` integer,
	`liftable` integer,
	FOREIGN KEY (`variant_of_id`) REFERENCES `enemies`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`class_id`) REFERENCES `monster_classes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`photo_id`) REFERENCES `photos`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "enemies_id" CHECK("__new_enemies"."id" GLOB '[a-z0-9]*' AND "__new_enemies"."id" NOT GLOB '*[^a-z0-9-]*'),
	CONSTRAINT "enemies_type" CHECK("__new_enemies"."type" IN ('normal', 'sub-boss', 'boss', 'mimic')),
	CONSTRAINT "enemies_variant" CHECK(("__new_enemies"."variant_of_id" IS NULL) + ("__new_enemies"."variant_label" IS NULL) IN (0, 2)),
	CONSTRAINT "enemies_not_own_variant" CHECK("__new_enemies"."variant_of_id" <> "__new_enemies"."id"),
	CONSTRAINT "enemies_notes_number" CHECK("__new_enemies"."notes_number" >= 1),
	CONSTRAINT "enemies_hp" CHECK("__new_enemies"."hp" >= 0),
	CONSTRAINT "enemies_attack" CHECK("__new_enemies"."attack" >= 0),
	CONSTRAINT "enemies_defense" CHECK("__new_enemies"."defense" >= 0),
	CONSTRAINT "enemies_abs" CHECK("__new_enemies"."abs" >= 0),
	CONSTRAINT "enemies_gilda" CHECK("__new_enemies"."gilda" >= 0),
	CONSTRAINT "enemies_rage" CHECK("__new_enemies"."rage" >= 0),
	CONSTRAINT "enemies_hits_to_stun" CHECK("__new_enemies"."hits_to_stun" >= 1)
);
--> statement-breakpoint
INSERT INTO `__new_enemies`("id", "name", "game_id", "name_ja", "variant_of_id", "variant_label", "type", "class_id", "notes_number", "photo_id", "hp", "attack", "defense", "abs", "gilda", "effectiveness_wrench", "effectiveness_sword", "effectiveness_gun", "effectiveness_beam", "effectiveness_grenade", "effectiveness_magic", "effectiveness_ridepod", "effectiveness_flame", "effectiveness_chill", "effectiveness_lightning", "effectiveness_cyclone", "effectiveness_smash", "effectiveness_exorcism", "effectiveness_beast", "effectiveness_scale", "effectiveness_transform", "effectiveness_ridepod_sword", "effectiveness_ridepod_ranged", "effectiveness_thrown", "effectiveness_stone", "effectiveness_fruit", "rage", "poisonable", "stoppable", "petrifiable", "gooable", "hits_to_stun", "liftable") SELECT "id", "name", NULL, NULL, "variant_of_id", "variant_label", "type", "class_id", "notes_number", "photo_id", "hp", "attack", "defense", "abs", "gilda", "effectiveness_wrench", "effectiveness_sword", "effectiveness_gun", "effectiveness_beam", "effectiveness_grenade", "effectiveness_magic", "effectiveness_ridepod", "effectiveness_flame", "effectiveness_chill", "effectiveness_lightning", "effectiveness_cyclone", "effectiveness_smash", "effectiveness_exorcism", "effectiveness_beast", "effectiveness_scale", NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL FROM `enemies`;--> statement-breakpoint
DROP TABLE `enemies`;--> statement-breakpoint
ALTER TABLE `__new_enemies` RENAME TO `enemies`;--> statement-breakpoint
ALTER TABLE `fishing_contest_prizes` ADD `position` integer;--> statement-breakpoint
ALTER TABLE `photos` ADD `game_id` integer;--> statement-breakpoint
ALTER TABLE `photos` ADD `name_ja` text;--> statement-breakpoint
ALTER TABLE `sections` ADD `game_id` integer;--> statement-breakpoint
ALTER TABLE `sections` ADD `name_ja` text;--> statement-breakpoint
ALTER TABLE `weapons` ADD `game_id` integer;--> statement-breakpoint
ALTER TABLE `weapons` ADD `name_ja` text;--> statement-breakpoint
ALTER TABLE `weapons` ADD `base_whp` integer;--> statement-breakpoint
ALTER TABLE `weapons` DROP COLUMN `attack_varies_by_time`;--> statement-breakpoint
PRAGMA foreign_keys=ON;
