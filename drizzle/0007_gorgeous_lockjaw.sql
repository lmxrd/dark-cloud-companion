PRAGMA foreign_keys=OFF;--> statement-breakpoint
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
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `fishing_rod_stats_name_unique` ON `fishing_rod_stats` (`name`);