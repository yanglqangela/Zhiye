CREATE TABLE `xs_devices` (
	`digest` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`created` integer NOT NULL,
	`disabled` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `xs_device_owner` ON `xs_devices` (`owner`);--> statement-breakpoint
CREATE TABLE `xs_purge` (
	`object` text PRIMARY KEY NOT NULL,
	`after` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `xs_purge_time` ON `xs_purge` (`after`);--> statement-breakpoint
CREATE TABLE `xs_limits` (
	`tag` text PRIMARY KEY NOT NULL,
	`until` integer NOT NULL,
	`hits` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `xs_limit_expiry` ON `xs_limits` (`until`);--> statement-breakpoint
CREATE TABLE `xs_links` (
	`slug` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`device` text NOT NULL,
	`version` integer NOT NULL,
	`request` text NOT NULL,
	`created` integer NOT NULL,
	`updated` integer NOT NULL,
	`expires` integer NOT NULL,
	`revoked` integer NOT NULL,
	`verifier` text NOT NULL,
	`grant` text NOT NULL,
	`object` text NOT NULL,
	`bytes` integer NOT NULL,
	`content` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `xs_link_owner` ON `xs_links` (`owner`,`updated`);--> statement-breakpoint
CREATE INDEX `xs_link_expiry` ON `xs_links` (`expires`);--> statement-breakpoint
CREATE TABLE `xs_opens` (
	`slug` text NOT NULL,
	`work` text NOT NULL,
	`count` integer NOT NULL,
	PRIMARY KEY(`slug`, `work`)
);
--> statement-breakpoint
CREATE TABLE `xs_pairing` (
	`digest` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`until` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `xs_pair_expiry` ON `xs_pairing` (`until`);--> statement-breakpoint
CREATE TABLE `xs_visitors` (
	`slug` text NOT NULL,
	`viewer` text NOT NULL,
	`visit` text NOT NULL,
	PRIMARY KEY(`slug`, `visit`)
);
--> statement-breakpoint
CREATE INDEX `xs_unique_viewer` ON `xs_visitors` (`slug`,`viewer`);