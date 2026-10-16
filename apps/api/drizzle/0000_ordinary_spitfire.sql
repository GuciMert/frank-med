CREATE TABLE `adherence_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`dose_event_id` text NOT NULL,
	`patient_id` text NOT NULL,
	`status` text NOT NULL,
	`confirmed_at` text,
	`confirmed_by` text,
	`auto_marked` integer DEFAULT false NOT NULL,
	`skip_reason` text,
	`notes` text,
	`created_at` text DEFAULT '2026-01-26T10:31:14.763Z' NOT NULL,
	FOREIGN KEY (`dose_event_id`) REFERENCES `dose_events`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`confirmed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `caregiver_links` (
	`id` text PRIMARY KEY NOT NULL,
	`patient_id` text NOT NULL,
	`caregiver_id` text NOT NULL,
	`relationship` text,
	`is_primary` integer DEFAULT false NOT NULL,
	`can_view_reports` integer DEFAULT true NOT NULL,
	`receive_alerts` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT '2026-01-26T10:31:14.763Z' NOT NULL,
	FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`caregiver_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `dose_events` (
	`id` text PRIMARY KEY NOT NULL,
	`dose_schedule_id` text NOT NULL,
	`prescription_id` text NOT NULL,
	`patient_id` text NOT NULL,
	`scheduled_date` text NOT NULL,
	`scheduled_time` text NOT NULL,
	`scheduled_at` text NOT NULL,
	`grace_period_min` integer NOT NULL,
	`grace_ends_at` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`reminder_sent_at` text,
	`reminder_count` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT '2026-01-26T10:31:14.763Z' NOT NULL,
	`updated_at` text DEFAULT '2026-01-26T10:31:14.763Z' NOT NULL,
	FOREIGN KEY (`dose_schedule_id`) REFERENCES `dose_schedules`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`prescription_id`) REFERENCES `prescriptions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `dose_schedules` (
	`id` text PRIMARY KEY NOT NULL,
	`prescription_id` text NOT NULL,
	`scheduled_time` text NOT NULL,
	`days_of_week` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT '2026-01-26T10:31:14.763Z' NOT NULL,
	FOREIGN KEY (`prescription_id`) REFERENCES `prescriptions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `medications` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`generic_name` text,
	`form` text,
	`strength` text,
	`description` text,
	`image_url` text,
	`created_at` text DEFAULT '2026-01-26T10:31:14.763Z' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `notification_preferences` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`enable_web_push` integer DEFAULT true NOT NULL,
	`enable_email` integer DEFAULT true NOT NULL,
	`enable_sms` integer DEFAULT false NOT NULL,
	`quiet_hours_start` text,
	`quiet_hours_end` text,
	`updated_at` text DEFAULT '2026-01-26T10:31:14.763Z' NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `notification_queue` (
	`id` text PRIMARY KEY NOT NULL,
	`recipient_id` text NOT NULL,
	`notification_type` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`data` text,
	`channels` text NOT NULL,
	`priority` text DEFAULT 'normal' NOT NULL,
	`scheduled_for` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_attempt_at` text,
	`sent_at` text,
	`error_message` text,
	`related_dose_event` text,
	`created_at` text DEFAULT '2026-01-26T10:31:14.763Z' NOT NULL,
	FOREIGN KEY (`recipient_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`related_dose_event`) REFERENCES `dose_events`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `patients` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`date_of_birth` text,
	`timezone` text DEFAULT 'Europe/Rome' NOT NULL,
	`needs_large_text` integer DEFAULT false NOT NULL,
	`needs_simple_ui` integer DEFAULT true NOT NULL,
	`cognitive_notes` text,
	`health_conditions` text,
	`emergency_contact_phone` text,
	`created_at` text DEFAULT '2026-01-26T10:31:14.763Z' NOT NULL,
	`updated_at` text DEFAULT '2026-01-26T10:31:14.763Z' NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `prescriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`patient_id` text NOT NULL,
	`medication_id` text,
	`prescribed_by` text NOT NULL,
	`dosage` text NOT NULL,
	`frequency` text NOT NULL,
	`instructions` text,
	`start_date` text NOT NULL,
	`end_date` text,
	`is_active` integer DEFAULT true NOT NULL,
	`grace_period_min` integer DEFAULT 45 NOT NULL,
	`clinical_notes` text,
	`created_at` text DEFAULT '2026-01-26T10:31:14.763Z' NOT NULL,
	`updated_at` text DEFAULT '2026-01-26T10:31:14.763Z' NOT NULL,
	FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`medication_id`) REFERENCES `medications`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`prescribed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh_key` text NOT NULL,
	`auth_key` text NOT NULL,
	`user_agent` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT '2026-01-26T10:31:14.763Z' NOT NULL,
	`last_used_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `roles` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`description` text
);
--> statement-breakpoint
CREATE TABLE `user_roles` (
	`user_id` text NOT NULL,
	`role_id` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`full_name` text NOT NULL,
	`phone` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT '2026-01-26T10:31:14.761Z' NOT NULL,
	`updated_at` text DEFAULT '2026-01-26T10:31:14.762Z' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `adherence_logs_dose_event_id_unique` ON `adherence_logs` (`dose_event_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `notification_preferences_user_id_unique` ON `notification_preferences` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `patients_user_id_unique` ON `patients` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `roles_name_unique` ON `roles` (`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);