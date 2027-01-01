CREATE TABLE `account_deletions` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`reason` varchar(50) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `account_deletions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `amenities` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`name` json NOT NULL,
	`icon` varchar(100) NOT NULL DEFAULT '',
	`visible` boolean NOT NULL DEFAULT true,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `amenities_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `apartments` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`longitude` double NOT NULL,
	`latitude` double NOT NULL,
	`area` double NOT NULL,
	`area_id` char(24) character set ascii collate ascii_bin,
	`guest_capacity` int NOT NULL,
	`baths` int NOT NULL,
	`bedrooms` int NOT NULL,
	`price` int NOT NULL,
	`weekend_price` int,
	`weekend_nights` json NOT NULL,
	`min_stay` int NOT NULL DEFAULT 1,
	`seasonal_prices` json NOT NULL,
	`photos` json NOT NULL,
	`amenity_ids` json NOT NULL,
	`details` json NOT NULL,
	`check_in_guide` json NOT NULL,
	`visible` boolean NOT NULL DEFAULT true,
	`featured` boolean NOT NULL DEFAULT false,
	`guest_favourite` boolean NOT NULL DEFAULT false,
	`bookings_paused` boolean NOT NULL DEFAULT false,
	`sort_order` int NOT NULL DEFAULT 0,
	`rating_average` double NOT NULL DEFAULT 0,
	`rating_count` int NOT NULL DEFAULT 0,
	`draft` json,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `apartments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `app_texts` (
	`id` varchar(100) character set utf8mb4 collate utf8mb4_bin NOT NULL,
	`section` varchar(20) NOT NULL,
	`name` varchar(100) NOT NULL,
	`place` varchar(100) NOT NULL DEFAULT '',
	`sort_order` int NOT NULL DEFAULT 0,
	`original` json,
	`published` json,
	`draft` json,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `app_texts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `app_visits` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`device_id` varchar(64) character set utf8mb4 collate utf8mb4_bin NOT NULL,
	`day` varchar(10) NOT NULL,
	`platform` varchar(10) NOT NULL,
	`viewed` boolean NOT NULL DEFAULT false,
	CONSTRAINT `app_visits_id` PRIMARY KEY(`id`),
	CONSTRAINT `app_visits_day` UNIQUE(`day`,`device_id`)
);
--> statement-breakpoint
CREATE TABLE `areas` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`name` json NOT NULL,
	`city` json NOT NULL,
	`visible` boolean NOT NULL DEFAULT true,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `areas_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `blocks` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`apartment_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`from` varchar(10) NOT NULL,
	`to` varchar(10) NOT NULL,
	`reason` varchar(30) NOT NULL,
	`note` varchar(500) NOT NULL DEFAULT '',
	`created_by` varchar(100),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `blocks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `booking_rules` (
	`id` varchar(10) NOT NULL DEFAULT 'rules',
	`check_in_time` varchar(5) NOT NULL DEFAULT '14:00',
	`check_out_time` varchar(5) NOT NULL DEFAULT '12:00',
	`early_check_in` varchar(20) NOT NULL DEFAULT 'on_request',
	`late_check_out` varchar(20) NOT NULL DEFAULT 'on_request',
	`guide_hours_before` int NOT NULL DEFAULT 24,
	`min_stay` int NOT NULL DEFAULT 1,
	`max_stay` int NOT NULL DEFAULT 90,
	`max_days_ahead` int NOT NULL DEFAULT 365,
	`payment_minutes` int NOT NULL DEFAULT 30,
	`service_fee` int NOT NULL DEFAULT 0,
	`free_cancel_hours` int NOT NULL DEFAULT 48,
	`late_cancel_nights` int NOT NULL DEFAULT 1,
	`auto_refund` boolean NOT NULL DEFAULT false,
	`refund_days_from` int NOT NULL DEFAULT 5,
	`refund_days_to` int NOT NULL DEFAULT 10,
	`change_hours` int NOT NULL DEFAULT 48,
	`extend_until_time` varchar(5) NOT NULL DEFAULT '10:00',
	`auto_approve_extensions` boolean NOT NULL DEFAULT false,
	`require_id` boolean NOT NULL DEFAULT true,
	`id_review_hours` int NOT NULL DEFAULT 1,
	`support_from` varchar(5) NOT NULL DEFAULT '00:00',
	`support_to` varchar(5) NOT NULL DEFAULT '00:00',
	`auto_publish_reviews` boolean NOT NULL DEFAULT false,
	`arrival_reminder_hours` json NOT NULL,
	`checkout_reminder_time` varchar(5) NOT NULL DEFAULT '09:00',
	`review_request_days` int NOT NULL DEFAULT 1,
	`car_min_days` int NOT NULL DEFAULT 1,
	`car_hours_from` varchar(5) NOT NULL DEFAULT '08:00',
	`car_hours_to` varchar(5) NOT NULL DEFAULT '00:00',
	`airport_fee` int NOT NULL DEFAULT 600,
	`driver_details_hours` int NOT NULL DEFAULT 2,
	`car_free_cancel_hours` int NOT NULL DEFAULT 24,
	`car_late_cancel_days` int NOT NULL DEFAULT 1,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `booking_rules_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `bookings` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`number` varchar(20) NOT NULL,
	`source` varchar(10) NOT NULL,
	`guest_id` char(24) character set ascii collate ascii_bin,
	`guest_name` varchar(100) NOT NULL,
	`guest_phone` varchar(30) NOT NULL DEFAULT '',
	`guest_email` varchar(254) NOT NULL DEFAULT '',
	`total` int NOT NULL,
	`amount_paid` int NOT NULL DEFAULT 0,
	`payment_method` varchar(20),
	`status` varchar(20) NOT NULL DEFAULT 'awaiting_payment',
	`hold_expires_at` datetime(3),
	`cancelled_at` datetime(3),
	`cancel_reason` varchar(500),
	`cancellation_fee` int,
	`activity` json NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	`apartment_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`apartment_title` json,
	`check_in` varchar(10) NOT NULL,
	`check_out` varchar(10) NOT NULL,
	`check_in_time` varchar(5) NOT NULL,
	`check_out_time` varchar(5) NOT NULL,
	`adults` int NOT NULL,
	`children` int NOT NULL DEFAULT 0,
	`nights` json NOT NULL,
	`service_fee` int NOT NULL,
	`door_code` varchar(8),
	`guide_sent_at` datetime(3),
	`guide_opened_at` datetime(3),
	`applied_change_ids` json NOT NULL,
	CONSTRAINT `bookings_id` PRIMARY KEY(`id`),
	CONSTRAINT `bookings_number` UNIQUE(`number`)
);
--> statement-breakpoint
CREATE TABLE `campaigns` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`title` json,
	`body` json,
	`audience` varchar(20) NOT NULL,
	`guest_ids` json NOT NULL,
	`opens` json NOT NULL,
	`send_at` datetime(3) NOT NULL,
	`status` varchar(20) NOT NULL DEFAULT 'scheduled',
	`started_at` datetime(3),
	`sent_count` int NOT NULL DEFAULT 0,
	`created_by` varchar(100),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `campaigns_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `car_blocks` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`car_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`from` varchar(10) NOT NULL,
	`to` varchar(10) NOT NULL,
	`reason` varchar(30) NOT NULL,
	`note` varchar(500) NOT NULL DEFAULT '',
	`created_by` varchar(100),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `car_blocks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `car_bookings` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`number` varchar(20) NOT NULL,
	`source` varchar(10) NOT NULL,
	`guest_id` char(24) character set ascii collate ascii_bin,
	`guest_name` varchar(100) NOT NULL,
	`guest_phone` varchar(30) NOT NULL DEFAULT '',
	`guest_email` varchar(254) NOT NULL DEFAULT '',
	`total` int NOT NULL,
	`amount_paid` int NOT NULL DEFAULT 0,
	`payment_method` varchar(20),
	`status` varchar(20) NOT NULL DEFAULT 'awaiting_payment',
	`hold_expires_at` datetime(3),
	`cancelled_at` datetime(3),
	`cancel_reason` varchar(500),
	`cancellation_fee` int,
	`activity` json NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	`car_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`car_name` json,
	`service` varchar(20) NOT NULL,
	`apartment_booking_id` char(24) character set ascii collate ascii_bin,
	`pick_up_at` datetime(3) NOT NULL,
	`drop_off_at` datetime(3) NOT NULL,
	`from` json,
	`to` json,
	`days` int NOT NULL,
	`day_price` int NOT NULL,
	`airport_fee` int NOT NULL,
	`cancel_request` json,
	`driver_id` char(24) character set ascii collate ascii_bin,
	`plate` varchar(20) NOT NULL DEFAULT '',
	`send_details_automatically` boolean NOT NULL DEFAULT true,
	`details_sent_at` datetime(3),
	CONSTRAINT `car_bookings_id` PRIMARY KEY(`id`),
	CONSTRAINT `car_bookings_number` UNIQUE(`number`)
);
--> statement-breakpoint
CREATE TABLE `cars` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`name` json,
	`description` json,
	`color` json,
	`type_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`model_year` int NOT NULL,
	`seats` int NOT NULL,
	`gearbox` varchar(10) NOT NULL DEFAULT 'automatic',
	`air_conditioning` boolean NOT NULL DEFAULT true,
	`plate` varchar(20) NOT NULL DEFAULT '',
	`price_with_driver` int,
	`price_self_drive` int,
	`includes` json NOT NULL,
	`photo_ids` json NOT NULL,
	`visible` boolean NOT NULL DEFAULT true,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `cars_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `car_types` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`name` json NOT NULL,
	`visible` boolean NOT NULL DEFAULT true,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `car_types_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `change_requests` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`booking_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`type` varchar(10) NOT NULL,
	`status` varchar(20) NOT NULL DEFAULT 'pending',
	`open` boolean,
	`check_in` varchar(10),
	`check_out` varchar(10),
	`nights` json NOT NULL,
	`difference` int NOT NULL DEFAULT 0,
	`reason` varchar(500),
	`decline_reason` varchar(500),
	`decided_by` varchar(100),
	`decided_at` datetime(3),
	`hold_expires_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `change_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `change_requests_open` UNIQUE(`booking_id`,`open`)
);
--> statement-breakpoint
CREATE TABLE `content` (
	`id` varchar(50) NOT NULL,
	`draft` json,
	`draft_by` varchar(100),
	`draft_at` datetime(3),
	`published` json,
	`published_by` varchar(100),
	`published_at` datetime(3),
	`version` int NOT NULL DEFAULT 1,
	CONSTRAINT `content_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `counters` (
	`id` varchar(50) NOT NULL,
	`value` int NOT NULL DEFAULT 0,
	CONSTRAINT `counters_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `drivers` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`name` varchar(100) NOT NULL,
	`phone` varchar(30) NOT NULL,
	`licence_valid_until` varchar(10) NOT NULL,
	`rating` double,
	`active` boolean NOT NULL DEFAULT true,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `drivers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `favorites` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`guest_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`apartment_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `favorites_id` PRIMARY KEY(`id`),
	CONSTRAINT `favorites_guest` UNIQUE(`guest_id`,`apartment_id`)
);
--> statement-breakpoint
CREATE TABLE `guests` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`email` varchar(254) character set utf8mb4 collate utf8mb4_bin NOT NULL,
	`full_name` varchar(100) NOT NULL DEFAULT '',
	`phone` varchar(30) NOT NULL DEFAULT '',
	`nationality` varchar(60) NOT NULL DEFAULT '',
	`language` varchar(2) NOT NULL DEFAULT 'en',
	`offers_opt_in` boolean NOT NULL DEFAULT false,
	`notifications` json NOT NULL,
	`status` varchar(10) NOT NULL DEFAULT 'active',
	`policies_version` int NOT NULL DEFAULT 0,
	`policies_accepted_at` datetime(3),
	`photo_id` char(24) character set ascii collate ascii_bin,
	`notes` text NOT NULL DEFAULT (''),
	`last_seen_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `guests_id` PRIMARY KEY(`id`),
	CONSTRAINT `guests_email` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `id_photos` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`guest_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`side` varchar(5) NOT NULL,
	`data` mediumblob NOT NULL,
	CONSTRAINT `id_photos_id` PRIMARY KEY(`id`),
	CONSTRAINT `id_photos_guest` UNIQUE(`guest_id`,`side`)
);
--> statement-breakpoint
CREATE TABLE `id_documents` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`guest_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`type` varchar(20) NOT NULL,
	`status` varchar(10) NOT NULL DEFAULT 'pending',
	`decline_reason` varchar(500),
	`uploaded_at` datetime(3) NOT NULL,
	`decided_by` varchar(100),
	`decided_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `id_documents_id` PRIMARY KEY(`id`),
	CONSTRAINT `id_documents_guest` UNIQUE(`guest_id`)
);
--> statement-breakpoint
CREATE TABLE `images` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`data` mediumblob NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `images_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `message_templates` (
	`id` varchar(50) NOT NULL,
	`app` json,
	`email` json,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `message_templates_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `nights` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`apartment_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`night` varchar(10) NOT NULL,
	`holder_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`expires_at` datetime(3),
	CONSTRAINT `nights_id` PRIMARY KEY(`id`),
	CONSTRAINT `nights_night` UNIQUE(`apartment_id`,`night`)
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`guest_id` char(24) character set ascii collate ascii_bin,
	`key` varchar(50) NOT NULL,
	`event_id` varchar(150) character set utf8mb4 collate utf8mb4_bin NOT NULL,
	`title` text NOT NULL DEFAULT (''),
	`body` text NOT NULL DEFAULT (''),
	`opens` json NOT NULL,
	`in_app` boolean NOT NULL,
	`read_at` datetime(3),
	`email_status` varchar(10) NOT NULL DEFAULT 'none',
	`email_to` varchar(254),
	`email_subject` text,
	`email_body` text,
	`email_attempts` int NOT NULL DEFAULT 0,
	`email_next_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `notifications_id` PRIMARY KEY(`id`),
	CONSTRAINT `notifications_event` UNIQUE(`event_id`)
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`number` varchar(20) NOT NULL,
	`booking_type` varchar(10) NOT NULL,
	`booking_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`kind` varchar(10) NOT NULL,
	`status` varchar(20) NOT NULL,
	`amount` int NOT NULL,
	`method` varchar(20),
	`at` datetime(3) NOT NULL,
	`staff_name` varchar(100),
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `payments_id` PRIMARY KEY(`id`),
	CONSTRAINT `payments_number` UNIQUE(`number`)
);
--> statement-breakpoint
CREATE TABLE `policy_versions` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`version` int NOT NULL,
	`policies` json NOT NULL,
	`published_at` datetime(3) NOT NULL,
	`published_by` varchar(100),
	CONSTRAINT `policy_versions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `onboarding` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`lang` varchar(20) NOT NULL DEFAULT 'en',
	`image` text,
	`title` text,
	`description` text,
	`visible` boolean NOT NULL DEFAULT true,
	`sort_order` int NOT NULL DEFAULT 0,
	CONSTRAINT `onboarding_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `reviews` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`booking_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`apartment_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`guest_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`guest_name` varchar(100) NOT NULL,
	`apartment_title` json,
	`rating` int NOT NULL,
	`liked` json NOT NULL,
	`text` text NOT NULL DEFAULT (''),
	`photo_ids` json NOT NULL,
	`status` varchar(10) NOT NULL DEFAULT 'pending',
	`reply` text NOT NULL DEFAULT (''),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `reviews_id` PRIMARY KEY(`id`),
	CONSTRAINT `reviews_booking` UNIQUE(`booking_id`)
);
--> statement-breakpoint
CREATE TABLE `roles` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`name` varchar(100) character set utf8mb4 collate utf8mb4_bin NOT NULL,
	`permissions` json NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `roles_id` PRIMARY KEY(`id`),
	CONSTRAINT `roles_name` UNIQUE(`name`)
);
--> statement-breakpoint
CREATE TABLE `rule_changes` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`at` datetime(3) NOT NULL,
	`staff_name` varchar(100) NOT NULL,
	`changes` json NOT NULL,
	CONSTRAINT `rule_changes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `schedules` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`resource_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`holder_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`from` datetime(3) NOT NULL,
	`to` datetime(3) NOT NULL,
	`expires_at` datetime(3),
	CONSTRAINT `schedules_id` PRIMARY KEY(`id`),
	CONSTRAINT `schedules_holder` UNIQUE(`resource_id`,`holder_id`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`account_type` varchar(10) NOT NULL,
	`account_id` char(24) character set ascii collate ascii_bin NOT NULL,
	`token_hash` varchar(64) character set utf8mb4 collate utf8mb4_bin NOT NULL,
	`previous_token_hash` varchar(64) character set utf8mb4 collate utf8mb4_bin,
	`ttl_seconds` int NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `sessions_token` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `sign_in_codes` (
	`id` varchar(262) character set utf8mb4 collate utf8mb4_bin NOT NULL,
	`code_hash` varchar(64) character set utf8mb4 collate utf8mb4_bin NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	`attempts` int NOT NULL DEFAULT 0,
	`last_sent_at` datetime(3) NOT NULL,
	`sent_count` int NOT NULL DEFAULT 0,
	`window_started_at` datetime(3) NOT NULL,
	CONSTRAINT `sign_in_codes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `staff` (
	`id` char(24) character set ascii collate ascii_bin NOT NULL,
	`name` varchar(100) NOT NULL,
	`email` varchar(254) character set utf8mb4 collate utf8mb4_bin NOT NULL,
	`role` varchar(50) NOT NULL,
	`status` varchar(10) NOT NULL DEFAULT 'invited',
	`password_hash` varchar(100) character set utf8mb4 collate utf8mb4_bin,
	`password_token_hash` varchar(64) character set utf8mb4 collate utf8mb4_bin,
	`password_token_expires_at` datetime(3),
	`last_sign_in_at` datetime(3),
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `staff_id` PRIMARY KEY(`id`),
	CONSTRAINT `staff_email` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE INDEX `apartments_area` ON `apartments` (`area_id`);--> statement-breakpoint
CREATE INDEX `blocks_apartment` ON `blocks` (`apartment_id`);--> statement-breakpoint
CREATE INDEX `bookings_guest` ON `bookings` (`guest_id`);--> statement-breakpoint
CREATE INDEX `bookings_apartment` ON `bookings` (`apartment_id`);--> statement-breakpoint
CREATE INDEX `bookings_status` ON `bookings` (`status`,`check_in`);--> statement-breakpoint
CREATE INDEX `campaigns_due` ON `campaigns` (`status`,`send_at`);--> statement-breakpoint
CREATE INDEX `car_blocks_car` ON `car_blocks` (`car_id`);--> statement-breakpoint
CREATE INDEX `car_bookings_guest` ON `car_bookings` (`guest_id`);--> statement-breakpoint
CREATE INDEX `car_bookings_car` ON `car_bookings` (`car_id`);--> statement-breakpoint
CREATE INDEX `car_bookings_driver` ON `car_bookings` (`driver_id`);--> statement-breakpoint
CREATE INDEX `car_bookings_status` ON `car_bookings` (`status`,`pick_up_at`);--> statement-breakpoint
CREATE INDEX `cars_type` ON `cars` (`type_id`);--> statement-breakpoint
CREATE INDEX `change_requests_status` ON `change_requests` (`status`);--> statement-breakpoint
CREATE INDEX `favorites_apartment` ON `favorites` (`apartment_id`);--> statement-breakpoint
CREATE INDEX `id_documents_status` ON `id_documents` (`status`,`uploaded_at`);--> statement-breakpoint
CREATE INDEX `nights_holder` ON `nights` (`holder_id`);--> statement-breakpoint
CREATE INDEX `nights_expiry` ON `nights` (`expires_at`);--> statement-breakpoint
CREATE INDEX `notifications_guest` ON `notifications` (`guest_id`,`in_app`,`id`);--> statement-breakpoint
CREATE INDEX `notifications_email` ON `notifications` (`email_status`,`email_next_at`);--> statement-breakpoint
CREATE INDEX `payments_booking` ON `payments` (`booking_id`);--> statement-breakpoint
CREATE INDEX `payments_at` ON `payments` (`at`);--> statement-breakpoint
CREATE INDEX `reviews_apartment` ON `reviews` (`apartment_id`,`status`);--> statement-breakpoint
CREATE INDEX `reviews_guest` ON `reviews` (`guest_id`);--> statement-breakpoint
CREATE INDEX `reviews_status` ON `reviews` (`status`,`id`);--> statement-breakpoint
CREATE INDEX `schedules_period` ON `schedules` (`resource_id`,`to`);--> statement-breakpoint
CREATE INDEX `sessions_previous_token` ON `sessions` (`previous_token_hash`);--> statement-breakpoint
CREATE INDEX `sessions_account` ON `sessions` (`account_id`);--> statement-breakpoint
CREATE INDEX `sessions_expiry` ON `sessions` (`expires_at`);--> statement-breakpoint
CREATE INDEX `sign_in_codes_window` ON `sign_in_codes` (`window_started_at`);