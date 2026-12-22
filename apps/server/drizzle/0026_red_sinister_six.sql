ALTER TABLE `grades` ADD `attendance` text;--> statement-breakpoint
UPDATE `grades` SET `attendance` = 'absent' WHERE `absent` = 1;
