CREATE TABLE `recruit_gifts` (
	`id` integer PRIMARY KEY NOT NULL,
	`npc_id` text NOT NULL,
	`moment` text NOT NULL,
	`item_id` text,
	`weapon_id` text,
	`quantity` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`npc_id`) REFERENCES `recruits`(`npc_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`weapon_id`) REFERENCES `weapons`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "recruit_gifts_moment" CHECK("recruit_gifts"."moment" IN ('asked', 'joined')),
	CONSTRAINT "recruit_gifts_one_thing" CHECK(("recruit_gifts"."item_id" IS NOT NULL) + ("recruit_gifts"."weapon_id" IS NOT NULL) = 1),
	CONSTRAINT "recruit_gifts_quantity" CHECK("recruit_gifts"."quantity" >= 1)
);
