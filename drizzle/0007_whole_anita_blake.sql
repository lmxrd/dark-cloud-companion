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
CREATE UNIQUE INDEX `fish_name_unique` ON `fish` (`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `fish_itemId_unique` ON `fish` (`item_id`);--> statement-breakpoint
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
PRAGMA foreign_keys=ON;
