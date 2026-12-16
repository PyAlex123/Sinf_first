CREATE TABLE `screen_notes` (
	`teacher_id` text NOT NULL,
	`lesson_id` text NOT NULL,
	`screen` integer NOT NULL,
	`text` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`teacher_id`, `lesson_id`, `screen`),
	FOREIGN KEY (`teacher_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
