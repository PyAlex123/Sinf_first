CREATE TABLE `school_calendars` (
	`id` text PRIMARY KEY NOT NULL,
	`school_id` text,
	`owner_id` text,
	`year` text NOT NULL,
	`data` text NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`school_id`) REFERENCES `schools`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `school_calendars_school_idx` ON `school_calendars` (`school_id`,`year`);--> statement-breakpoint
CREATE UNIQUE INDEX `school_calendars_owner_idx` ON `school_calendars` (`owner_id`,`year`);