// Default timezone
export const DEFAULT_TIMEZONE = 'Europe/Rome';

// Grace period defaults (in minutes)
export const DEFAULT_GRACE_PERIOD_MIN = 45;
export const MIN_GRACE_PERIOD_MIN = 5;
export const MAX_GRACE_PERIOD_MIN = 180;

// Snooze options (in minutes)
export const SNOOZE_OPTIONS = [15, 30, 45, 60] as const;
export const DEFAULT_SNOOZE_MIN = 15;

// Reminder settings
export const MAX_REMINDER_COUNT = 3;
export const REMINDER_INTERVAL_MIN = 15; // Minutes between follow-up reminders

// Job intervals (in milliseconds)
export const JOB_INTERVALS = {
  DOSE_EVENT_GENERATOR: 60 * 60 * 1000, // 1 hour (runs at 00:05)
  REMINDER_SENDER: 60 * 1000, // 1 minute
  MISSED_DOSE_DETECTOR: 5 * 60 * 1000, // 5 minutes
  NOTIFICATION_PROCESSOR: 30 * 1000, // 30 seconds
} as const;

// Notification retry settings
export const NOTIFICATION_MAX_RETRIES = 3;
export const NOTIFICATION_RETRY_DELAY_MS = 60 * 1000; // 1 minute

// JWT settings
export const JWT_EXPIRY = '24h';
export const JWT_REFRESH_EXPIRY = '7d';

// Pagination defaults
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

// Days of week mapping
export const DAYS_OF_WEEK = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
} as const;

// Frequency display names
export const FREQUENCY_DISPLAY = {
  once_daily: 'Once daily',
  twice_daily: 'Twice daily',
  three_times_daily: 'Three times daily',
  four_times_daily: 'Four times daily',
  every_other_day: 'Every other day',
  weekly: 'Weekly',
  as_needed: 'As needed',
} as const;

// Medication form display names
export const MEDICATION_FORM_DISPLAY = {
  tablet: 'Tablet',
  capsule: 'Capsule',
  liquid: 'Liquid',
  injection: 'Injection',
  inhaler: 'Inhaler',
  patch: 'Patch',
  drops: 'Drops',
  cream: 'Cream',
  other: 'Other',
} as const;

// Status colors (for UI)
export const STATUS_COLORS = {
  pending: '#3B82F6', // blue
  completed: '#22C55E', // green
  skipped: '#6B7280', // gray
  missed: '#EF4444', // red
  snoozed: '#F59E0B', // amber
  cancelled: '#6B7280', // gray
} as const;

// Adherence thresholds
export const ADHERENCE_THRESHOLDS = {
  GOOD: 80, // >= 80% is good
  MODERATE: 50, // >= 50% is moderate
  // < 50% is poor
} as const;

// API paths
export const API_PATHS = {
  AUTH: {
    LOGIN: '/auth/login',
    LOGOUT: '/auth/logout',
    REFRESH: '/auth/refresh',
    ME: '/auth/me',
    FORGOT_PASSWORD: '/auth/forgot-password',
    RESET_PASSWORD: '/auth/reset-password',
  },
  PATIENTS: '/patients',
  PRESCRIPTIONS: '/prescriptions',
  SCHEDULES: '/schedules',
  DOSE_EVENTS: '/dose-events',
  ADHERENCE_LOGS: '/adherence-logs',
  REPORTS: '/reports',
  NOTIFICATIONS: '/notifications',
  PUSH_SUBSCRIPTIONS: '/push-subscriptions',
  CAREGIVER: '/caregiver',
} as const;
