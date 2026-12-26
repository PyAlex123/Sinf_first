CREATE TABLE `lesson_prep` (
	`teacher_id` text NOT NULL,
	`lesson_id` text NOT NULL,
	`steps` text NOT NULL,
	`done_at` text,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`teacher_id`, `lesson_id`),
	FOREIGN KEY (`teacher_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `sessions` ADD `prepared` integer;