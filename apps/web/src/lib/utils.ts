import { format, parseISO } from 'date-fns';
import { utcToZonedTime } from 'date-fns-tz';
import { STATUS_COLORS, FREQUENCY_DISPLAY, MEDICATION_FORM_DISPLAY } from '@frank-med/shared';

// All clock times go through the device's own locale, so an Italian phone
// shows 20:00 and an American one 8:00 PM, and the same card never mixes both.
const clockFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

/** "08:00" (a wall-clock time from the schedule) in the device's style. */
export function formatTime(time: string): string {
  const [hours, minutes] = time.split(':').map(Number);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return time;
  return clockFormat.format(new Date(2000, 0, 1, hours, minutes));
}

/** Time of day for a real moment (ISO timestamp), in the viewer's time zone. */
export function formatClockTime(isoString: string): string {
  return clockFormat.format(new Date(isoString));
}

export function formatDate(dateString: string, formatStr: string = 'd MMM yyyy'): string {
  return format(parseISO(dateString), formatStr);
}

/**
 * Date and time of a real moment. Without a time zone it uses the viewer's
 * own (a caregiver abroad sees their local time, not Rome's).
 */
export function formatDateTime(isoString: string, timezone?: string): string {
  const date = timezone ? utcToZonedTime(parseISO(isoString), timezone) : parseISO(isoString);
  return `${format(date, 'd MMM yyyy')}, ${clockFormat.format(timezone ? date : new Date(isoString))}`;
}

export function getStatusColor(status: string): string {
  return STATUS_COLORS[status as keyof typeof STATUS_COLORS] || '#6B7280';
}

export function getStatusText(status: string): string {
  const statusMap: Record<string, string> = {
    pending: 'To take',
    completed: 'Taken',
    missed: 'Missed',
    snoozed: 'Reminder set',
    cancelled: 'Stopped',
    taken: 'Taken',
    taken_late: 'Taken late',
    skipped: 'Skipped',
  };
  return statusMap[status] || status;
}

export function getFrequencyDisplay(frequency: string): string {
  return FREQUENCY_DISPLAY[frequency as keyof typeof FREQUENCY_DISPLAY] || frequency;
}

export function getMedicationFormDisplay(form: string): string {
  return MEDICATION_FORM_DISPLAY[form as keyof typeof MEDICATION_FORM_DISPLAY] || form;
}

export function classNames(...classes: (string | boolean | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}

export function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Hello';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function firstName(fullName?: string | null): string {
  return fullName?.trim().split(/\s+/)[0] ?? '';
}

/** Picture for a medicine. Falls back to a plain tablet drawing. */
export function getMedicationImage(name: string): string {
  const nameLower = (name || '').toLowerCase();
  if (nameLower.includes('metformin')) return '/medications/metformin.svg';
  if (nameLower.includes('lisinopril')) return '/medications/lisinopril.svg';
  if (nameLower.includes('aspirin')) return '/medications/aspirin.svg';
  return '/medications/default-tablet.svg';
}

export function calculateAdherenceRate(taken: number, total: number): number {
  if (total === 0) return 100;
  return Math.round((taken / total) * 100);
}

// A good rate is the normal case and stays neutral; only a problem gets a colour
export function getAdherenceColor(rate: number): string {
  if (rate >= 80) return 'text-gray-900';
  if (rate >= 50) return 'text-amber-700';
  return 'text-red-700';
}
