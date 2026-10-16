import { z } from 'zod';

// Common validators
export const emailSchema = z.string().email('That email address doesn\'t look right');
export const passwordSchema = z.string().min(8, 'Passwords need at least 8 characters');
// IDs are generated with nanoid (not UUIDs), so only require a non-empty string
export const idSchema = z.string().min(1, 'Invalid ID');
/** @deprecated kept for backwards compatibility, IDs are nanoid strings */
export const uuidSchema = idSchema;
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Please use a time like 08:30');
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Please pick a date');

// A bad time zone ("Europe/Milano") makes every date calculation for that
// patient throw, so only accept names the runtime actually knows.
export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
export const timezoneSchema = z.string().refine(isValidTimezone, {
  message: 'Unknown time zone. Use a name like Europe/Rome.',
});

// Role
export const roleSchema = z.enum(['doctor', 'pharmacist', 'patient', 'caregiver']);

// Medication frequency
export const frequencySchema = z.enum([
  'once_daily',
  'twice_daily',
  'three_times_daily',
  'four_times_daily',
  'every_other_day',
  'weekly',
  'as_needed'
]);

// Medication form
export const medicationFormSchema = z.enum([
  'tablet',
  'capsule',
  'liquid',
  'injection',
  'inhaler',
  'patch',
  'drops',
  'cream',
  'other'
]);

// Dose event status
export const doseEventStatusSchema = z.enum(['pending', 'completed', 'skipped', 'missed', 'snoozed', 'cancelled']);

// Adherence status
export const adherenceStatusSchema = z.enum(['taken', 'taken_late', 'missed', 'skipped']);

// Auth
export const loginSchema = z.object({
  email: emailSchema.transform((e) => e.trim().toLowerCase()),
  password: z.string().min(1, 'Password is required')
});

export const registerSchema = z.object({
  email: emailSchema.transform((e) => e.trim().toLowerCase()),
  password: passwordSchema,
  fullName: z.string().min(2, 'Name must be at least 2 characters'),
  phone: z.string().optional()
});

// Patient
export const createPatientSchema = z.object({
  userId: uuidSchema,
  dateOfBirth: dateSchema.optional(),
  timezone: timezoneSchema.default('Europe/Rome'),
  needsLargeText: z.boolean().default(false),
  needsSimpleUi: z.boolean().default(true),
  cognitiveNotes: z.string().optional(),
  healthConditions: z.array(z.string()).default([]),
  emergencyContactPhone: z.string().optional()
});

// Which user account a patient record belongs to must never change after
// registration, so userId is deliberately not editable here.
export const updatePatientSchema = createPatientSchema.omit({ userId: true }).partial().strict();

// Doctor registering a new patient (creates the login account too)
export const registerPatientSchema = z.object({
  email: emailSchema.transform((e) => e.trim().toLowerCase()),
  fullName: z.string().trim().min(2, 'Name must be at least 2 characters'),
  phone: z.string().optional(),
  password: passwordSchema.optional(),
  dateOfBirth: dateSchema.optional(),
  timezone: timezoneSchema.optional(),
  healthConditions: z.array(z.string()).optional(),
  cognitiveNotes: z.string().optional(),
  emergencyContactPhone: z.string().optional()
});

// Caregiver Link
export const createCaregiverLinkSchema = z.object({
  caregiverId: uuidSchema,
  relationship: z.string().optional(),
  isPrimary: z.boolean().default(false),
  canViewReports: z.boolean().default(true),
  receiveAlerts: z.boolean().default(true)
});

// Medication
export const createMedicationSchema = z.object({
  name: z.string().min(1, 'Medication name is required'),
  genericName: z.string().optional(),
  form: medicationFormSchema.optional(),
  strength: z.string().optional(),
  description: z.string().optional(),
  imageUrl: z.string().url().optional()
});

// Schedule
export const doseScheduleSchema = z.object({
  time: timeSchema,
  // null and "missing" both mean "every day"
  daysOfWeek: z.array(z.number().min(1).max(7)).nullable().optional()
});

// Prescription
export const createPrescriptionSchema = z.object({
  medicationId: uuidSchema.optional(),
  medicationName: z.string().min(1, 'Medication name is required'),
  medicationStrength: z.string().optional(),
  medicationForm: medicationFormSchema.optional(),
  dosage: z.string().min(1, 'Dosage is required'),
  frequency: frequencySchema,
  instructions: z.string().optional(),
  startDate: dateSchema,
  endDate: dateSchema.optional().nullable(),
  gracePeriodMin: z.number().min(5).max(180).default(45),
  clinicalNotes: z.string().optional(),
  schedules: z.array(doseScheduleSchema).min(1, 'Add at least one time of day for this medicine')
});

export const updatePrescriptionSchema = createPrescriptionSchema.partial();

// Dose confirmation
export const confirmDoseSchema = z.object({
  status: z.enum(['taken', 'skipped']),
  notes: z.string().optional(),
  skipReason: z.string().optional()
});

export const snoozeDoseSchema = z.object({
  minutes: z.number().min(5).max(60).default(15)
});

// Push subscription
export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string(),
    auth: z.string()
  })
});

// Notification preferences
export const notificationPreferencesSchema = z.object({
  enableWebPush: z.boolean().default(true),
  enableEmail: z.boolean().default(true),
  enableSms: z.boolean().default(false),
  quietHoursStart: timeSchema.optional(),
  quietHoursEnd: timeSchema.optional()
});

// Report query
export const reportQuerySchema = z.object({
  startDate: dateSchema,
  endDate: dateSchema,
  format: z.enum(['json', 'csv', 'pdf']).default('json')
});

// Type exports from validators
export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type RegisterPatientInput = z.infer<typeof registerPatientSchema>;
export type CreatePatientInput = z.infer<typeof createPatientSchema>;
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;
export type CreateCaregiverLinkInput = z.infer<typeof createCaregiverLinkSchema>;
export type CreateMedicationInput = z.infer<typeof createMedicationSchema>;
export type CreatePrescriptionInput = z.infer<typeof createPrescriptionSchema>;
export type UpdatePrescriptionInput = z.infer<typeof updatePrescriptionSchema>;
export type ConfirmDoseInput = z.infer<typeof confirmDoseSchema>;
export type SnoozeDoseInput = z.infer<typeof snoozeDoseSchema>;
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;
export type NotificationPreferencesInput = z.infer<typeof notificationPreferencesSchema>;
export type ReportQueryInput = z.infer<typeof reportQuerySchema>;
