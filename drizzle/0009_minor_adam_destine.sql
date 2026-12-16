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
CREATE TABLE `__new_fish` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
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
INSERT INTO `__new_fish`("id", "name", "reject_in", "item_id", "fp_per_centimeter", "grams_per_centimeter", "median_length", "typical_max_length", "bite_morning", "bite_day", "bite_evening", "bite_night", "race_boost", "race_endurance", "race_tenacity", "race_stamina", "race_strength") SELECT "id", "name", "reject_in", "item_id", CASE "id" WHEN 'baku-baku' THEN 1.3 WHEN 'baron-garayan' THEN 2.0 WHEN 'bobo' THEN 1.0 WHEN 'bon' THEN 0.8 WHEN 'den' THEN 1.0 WHEN 'gobbler' THEN 1.2 WHEN 'gummy' THEN 0.5 WHEN 'hama-hama' THEN 1.4 WHEN 'heela' THEN 0.7 WHEN 'kaji' THEN 1.5 WHEN 'mardan-garayan' THEN 4.0 WHEN 'negie' THEN 0.8 WHEN 'niler' THEN 1.0 WHEN 'nonky' THEN 1.1 WHEN 'piccoly' THEN 0.7 WHEN 'priscleen' THEN 0.8 WHEN 'tarton' THEN 0.9 WHEN 'umadakara' THEN 1.4 END, CASE "id" WHEN 'baku-baku' THEN 50 WHEN 'baron-garayan' THEN 70 WHEN 'bobo' THEN 60 WHEN 'bon' THEN 40 WHEN 'den' THEN 60 WHEN 'gobbler' THEN 50 WHEN 'gummy' THEN 30 WHEN 'hama-hama' THEN 50 WHEN 'heela' THEN 30 WHEN 'kaji' THEN 60 WHEN 'mardan-garayan' THEN 80 WHEN 'negie' THEN 30 WHEN 'niler' THEN 40 WHEN 'nonky' THEN 45 WHEN 'piccoly' THEN 20 WHEN 'priscleen' THEN 60 WHEN 'tarton' THEN 60 WHEN 'umadakara' THEN 60 END, CASE "id" WHEN 'baku-baku' THEN 60 WHEN 'baron-garayan' THEN 80 WHEN 'bobo' THEN 50 WHEN 'bon' THEN 50 WHEN 'den' THEN 50 WHEN 'gobbler' THEN 60 WHEN 'gummy' THEN 40 WHEN 'hama-hama' THEN 50 WHEN 'heela' THEN 40 WHEN 'kaji' THEN 80 WHEN 'mardan-garayan' THEN 40 WHEN 'negie' THEN 40 WHEN 'niler' THEN 40 WHEN 'nonky' THEN 50 WHEN 'piccoly' THEN 40 WHEN 'priscleen' THEN 50 WHEN 'tarton' THEN 40 WHEN 'umadakara' THEN 60 END, CASE "id" WHEN 'baku-baku' THEN 100 WHEN 'baron-garayan' THEN 90 WHEN 'bobo' THEN 106 WHEN 'bon' THEN 80 WHEN 'den' THEN 80 WHEN 'gobbler' THEN 120 WHEN 'gummy' THEN 50 WHEN 'hama-hama' THEN 106 WHEN 'heela' THEN 50 WHEN 'kaji' THEN 145 WHEN 'mardan-garayan' THEN 80 WHEN 'negie' THEN 50 WHEN 'niler' THEN 65 WHEN 'nonky' THEN 130 WHEN 'piccoly' THEN 50 WHEN 'priscleen' THEN 80 WHEN 'tarton' THEN 80 WHEN 'umadakara' THEN 90 END, CASE "id" WHEN 'baku-baku' THEN 1 WHEN 'baron-garayan' THEN 0.5 WHEN 'bobo' THEN 1 WHEN 'bon' THEN 1 WHEN 'den' THEN 1 WHEN 'gobbler' THEN 1 WHEN 'gummy' THEN 1 WHEN 'hama-hama' THEN 0 WHEN 'heela' THEN 1 WHEN 'kaji' THEN 0 WHEN 'mardan-garayan' THEN 0.5 WHEN 'negie' THEN 0.5 WHEN 'niler' THEN 1 WHEN 'nonky' THEN 1 WHEN 'piccoly' THEN 0 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 1 WHEN 'umadakara' THEN 1.5 END, CASE "id" WHEN 'baku-baku' THEN 0.5 WHEN 'baron-garayan' THEN 1.5 WHEN 'bobo' THEN 0.5 WHEN 'bon' THEN 1 WHEN 'den' THEN 0.5 WHEN 'gobbler' THEN 0.5 WHEN 'gummy' THEN 1 WHEN 'hama-hama' THEN 1 WHEN 'heela' THEN 1 WHEN 'kaji' THEN 1 WHEN 'mardan-garayan' THEN 0 WHEN 'negie' THEN 1 WHEN 'niler' THEN 1 WHEN 'nonky' THEN 1 WHEN 'piccoly' THEN 1 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 0.5 WHEN 'umadakara' THEN 0.5 END, CASE "id" WHEN 'baku-baku' THEN 1 WHEN 'baron-garayan' THEN 0.5 WHEN 'bobo' THEN 1 WHEN 'bon' THEN 1 WHEN 'den' THEN 1 WHEN 'gobbler' THEN 1 WHEN 'gummy' THEN 1 WHEN 'hama-hama' THEN 0 WHEN 'heela' THEN 0.5 WHEN 'kaji' THEN 0.5 WHEN 'mardan-garayan' THEN 1.5 WHEN 'negie' THEN 1 WHEN 'niler' THEN 1 WHEN 'nonky' THEN 0.5 WHEN 'piccoly' THEN 1 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 1 WHEN 'umadakara' THEN 0 END, CASE "id" WHEN 'baku-baku' THEN 0.5 WHEN 'baron-garayan' THEN 0 WHEN 'bobo' THEN 1 WHEN 'bon' THEN 1 WHEN 'den' THEN 1 WHEN 'gobbler' THEN 0.5 WHEN 'gummy' THEN 1 WHEN 'hama-hama' THEN 1 WHEN 'heela' THEN 1 WHEN 'kaji' THEN 0 WHEN 'mardan-garayan' THEN 0.5 WHEN 'negie' THEN 1 WHEN 'niler' THEN 1 WHEN 'nonky' THEN 0.5 WHEN 'piccoly' THEN 0 WHEN 'priscleen' THEN 0.5 WHEN 'tarton' THEN 0.5 WHEN 'umadakara' THEN 0.5 END, CASE "id" WHEN 'baku-baku' THEN 1.02 WHEN 'baron-garayan' THEN 1.05 WHEN 'bobo' THEN 0.98 WHEN 'bon' THEN 0.95 WHEN 'den' THEN 1 WHEN 'gobbler' THEN 1.04 WHEN 'gummy' THEN 0.95 WHEN 'hama-hama' THEN 1.05 WHEN 'heela' THEN 0.96 WHEN 'kaji' THEN 1.02 WHEN 'mardan-garayan' THEN 1 WHEN 'negie' THEN 1.02 WHEN 'niler' THEN 1.05 WHEN 'nonky' THEN 0.98 WHEN 'piccoly' THEN 0.96 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 0.98 WHEN 'umadakara' THEN 0.9 END, CASE "id" WHEN 'baku-baku' THEN 0.98 WHEN 'baron-garayan' THEN 1.05 WHEN 'bobo' THEN 1.02 WHEN 'bon' THEN 0.98 WHEN 'den' THEN 1.02 WHEN 'gobbler' THEN 1 WHEN 'gummy' THEN 0.98 WHEN 'hama-hama' THEN 0.98 WHEN 'heela' THEN 0.98 WHEN 'kaji' THEN 1.02 WHEN 'mardan-garayan' THEN 1.04 WHEN 'negie' THEN 0.98 WHEN 'niler' THEN 0.98 WHEN 'nonky' THEN 1 WHEN 'piccoly' THEN 1 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 1 WHEN 'umadakara' THEN 1.05 END, CASE "id" WHEN 'baku-baku' THEN 0.98 WHEN 'baron-garayan' THEN 0.98 WHEN 'bobo' THEN 0.98 WHEN 'bon' THEN 0.98 WHEN 'den' THEN 0.98 WHEN 'gobbler' THEN 1 WHEN 'gummy' THEN 1 WHEN 'hama-hama' THEN 1.02 WHEN 'heela' THEN 1.02 WHEN 'kaji' THEN 0.96 WHEN 'mardan-garayan' THEN 1 WHEN 'negie' THEN 1.02 WHEN 'niler' THEN 0.98 WHEN 'nonky' THEN 1 WHEN 'piccoly' THEN 1.05 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 0.98 WHEN 'umadakara' THEN 1.05 END, CASE "id" WHEN 'baku-baku' THEN 1 WHEN 'baron-garayan' THEN 0.98 WHEN 'bobo' THEN 1.02 WHEN 'bon' THEN 0.96 WHEN 'den' THEN 0.96 WHEN 'gobbler' THEN 0.98 WHEN 'gummy' THEN 0.98 WHEN 'hama-hama' THEN 0.98 WHEN 'heela' THEN 1 WHEN 'kaji' THEN 1.02 WHEN 'mardan-garayan' THEN 1 WHEN 'negie' THEN 1 WHEN 'niler' THEN 0.98 WHEN 'nonky' THEN 1.02 WHEN 'piccoly' THEN 0.95 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 0.98 WHEN 'umadakara' THEN 1.02 END, CASE "id" WHEN 'baku-baku' THEN 1.02 WHEN 'baron-garayan' THEN 1.04 WHEN 'bobo' THEN 1 WHEN 'bon' THEN 1.02 WHEN 'den' THEN 1.02 WHEN 'gobbler' THEN 0.98 WHEN 'gummy' THEN 1 WHEN 'hama-hama' THEN 1 WHEN 'heela' THEN 0.98 WHEN 'kaji' THEN 1 WHEN 'mardan-garayan' THEN 1.02 WHEN 'negie' THEN 0.96 WHEN 'niler' THEN 0.98 WHEN 'nonky' THEN 1 WHEN 'piccoly' THEN 0.98 WHEN 'priscleen' THEN 1 WHEN 'tarton' THEN 1 WHEN 'umadakara' THEN 1.02 END FROM `fish`;--> statement-breakpoint
DROP TABLE `fish`;--> statement-breakpoint
ALTER TABLE `__new_fish` RENAME TO `fish`;--> statement-breakpoint
CREATE UNIQUE INDEX `fish_name_unique` ON `fish` (`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `fish_itemId_unique` ON `fish` (`item_id`);--> statement-breakpoint
PRAGMA foreign_keys=ON;
