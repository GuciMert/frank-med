import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';
import { relations } from 'drizzle-orm';

// Users table
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  fullName: text('full_name').notNull(),
  phone: text('phone'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  updatedAt: text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Roles table
export const roles = sqliteTable('roles', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(), // 'doctor', 'pharmacist', 'patient', 'caregiver'
  description: text('description'),
});

// User roles junction table
export const userRoles = sqliteTable('user_roles', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  roleId: integer('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
});

// Patients table
export const patients = sqliteTable('patients', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  dateOfBirth: text('date_of_birth'),
  timezone: text('timezone').notNull().default('Europe/Rome'),
  needsLargeText: integer('needs_large_text', { mode: 'boolean' }).notNull().default(false),
  needsSimpleUi: integer('needs_simple_ui', { mode: 'boolean' }).notNull().default(true),
  cognitiveNotes: text('cognitive_notes'),
  healthConditions: text('health_conditions'), // JSON array stored as string
  emergencyContactPhone: text('emergency_contact_phone'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  updatedAt: text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Caregiver links table
export const caregiverLinks = sqliteTable('caregiver_links', {
  id: text('id').primaryKey(),
  patientId: text('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
  caregiverId: text('caregiver_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  relationship: text('relationship'),
  isPrimary: integer('is_primary', { mode: 'boolean' }).notNull().default(false),
  canViewReports: integer('can_view_reports', { mode: 'boolean' }).notNull().default(true),
  receiveAlerts: integer('receive_alerts', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Medications table
export const medications = sqliteTable('medications', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  genericName: text('generic_name'),
  form: text('form'), // 'tablet', 'capsule', etc.
  strength: text('strength'),
  description: text('description'),
  imageUrl: text('image_url'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Prescriptions table
export const prescriptions = sqliteTable('prescriptions', {
  id: text('id').primaryKey(),
  patientId: text('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
  medicationId: text('medication_id').references(() => medications.id),
  prescribedBy: text('prescribed_by').notNull().references(() => users.id),
  dosage: text('dosage').notNull(),
  frequency: text('frequency').notNull(),
  instructions: text('instructions'),
  startDate: text('start_date').notNull(),
  endDate: text('end_date'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  gracePeriodMin: integer('grace_period_min').notNull().default(45),
  clinicalNotes: text('clinical_notes'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  updatedAt: text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Dose schedules table
export const doseSchedules = sqliteTable('dose_schedules', {
  id: text('id').primaryKey(),
  prescriptionId: text('prescription_id').notNull().references(() => prescriptions.id, { onDelete: 'cascade' }),
  scheduledTime: text('scheduled_time').notNull(), // 'HH:MM'
  daysOfWeek: text('days_of_week'), // JSON array [1,2,3,4,5,6,7] or null for every day
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Dose events table (specific instances)
export const doseEvents = sqliteTable('dose_events', {
  id: text('id').primaryKey(),
  doseScheduleId: text('dose_schedule_id').notNull().references(() => doseSchedules.id, { onDelete: 'cascade' }),
  prescriptionId: text('prescription_id').notNull().references(() => prescriptions.id, { onDelete: 'cascade' }),
  patientId: text('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
  scheduledDate: text('scheduled_date').notNull(), // 'YYYY-MM-DD'
  scheduledTime: text('scheduled_time').notNull(), // 'HH:MM'
  scheduledAt: text('scheduled_at').notNull(), // Full ISO timestamp
  gracePeriodMin: integer('grace_period_min').notNull(),
  graceEndsAt: text('grace_ends_at').notNull(), // Full ISO timestamp
  status: text('status').notNull().default('pending'), // 'pending', 'completed', 'missed', 'snoozed', 'cancelled'
  reminderSentAt: text('reminder_sent_at'),
  reminderCount: integer('reminder_count').notNull().default(0),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  updatedAt: text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Adherence logs table
export const adherenceLogs = sqliteTable('adherence_logs', {
  id: text('id').primaryKey(),
  doseEventId: text('dose_event_id').notNull().unique().references(() => doseEvents.id, { onDelete: 'cascade' }),
  patientId: text('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
  status: text('status').notNull(), // 'taken', 'taken_late', 'missed', 'skipped'
  confirmedAt: text('confirmed_at'),
  confirmedBy: text('confirmed_by').references(() => users.id),
  autoMarked: integer('auto_marked', { mode: 'boolean' }).notNull().default(false),
  skipReason: text('skip_reason'),
  notes: text('notes'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Notification queue table
export const notificationQueue = sqliteTable('notification_queue', {
  id: text('id').primaryKey(),
  recipientId: text('recipient_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  notificationType: text('notification_type').notNull(), // 'dose_reminder', 'missed_dose_alert', 'daily_summary'
  title: text('title').notNull(),
  body: text('body').notNull(),
  data: text('data'), // JSON string
  channels: text('channels').notNull(), // JSON array ['web_push', 'email', 'sms']
  priority: text('priority').notNull().default('normal'), // 'high', 'normal', 'low'
  scheduledFor: text('scheduled_for').notNull(),
  status: text('status').notNull().default('pending'), // 'pending', 'sent', 'failed', 'cancelled'
  attempts: integer('attempts').notNull().default(0),
  lastAttemptAt: text('last_attempt_at'),
  sentAt: text('sent_at'),
  errorMessage: text('error_message'),
  relatedDoseEvent: text('related_dose_event').references(() => doseEvents.id),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Push subscriptions table
export const pushSubscriptions = sqliteTable('push_subscriptions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull(),
  p256dhKey: text('p256dh_key').notNull(),
  authKey: text('auth_key').notNull(),
  userAgent: text('user_agent'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  lastUsedAt: text('last_used_at'),
});

// Notification preferences table
export const notificationPreferences = sqliteTable('notification_preferences', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  enableWebPush: integer('enable_web_push', { mode: 'boolean' }).notNull().default(true),
  enableEmail: integer('enable_email', { mode: 'boolean' }).notNull().default(true),
  enableSms: integer('enable_sms', { mode: 'boolean' }).notNull().default(false),
  quietHoursStart: text('quiet_hours_start'), // 'HH:MM'
  quietHoursEnd: text('quiet_hours_end'), // 'HH:MM'
  updatedAt: text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Relations
export const usersRelations = relations(users, ({ many, one }) => ({
  userRoles: many(userRoles),
  patient: one(patients, {
    fields: [users.id],
    references: [patients.userId],
  }),
  caregiverLinks: many(caregiverLinks),
  pushSubscriptions: many(pushSubscriptions),
  notificationPreferences: one(notificationPreferences, {
    fields: [users.id],
    references: [notificationPreferences.userId],
  }),
}));

export const rolesRelations = relations(roles, ({ many }) => ({
  userRoles: many(userRoles),
}));

export const userRolesRelations = relations(userRoles, ({ one }) => ({
  user: one(users, {
    fields: [userRoles.userId],
    references: [users.id],
  }),
  role: one(roles, {
    fields: [userRoles.roleId],
    references: [roles.id],
  }),
}));

export const patientsRelations = relations(patients, ({ one, many }) => ({
  user: one(users, {
    fields: [patients.userId],
    references: [users.id],
  }),
  caregiverLinks: many(caregiverLinks),
  prescriptions: many(prescriptions),
  doseEvents: many(doseEvents),
  adherenceLogs: many(adherenceLogs),
}));

export const caregiverLinksRelations = relations(caregiverLinks, ({ one }) => ({
  patient: one(patients, {
    fields: [caregiverLinks.patientId],
    references: [patients.id],
  }),
  caregiver: one(users, {
    fields: [caregiverLinks.caregiverId],
    references: [users.id],
  }),
}));

export const medicationsRelations = relations(medications, ({ many }) => ({
  prescriptions: many(prescriptions),
}));

export const prescriptionsRelations = relations(prescriptions, ({ one, many }) => ({
  patient: one(patients, {
    fields: [prescriptions.patientId],
    references: [patients.id],
  }),
  medication: one(medications, {
    fields: [prescriptions.medicationId],
    references: [medications.id],
  }),
  prescriber: one(users, {
    fields: [prescriptions.prescribedBy],
    references: [users.id],
  }),
  doseSchedules: many(doseSchedules),
  doseEvents: many(doseEvents),
}));

export const doseSchedulesRelations = relations(doseSchedules, ({ one, many }) => ({
  prescription: one(prescriptions, {
    fields: [doseSchedules.prescriptionId],
    references: [prescriptions.id],
  }),
  doseEvents: many(doseEvents),
}));

export const doseEventsRelations = relations(doseEvents, ({ one }) => ({
  doseSchedule: one(doseSchedules, {
    fields: [doseEvents.doseScheduleId],
    references: [doseSchedules.id],
  }),
  prescription: one(prescriptions, {
    fields: [doseEvents.prescriptionId],
    references: [prescriptions.id],
  }),
  patient: one(patients, {
    fields: [doseEvents.patientId],
    references: [patients.id],
  }),
  adherenceLog: one(adherenceLogs, {
    fields: [doseEvents.id],
    references: [adherenceLogs.doseEventId],
  }),
}));

export const adherenceLogsRelations = relations(adherenceLogs, ({ one }) => ({
  doseEvent: one(doseEvents, {
    fields: [adherenceLogs.doseEventId],
    references: [doseEvents.id],
  }),
  patient: one(patients, {
    fields: [adherenceLogs.patientId],
    references: [patients.id],
  }),
  confirmer: one(users, {
    fields: [adherenceLogs.confirmedBy],
    references: [users.id],
  }),
}));

export const notificationQueueRelations = relations(notificationQueue, ({ one }) => ({
  recipient: one(users, {
    fields: [notificationQueue.recipientId],
    references: [users.id],
  }),
  doseEvent: one(doseEvents, {
    fields: [notificationQueue.relatedDoseEvent],
    references: [doseEvents.id],
  }),
}));

export const pushSubscriptionsRelations = relations(pushSubscriptions, ({ one }) => ({
  user: one(users, {
    fields: [pushSubscriptions.userId],
    references: [users.id],
  }),
}));

export const notificationPreferencesRelations = relations(notificationPreferences, ({ one }) => ({
  user: one(users, {
    fields: [notificationPreferences.userId],
    references: [users.id],
  }),
}));

// ============================================
// NEW TABLES FOR ENHANCED FEATURES
// ============================================

// Side effects logging table
export const sideEffects = sqliteTable('side_effects', {
  id: text('id').primaryKey(),
  doseEventId: text('dose_event_id').notNull().references(() => doseEvents.id, { onDelete: 'cascade' }),
  patientId: text('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
  prescriptionId: text('prescription_id').notNull().references(() => prescriptions.id, { onDelete: 'cascade' }),
  effects: text('effects').notNull(), // JSON array: ['nausea', 'dizziness', 'headache', etc.]
  severity: text('severity').notNull().default('mild'), // 'mild', 'moderate', 'severe'
  notes: text('notes'),
  reportedAt: text('reported_at').notNull(),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Vitals tracking table
export const vitals = sqliteTable('vitals', {
  id: text('id').primaryKey(),
  patientId: text('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
  type: text('type').notNull(), // 'blood_pressure', 'heart_rate', 'weight', 'glucose', 'temperature', 'oxygen'
  value: text('value').notNull(), // For BP: "120/80", others: single number
  unit: text('unit').notNull(), // 'mmHg', 'bpm', 'kg', 'mg/dL', '°C', '%'
  notes: text('notes'),
  measuredAt: text('measured_at').notNull(),
  recordedBy: text('recorded_by').references(() => users.id),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Medication interactions database
export const medicationInteractions = sqliteTable('medication_interactions', {
  id: text('id').primaryKey(),
  medication1: text('medication_1').notNull(),
  medication2: text('medication_2').notNull(),
  severity: text('severity').notNull(), // 'contraindicated', 'major', 'moderate', 'minor'
  description: text('description').notNull(),
  recommendation: text('recommendation'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Audit log table
export const auditLogs = sqliteTable('audit_logs', {
  id: text('id').primaryKey(),
  userId: text('user_id').references(() => users.id),
  action: text('action').notNull(), // 'create', 'update', 'delete', 'view', 'login', 'logout'
  entityType: text('entity_type').notNull(), // 'prescription', 'patient', 'dose_event', etc.
  entityId: text('entity_id'),
  oldValue: text('old_value'), // JSON string of previous state
  newValue: text('new_value'), // JSON string of new state
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Caregiver consent table
export const caregiverConsents = sqliteTable('caregiver_consents', {
  id: text('id').primaryKey(),
  patientId: text('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
  caregiverId: text('caregiver_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  consentType: text('consent_type').notNull(), // 'view_medications', 'view_adherence', 'view_vitals', 'receive_alerts', 'manage_prescriptions'
  granted: integer('granted', { mode: 'boolean' }).notNull().default(false),
  grantedAt: text('granted_at'),
  revokedAt: text('revoked_at'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  updatedAt: text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Escalation rules table
export const escalationRules = sqliteTable('escalation_rules', {
  id: text('id').primaryKey(),
  patientId: text('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
  missedDosesThreshold: integer('missed_doses_threshold').notNull().default(1),
  notifyPatient: integer('notify_patient', { mode: 'boolean' }).notNull().default(true),
  notifyCaregiverAfter: integer('notify_caregiver_after').notNull().default(2), // After N misses
  notifyDoctorAfter: integer('notify_doctor_after').notNull().default(3), // After N misses
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
  updatedAt: text('updated_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Adherence insights table (pattern detection results)
export const adherenceInsights = sqliteTable('adherence_insights', {
  id: text('id').primaryKey(),
  patientId: text('patient_id').notNull().references(() => patients.id, { onDelete: 'cascade' }),
  insightType: text('insight_type').notNull(), // 'missed_time_pattern', 'weekend_pattern', 'medication_pattern'
  message: text('message').notNull(),
  severity: text('severity').notNull().default('info'), // 'info', 'warning', 'alert'
  data: text('data'), // JSON with pattern details
  acknowledgedAt: text('acknowledged_at'),
  createdAt: text('created_at').notNull().$defaultFn(() => new Date().toISOString()),
});

// Side effects relations
export const sideEffectsRelations = relations(sideEffects, ({ one }) => ({
  doseEvent: one(doseEvents, {
    fields: [sideEffects.doseEventId],
    references: [doseEvents.id],
  }),
  patient: one(patients, {
    fields: [sideEffects.patientId],
    references: [patients.id],
  }),
  prescription: one(prescriptions, {
    fields: [sideEffects.prescriptionId],
    references: [prescriptions.id],
  }),
}));

// Vitals relations
export const vitalsRelations = relations(vitals, ({ one }) => ({
  patient: one(patients, {
    fields: [vitals.patientId],
    references: [patients.id],
  }),
  recorder: one(users, {
    fields: [vitals.recordedBy],
    references: [users.id],
  }),
}));

// Audit logs relations
export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  user: one(users, {
    fields: [auditLogs.userId],
    references: [users.id],
  }),
}));

// Caregiver consents relations
export const caregiverConsentsRelations = relations(caregiverConsents, ({ one }) => ({
  patient: one(patients, {
    fields: [caregiverConsents.patientId],
    references: [patients.id],
  }),
  caregiver: one(users, {
    fields: [caregiverConsents.caregiverId],
    references: [users.id],
  }),
}));

// Escalation rules relations
export const escalationRulesRelations = relations(escalationRules, ({ one }) => ({
  patient: one(patients, {
    fields: [escalationRules.patientId],
    references: [patients.id],
  }),
}));

// Adherence insights relations
export const adherenceInsightsRelations = relations(adherenceInsights, ({ one }) => ({
  patient: one(patients, {
    fields: [adherenceInsights.patientId],
    references: [patients.id],
  }),
}));
