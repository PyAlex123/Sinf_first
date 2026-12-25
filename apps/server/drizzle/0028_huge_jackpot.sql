ALTER TABLE `ktp_plans` ADD `kind` text DEFAULT 'file' NOT NULL;--> statement-breakpoint
ALTER TABLE `ktp_plans` ADD `subject` text DEFAULT 'gos' NOT NULL;--> statement-breakpoint
ALTER TABLE `ktp_plans` ADD `year` text;--> statement-breakpoint
ALTER TABLE `ktp_plans` ADD `hours` text;--> statement-breakpoint
ALTER TABLE `ktp_plans` ADD `week` text;--> statement-breakpoint
ALTER TABLE `ktp_plans` ADD `version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `ktp_rows` ADD `quarter` integer;--> statement-breakpoint
ALTER TABLE `ktp_rows` ADD `lesson_group` text;