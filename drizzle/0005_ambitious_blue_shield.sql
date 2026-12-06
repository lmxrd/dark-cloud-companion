ALTER TABLE `georama_goals` ADD `revealed_section_id` text REFERENCES sections(id);--> statement-breakpoint
ALTER TABLE `georama_tasks` ADD `revealed_section_id` text REFERENCES sections(id);