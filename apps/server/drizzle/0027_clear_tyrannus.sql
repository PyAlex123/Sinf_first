CREATE TABLE `poll_answers` (
	`session_id` text NOT NULL,
	`student_id` text NOT NULL,
	`screen` integer NOT NULL,
	`mode` text NOT NULL,
	`question` text DEFAULT '' NOT NULL,
	`value` text NOT NULL,
	`hidden` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`session_id`, `student_id`, `screen`),
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON UPDATE no action ON DELETE no action
);
