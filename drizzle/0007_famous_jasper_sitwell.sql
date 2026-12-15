CREATE TABLE `item_chapter_prices` (
	`item_id` text NOT NULL,
	`chapter_number` integer NOT NULL,
	`price` integer NOT NULL,
	PRIMARY KEY(`item_id`, `chapter_number`),
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`chapter_number`) REFERENCES `chapters`(`number`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "item_chapter_prices_price" CHECK("item_chapter_prices"."price" >= 0)
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_fish` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`reject_in` text,
	`item_id` text,
	`fp_per_centimeter` real,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "fish_id" CHECK("__new_fish"."id" GLOB '[a-z0-9]*' AND "__new_fish"."id" NOT GLOB '*[^a-z0-9-]*'),
	CONSTRAINT "fish_reject_in" CHECK("__new_fish"."reject_in" IN ('fresh', 'ocean')),
	CONSTRAINT "fish_fp_per_centimeter" CHECK("__new_fish"."fp_per_centimeter" > 0)
);
--> statement-breakpoint
INSERT INTO `__new_fish`("id", "name", "reject_in", "item_id", "fp_per_centimeter") SELECT "id", "name", "reject_in", "item_id", CASE "id" WHEN 'baku-baku' THEN 1.43 WHEN 'gobbler' THEN 1.09 WHEN 'gummy' THEN 0.5 WHEN 'heela' THEN 0.73 WHEN 'niler' THEN 1.07 WHEN 'nonky' THEN 1.19 WHEN 'priscleen' THEN 0.78 WHEN 'tarton' THEN 1.0 END FROM `fish`;--> statement-breakpoint
DROP TABLE `fish`;--> statement-breakpoint
ALTER TABLE `__new_fish` RENAME TO `fish`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `fish_name_unique` ON `fish` (`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `fish_itemId_unique` ON `fish` (`item_id`);--> statement-breakpoint
CREATE TABLE `__new_fishing_contests` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`town_id` text,
	`interval_days` integer,
	`duration_hours` integer,
	`max_fish_weighed` integer,
	`fish_counted` integer,
	`from_chapter_number` integer,
	`after_section_id` text,
	`after_recruit_npc_id` text,
	`after_georama_task_id` integer,
	`until_chapter_number` integer,
	`until_section_id` text,
	`until_recruit_npc_id` text,
	FOREIGN KEY (`town_id`) REFERENCES `towns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`from_chapter_number`) REFERENCES `chapters`(`number`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`after_section_id`) REFERENCES `sections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`after_recruit_npc_id`) REFERENCES `npcs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`after_georama_task_id`) REFERENCES `georama_tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`until_chapter_number`) REFERENCES `chapters`(`number`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`until_section_id`) REFERENCES `sections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`until_recruit_npc_id`) REFERENCES `npcs`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "fishing_contests_id" CHECK("__new_fishing_contests"."id" GLOB '[a-z0-9]*' AND "__new_fishing_contests"."id" NOT GLOB '*[^a-z0-9-]*'),
	CONSTRAINT "fishing_contests_type" CHECK("__new_fishing_contests"."type" IN ('catch', 'race')),
	CONSTRAINT "fishing_contests_interval_days" CHECK("__new_fishing_contests"."interval_days" >= 1),
	CONSTRAINT "fishing_contests_duration_hours" CHECK("__new_fishing_contests"."duration_hours" >= 1),
	CONSTRAINT "fishing_contests_weigh_in" CHECK(("__new_fishing_contests"."max_fish_weighed" IS NULL) + ("__new_fishing_contests"."fish_counted" IS NULL) IN (0, 2)),
	CONSTRAINT "fishing_contests_fish_counted" CHECK("__new_fishing_contests"."fish_counted" BETWEEN 1 AND "__new_fishing_contests"."max_fish_weighed")
);
--> statement-breakpoint
INSERT INTO `__new_fishing_contests`("id", "name", "type", "town_id", "interval_days", "duration_hours", "max_fish_weighed", "fish_counted", "from_chapter_number", "after_section_id", "after_recruit_npc_id", "after_georama_task_id", "until_chapter_number", "until_section_id", "until_recruit_npc_id") SELECT "id", "name", "type", "town_id", "interval_days", "duration_hours", CASE "id" WHEN 'fishing-contest' THEN 10 END, CASE "id" WHEN 'fishing-contest' THEN 3 END, "from_chapter_number", "after_section_id", "after_recruit_npc_id", "after_georama_task_id", "until_chapter_number", "until_section_id", "until_recruit_npc_id" FROM `fishing_contests`;--> statement-breakpoint
DROP TABLE `fishing_contests`;--> statement-breakpoint
ALTER TABLE `__new_fishing_contests` RENAME TO `fishing_contests`;--> statement-breakpoint
CREATE UNIQUE INDEX `fishing_contests_name_unique` ON `fishing_contests` (`name`);--> statement-breakpoint
CREATE TABLE `__new_fishing_rod_stats` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`start_value` integer NOT NULL,
	`lure_rod_start_value` integer NOT NULL,
	`max_value` integer NOT NULL,
	`fp_per_point` integer NOT NULL,
	CONSTRAINT "fishing_rod_stats_id" CHECK("__new_fishing_rod_stats"."id" GLOB '[a-z0-9]*' AND "__new_fishing_rod_stats"."id" NOT GLOB '*[^a-z0-9-]*'),
	CONSTRAINT "fishing_rod_stats_start_value" CHECK("__new_fishing_rod_stats"."start_value" >= 0),
	CONSTRAINT "fishing_rod_stats_lure_rod_start_value" CHECK("__new_fishing_rod_stats"."lure_rod_start_value" >= 0),
	CONSTRAINT "fishing_rod_stats_max_value" CHECK("__new_fishing_rod_stats"."max_value" >= "__new_fishing_rod_stats"."start_value" AND "__new_fishing_rod_stats"."max_value" >= "__new_fishing_rod_stats"."lure_rod_start_value"),
	CONSTRAINT "fishing_rod_stats_fp_per_point" CHECK("__new_fishing_rod_stats"."fp_per_point" >= 1)
);
--> statement-breakpoint
INSERT INTO `__new_fishing_rod_stats`("id", "name", "description", "start_value", "lure_rod_start_value", "max_value", "fp_per_point") SELECT "id", "name", "description", "start_value", CASE "id" WHEN 'flight' THEN 14 WHEN 'strength' THEN 7 WHEN 'resilience' THEN 3 WHEN 'grip' THEN 1 WHEN 'luck' THEN 1 END, 99, "fp_per_point" FROM `fishing_rod_stats`;--> statement-breakpoint
DROP TABLE `fishing_rod_stats`;--> statement-breakpoint
ALTER TABLE `__new_fishing_rod_stats` RENAME TO `fishing_rod_stats`;--> statement-breakpoint
CREATE UNIQUE INDEX `fishing_rod_stats_name_unique` ON `fishing_rod_stats` (`name`);--> statement-breakpoint
CREATE TABLE `__new_items` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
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
	CONSTRAINT "items_type" CHECK("__new_items"."type" IN ('material', 'functional', 'clothing', 'coin', 'badge', 'fishing', 'ridepod-accessory', 'synth-only')),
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
INSERT INTO `__new_items`("id", "name", "type", "description", "max_stack", "photo_capacity", "sell_price", "equip_character", "equip_slot", "synth_category", "synth_point_cost", "synth_attack", "synth_flame", "synth_chill", "synth_lightning", "synth_cyclone", "synth_smash", "synth_exorcism", "synth_beast", "synth_scale", "synth_durability", "ability_id", "powerup_character", "powerup_stat", "powerup_amount") SELECT "id", "name", "type", "description", "max_stack", CASE "id" WHEN 'photo-album' THEN 50 END, CASE "id" WHEN 'gold-bar' THEN 1000 WHEN 'improved-bomb' THEN 150 END, "equip_character", "equip_slot", "synth_category", "synth_point_cost", "synth_attack", "synth_flame", "synth_chill", "synth_lightning", "synth_cyclone", "synth_smash", "synth_exorcism", "synth_beast", "synth_scale", "synth_durability", "ability_id", "powerup_character", "powerup_stat", "powerup_amount" FROM `items`;--> statement-breakpoint
DROP TABLE `items`;--> statement-breakpoint
ALTER TABLE `__new_items` RENAME TO `items`;--> statement-breakpoint
CREATE UNIQUE INDEX `items_name_unique` ON `items` (`name`);--> statement-breakpoint
CREATE TABLE `__new_weapons` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`character` text NOT NULL,
	`type` text NOT NULL,
	`sub_type` text,
	`tier` integer NOT NULL,
	`combo` text,
	`description` text,
	`attack_varies_by_time` integer DEFAULT false NOT NULL,
	`base_abs` real NOT NULL,
	`synth_points_per_level` integer NOT NULL,
	`base_synth_points` integer NOT NULL,
	`starting_durability` integer,
	`max_durability` integer NOT NULL,
	`base_attack` integer NOT NULL,
	`base_flame` integer NOT NULL,
	`base_chill` integer NOT NULL,
	`base_lightning` integer NOT NULL,
	`base_cyclone` integer NOT NULL,
	`base_smash` integer NOT NULL,
	`base_exorcism` integer NOT NULL,
	`base_beast` integer NOT NULL,
	`base_scale` integer NOT NULL,
	`max_attack` integer NOT NULL,
	`max_flame` integer NOT NULL,
	`max_chill` integer NOT NULL,
	`max_lightning` integer NOT NULL,
	`max_cyclone` integer NOT NULL,
	`max_smash` integer NOT NULL,
	`max_exorcism` integer NOT NULL,
	`max_beast` integer NOT NULL,
	`max_scale` integer NOT NULL,
	`sell_price` integer,
	CONSTRAINT "weapons_id" CHECK("__new_weapons"."id" GLOB '[a-z0-9]*' AND "__new_weapons"."id" NOT GLOB '*[^a-z0-9-]*'),
	CONSTRAINT "weapons_character" CHECK("__new_weapons"."character" IN ('max', 'monica')),
	CONSTRAINT "weapons_type" CHECK("__new_weapons"."type" IN ('wrench', 'gun', 'club', 'sword', 'armband')),
	CONSTRAINT "weapons_base_abs" CHECK("__new_weapons"."base_abs" >= 0),
	CONSTRAINT "weapons_synth_points_per_level" CHECK("__new_weapons"."synth_points_per_level" >= 1),
	CONSTRAINT "weapons_max_durability" CHECK("__new_weapons"."max_durability" >= 1),
	CONSTRAINT "weapons_starting_durability" CHECK("__new_weapons"."starting_durability" BETWEEN 0 AND "__new_weapons"."max_durability"),
	CONSTRAINT "weapons_sell_price" CHECK("__new_weapons"."sell_price" >= 0),
	CONSTRAINT "weapons_sub_type_matches_type" CHECK("__new_weapons"."sub_type" IS NULL OR ("__new_weapons"."type" = 'gun' AND "__new_weapons"."sub_type" IN ('normal', 'machine-gun', 'grenade', 'beam')) OR ("__new_weapons"."type" = 'wrench' AND "__new_weapons"."sub_type" IN ('wrench', 'hammer')))
);
--> statement-breakpoint
INSERT INTO `__new_weapons`("id", "name", "character", "type", "sub_type", "tier", "combo", "description", "attack_varies_by_time", "base_abs", "synth_points_per_level", "base_synth_points", "starting_durability", "max_durability", "base_attack", "base_flame", "base_chill", "base_lightning", "base_cyclone", "base_smash", "base_exorcism", "base_beast", "base_scale", "max_attack", "max_flame", "max_chill", "max_lightning", "max_cyclone", "max_smash", "max_exorcism", "max_beast", "max_scale", "sell_price") SELECT "id", "name", "character", "type", "sub_type", "tier", "combo", "description", "attack_varies_by_time", "base_abs", "synth_points_per_level", "base_synth_points", CASE "id" WHEN 'baselard' THEN 20 WHEN 'battle-wrench' THEN 10 WHEN 'bone-rapier' THEN 20 WHEN 'classic-gun' THEN 10 WHEN 'dryer-gun' THEN 8 WHEN 'gladius' THEN 15 WHEN 'holy-daedalus-blade' THEN 42 WHEN 'jurak-gun' THEN 20 WHEN 'kuberas-hand' THEN 22 WHEN 'long-sword' THEN 21 WHEN 'magic-brassard' THEN 15 WHEN 'mardan-sword' THEN 25 WHEN 'swan' THEN 26 WHEN 'turkey' THEN 25 WHEN 'turtle-shell-hammer' THEN 20 END, "max_durability", "base_attack", "base_flame", "base_chill", "base_lightning", "base_cyclone", "base_smash", "base_exorcism", "base_beast", "base_scale", "max_attack", "max_flame", "max_chill", "max_lightning", "max_cyclone", "max_smash", "max_exorcism", "max_beast", "max_scale", CASE "id" WHEN 'turkey' THEN 230 END FROM `weapons`;--> statement-breakpoint
DROP TABLE `weapons`;--> statement-breakpoint
ALTER TABLE `__new_weapons` RENAME TO `weapons`;--> statement-breakpoint
CREATE UNIQUE INDEX `weapons_name_unique` ON `weapons` (`name`);