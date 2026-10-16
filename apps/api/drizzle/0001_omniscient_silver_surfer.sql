CREATE TABLE `adherence_insights` (
	`id` text PRIMARY KEY NOT NULL,
	`patient_id` text NOT NULL,
	`insight_type` text NOT NULL,
	`message` text NOT NULL,
	`severity` text DEFAULT 'info' NOT NULL,
	`data` text,
	`acknowledged_at` text,
	`created_at` text DEFAULT '2026-01-26T17:01:06.214Z' NOT NULL,
	FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text,
	`old_value` text,
	`new_value` text,
	`ip_address` text,
	`user_agent` text,
	`created_at` text DEFAULT '2026-01-26T17:01:06.213Z' NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `caregiver_consents` (
	`id` text PRIMARY KEY NOT NULL,
	`patient_id` text NOT NULL,
	`caregiver_id` text NOT NULL,
	`consent_type` text NOT NULL,
	`granted` integer DEFAULT false NOT NULL,
	`granted_at` text,
	`revoked_at` text,
	`created_at` text DEFAULT '2026-01-26T17:01:06.214Z' NOT NULL,
	`updated_at` text DEFAULT '2026-01-26T17:01:06.214Z' NOT NULL,
	FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`caregiver_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `escalation_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`patient_id` text NOT NULL,
	`missed_doses_threshold` integer DEFAULT 1 NOT NULL,
	`notify_patient` integer DEFAULT true NOT NULL,
	`notify_caregiver_after` integer DEFAULT 2 NOT NULL,
	`notify_doctor_after` integer DEFAULT 3 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT '2026-01-26T17:01:06.214Z' NOT NULL,
	`updated_at` text DEFAULT '2026-01-26T17:01:06.214Z' NOT NULL,
	FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `medication_interactions` (
	`id` text PRIMARY KEY NOT NULL,
	`medication_1` text NOT NULL,
	`medication_2` text NOT NULL,
	`severity` text NOT NULL,
	`description` text NOT NULL,
	`recommendation` text,
	`created_at` text DEFAULT '2026-01-26T17:01:06.213Z' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `side_effects` (
	`id` text PRIMARY KEY NOT NULL,
	`dose_event_id` text NOT NULL,
	`patient_id` text NOT NULL,
	`prescription_id` text NOT NULL,
	`effects` text NOT NULL,
	`severity` text DEFAULT 'mild' NOT NULL,
	`notes` text,
	`reported_at` text NOT NULL,
	`created_at` text DEFAULT '2026-01-26T17:01:06.213Z' NOT NULL,
	FOREIGN KEY (`dose_event_id`) REFERENCES `dose_events`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`prescription_id`) REFERENCES `prescriptions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `vitals` (
	`id` text PRIMARY KEY NOT NULL,
	`patient_id` text NOT NULL,
	`type` text NOT NULL,
	`value` text NOT NULL,
	`unit` text NOT NULL,
	`notes` text,
	`measured_at` text NOT NULL,
	`recorded_by` text,
	`created_at` text DEFAULT '2026-01-26T17:01:06.213Z' NOT NULL,
	FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`recorded_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
