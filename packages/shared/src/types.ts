// User roles
export type Role = 'doctor' | 'pharmacist' | 'patient' | 'caregiver';

// Dose event status
export type DoseEventStatus = 'pending' | 'completed' | 'skipped' | 'missed' | 'snoozed' | 'cancelled';

// Adherence log status
export type AdherenceStatus = 'taken' | 'taken_late' | 'missed' | 'skipped';

// Notification types
export type NotificationType = 'dose_reminder' | 'missed_dose_alert' | 'daily_summary';

// Notification channels
export type NotificationChannel = 'web_push' | 'email' | 'sms';

// Medication frequency
export type MedicationFrequency =
  | 'once_daily'
  | 'twice_daily'
  | 'three_times_daily'
  | 'four_times_daily'
  | 'every_other_day'
  | 'weekly'
  | 'as_needed';

// Medication form
export type MedicationForm =
  | 'tablet'
  | 'capsule'
  | 'liquid'
  | 'injection'
  | 'inhaler'
  | 'patch'
  | 'drops'
  | 'cream'
  | 'other';

// User
export interface User {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserWithRoles extends User {
  roles: Role[];
}

// Patient
export interface Patient {
  id: string;
  userId: string;
  dateOfBirth?: Date;
  timezone: string;
  needsLargeText: boolean;
  needsSimpleUi: boolean;
  cognitiveNotes?: string;
  healthConditions: string[];
  emergencyContactPhone?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PatientWithUser extends Patient {
  user: User;
}

// Caregiver Link
export interface CaregiverLink {
  id: string;
  patientId: string;
  caregiverId: string;
  relationship?: string;
  isPrimary: boolean;
  canViewReports: boolean;
  receiveAlerts: boolean;
  createdAt: Date;
}

// Medication
export interface Medication {
  id: string;
  name: string;
  genericName?: string;
  form?: MedicationForm;
  strength?: string;
  description?: string;
  imageUrl?: string;
  createdAt: Date;
}

// Prescription
export interface Prescription {
  id: string;
  patientId: string;
  medicationId?: string;
  prescribedBy: string;
  dosage: string;
  frequency: MedicationFrequency;
  instructions?: string;
  startDate: Date;
  endDate?: Date;
  isActive: boolean;
  gracePeriodMin: number;
  clinicalNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PrescriptionWithMedication extends Prescription {
  medication?: Medication;
}

// Dose Schedule
export interface DoseSchedule {
  id: string;
  prescriptionId: string;
  scheduledTime: string; // HH:MM format
  daysOfWeek?: number[]; // 1-7, null = every day
  isActive: boolean;
  createdAt: Date;
}

// Dose Event
export interface DoseEvent {
  id: string;
  doseScheduleId: string;
  prescriptionId: string;
  patientId: string;
  scheduledDate: Date;
  scheduledTime: string;
  scheduledAt: Date;
  gracePeriodMin: number;
  graceEndsAt: Date;
  status: DoseEventStatus;
  reminderSentAt?: Date;
  reminderCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface DoseEventWithDetails extends DoseEvent {
  medication: {
    name: string;
    strength?: string;
    form?: MedicationForm;
  };
  dosage: string;
  instructions?: string;
  confirmedAt?: string | null;
  adherenceStatus?: AdherenceStatus | null;
}

// Adherence Log
export interface AdherenceLog {
  id: string;
  doseEventId: string;
  patientId: string;
  status: AdherenceStatus;
  confirmedAt?: Date;
  confirmedBy?: string;
  autoMarked: boolean;
  skipReason?: string;
  notes?: string;
  createdAt: Date;
}

// Notification
export interface NotificationQueueItem {
  id: string;
  recipientId: string;
  notificationType: NotificationType;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  channels: NotificationChannel[];
  priority: 'high' | 'normal' | 'low';
  scheduledFor: Date;
  status: 'pending' | 'sent' | 'failed' | 'cancelled';
  attempts: number;
  lastAttemptAt?: Date;
  sentAt?: Date;
  errorMessage?: string;
  relatedDoseEvent?: string;
  createdAt: Date;
}

// Push Subscription
export interface PushSubscription {
  id: string;
  userId: string;
  endpoint: string;
  p256dhKey: string;
  authKey: string;
  userAgent?: string;
  isActive: boolean;
  createdAt: Date;
  lastUsedAt?: Date;
}

// API Response types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// Today's doses response
export interface TodayDosesResponse {
  date: string;
  timezone: string;
  events: DoseEventWithDetails[];
  summary: {
    total: number;
    completed: number;
    skipped: number;
    pending: number;
    missed: number;
  };
}

// Adherence report
export interface AdherenceReport {
  period: 'daily' | 'weekly' | 'monthly';
  startDate: string;
  endDate: string;
  totalDoses: number;
  takenOnTime: number;
  takenLate: number;
  missed: number;
  skipped: number;
  adherenceRate: number;
  byMedication: {
    medicationName: string;
    total: number;
    taken: number;
    missed: number;
    adherenceRate: number;
  }[];
}

// Auth types
export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  expiresIn: number;
  user: UserWithRoles;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  roles: Role[];
}
