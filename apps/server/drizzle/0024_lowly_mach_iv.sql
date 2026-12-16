CREATE TABLE `lesson_feedback` (
	`session_id` text PRIMARY KEY NOT NULL,
	`teacher_id` text NOT NULL,
	`lesson_id` text NOT NULL,
	`rating` integer NOT NULL,
	`tags` text NOT NULL,
	`comment` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`teacher_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `lesson_feedback_lesson_idx` ON `lesson_feedback` (`lesson_id`);--> statement-breakpoint
CREATE TABLE `lesson_moods` (
	`session_id` text NOT NULL,
	`student_id` text NOT NULL,
	`mood` text NOT NULL,
	`at` text NOT NULL,
	PRIMARY KEY(`session_id`, `student_id`),
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
