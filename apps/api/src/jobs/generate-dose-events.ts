import { db, schema } from '../db/index.js';
import { eq, and, ne } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { format, addMinutes, addDays } from 'date-fns';
import { utcToZonedTime, zonedTimeToUtc } from 'date-fns-tz';
import { DEFAULT_TIMEZONE, isValidTimezone } from '@frank-med/shared';

export async function generateDoseEvents() {
  const now = new Date();

  // Get all active prescriptions with schedules
  const prescriptions = await db
    .select({
      prescriptionId: schema.prescriptions.id,
      patientId: schema.prescriptions.patientId,
      startDate: schema.prescriptions.startDate,
      endDate: schema.prescriptions.endDate,
      gracePeriodMin: schema.prescriptions.gracePeriodMin,
      scheduleId: schema.doseSchedules.id,
      scheduledTime: schema.doseSchedules.scheduledTime,
      daysOfWeek: schema.doseSchedules.daysOfWeek,
      scheduleCreatedAt: schema.doseSchedules.createdAt,
      timezone: schema.patients.timezone,
    })
    .from(schema.prescriptions)
    .innerJoin(schema.doseSchedules, eq(schema.prescriptions.id, schema.doseSchedules.prescriptionId))
    .innerJoin(schema.patients, eq(schema.prescriptions.patientId, schema.patients.id))
    .where(
      and(
        eq(schema.prescriptions.isActive, true),
        eq(schema.doseSchedules.isActive, true)
      )
    );

  let createdCount = 0;
  let backfilledCount = 0;

  for (const rx of prescriptions) {
    // One broken row (bad time zone, odd schedule) must not stop dose
    // generation for every other patient, so each one is handled on its own.
    try {
      const result = await generateForSchedule(rx, now);
      createdCount += result.created;
      backfilledCount += result.backfilled;
    } catch (error) {
      console.error(`[Job] Could not generate doses for prescription ${rx.prescriptionId}:`, error);
    }
  }

  if (createdCount > 0) {
    console.log(`[Job] Created ${createdCount} upcoming dose events`);
  }
  if (backfilledCount > 0) {
    console.log(`[Job] ${backfilledCount} doses were already past their window when created (server was down?) and were logged as missed without alerts`);
  }
}

type ScheduleRow = {
  prescriptionId: string;
  patientId: string;
  startDate: string;
  endDate: string | null;
  gracePeriodMin: number;
  scheduleId: string;
  scheduledTime: string;
  daysOfWeek: string | null;
  scheduleCreatedAt: string;
  timezone: string | null;
};

// How many days ahead to create events for. Creating tomorrow's doses today
// means a patient east or west of the server never gets a dose that is
// created after it was already due.
const DAYS_AHEAD = 1;

async function generateForSchedule(rx: ScheduleRow, now: Date) {
  let timezone = rx.timezone || DEFAULT_TIMEZONE;
  if (!isValidTimezone(timezone)) {
    console.warn(`[Job] Patient ${rx.patientId} has an unknown time zone "${timezone}", using ${DEFAULT_TIMEZONE}`);
    timezone = DEFAULT_TIMEZONE;
  }

  const zonedNow = utcToZonedTime(now, timezone);
  const days: number[] | null = rx.daysOfWeek ? JSON.parse(rx.daysOfWeek) : null;
  let created = 0;
  let backfilled = 0;

  for (let offset = 0; offset <= DAYS_AHEAD; offset++) {
    const zonedDay = addDays(zonedNow, offset);
    const day = format(zonedDay, 'yyyy-MM-dd');

    if (rx.startDate > day) continue;
    if (rx.endDate && rx.endDate < day) continue;

    if (days && days.length > 0) {
      const dow = zonedDay.getDay() || 7; // Sunday 0 -> 7
      if (!days.includes(dow)) continue;
    }

    // Skip if this dose already exists. We match on prescription + time
    // (not just schedule id) so that re-saving a prescription doesn't create a
    // second 08:00 dose next to the one Frank already took.
    const existing = await db
      .select({ id: schema.doseEvents.id })
      .from(schema.doseEvents)
      .where(
        and(
          eq(schema.doseEvents.prescriptionId, rx.prescriptionId),
          eq(schema.doseEvents.scheduledDate, day),
          eq(schema.doseEvents.scheduledTime, rx.scheduledTime),
          ne(schema.doseEvents.status, 'cancelled')
        )
      );
    if (existing.length > 0) continue;

    const [hours, minutes] = rx.scheduledTime.split(':').map(Number);
    const scheduledLocal = new Date(zonedDay);
    scheduledLocal.setHours(hours, minutes, 0, 0);
    const scheduledAt = zonedTimeToUtc(scheduledLocal, timezone);
    const graceEndsAt = addMinutes(scheduledAt, rx.gracePeriodMin);

    // A schedule added this afternoon shouldn't produce a "missed" 08:00 dose
    // for this morning (and a caregiver alert along with it).
    if (graceEndsAt.toISOString() < rx.scheduleCreatedAt) continue;

    const nowIso = now.toISOString();
    const alreadyOver = graceEndsAt < now;
    const doseEventId = nanoid();

    await db.insert(schema.doseEvents).values({
      id: doseEventId,
      doseScheduleId: rx.scheduleId,
      prescriptionId: rx.prescriptionId,
      patientId: rx.patientId,
      scheduledDate: day,
      scheduledTime: rx.scheduledTime,
      scheduledAt: scheduledAt.toISOString(),
      gracePeriodMin: rx.gracePeriodMin,
      graceEndsAt: graceEndsAt.toISOString(),
      // If the whole window already passed (server was off), nobody was ever
      // reminded, so record it as missed quietly instead of alerting family.
      status: alreadyOver ? 'missed' : 'pending',
      reminderCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    if (alreadyOver) {
      await db.insert(schema.adherenceLogs).values({
        id: nanoid(),
        doseEventId,
        patientId: rx.patientId,
        status: 'missed',
        confirmedAt: nowIso,
        autoMarked: true,
        notes: 'Created after the dose window had passed; no reminder was sent.',
        createdAt: nowIso,
      }).onConflictDoNothing();
      backfilled++;
    } else {
      created++;
    }
  }

  return { created, backfilled };
}
