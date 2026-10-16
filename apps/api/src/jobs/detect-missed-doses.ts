import { db, schema } from '../db/index.js';
import { eq, and, lte, or, inArray } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { format } from 'date-fns';
import { utcToZonedTime } from 'date-fns-tz';
import { caregiverHasConsent } from '../lib/access.js';

export async function detectMissedDoses() {
  const now = new Date();
  const nowIso = now.toISOString();

  // Find pending events where grace period has expired
  const missedEvents = await db
    .select({
      id: schema.doseEvents.id,
      patientId: schema.doseEvents.patientId,
      scheduledAt: schema.doseEvents.scheduledAt,
      scheduledTime: schema.doseEvents.scheduledTime,
      graceEndsAt: schema.doseEvents.graceEndsAt,
      medicationName: schema.medications.name,
      medicationStrength: schema.medications.strength,
      dosage: schema.prescriptions.dosage,
      patientUserId: schema.patients.userId,
      timezone: schema.patients.timezone,
    })
    .from(schema.doseEvents)
    .innerJoin(schema.prescriptions, eq(schema.doseEvents.prescriptionId, schema.prescriptions.id))
    .innerJoin(schema.patients, eq(schema.doseEvents.patientId, schema.patients.id))
    .leftJoin(schema.medications, eq(schema.prescriptions.medicationId, schema.medications.id))
    .where(
      and(
        or(
          eq(schema.doseEvents.status, 'pending'),
          eq(schema.doseEvents.status, 'snoozed')
        ),
        lte(schema.doseEvents.graceEndsAt, nowIso)
      )
    );

  let marked = 0;
  for (const event of missedEvents) {
    try {
      // Only flip it if it is *still* waiting. If Frank tapped "I took it"
      // a moment ago, his answer wins and no alert goes out.
      const updated = await db.update(schema.doseEvents)
        .set({ status: 'missed', updatedAt: nowIso })
        .where(and(
          eq(schema.doseEvents.id, event.id),
          inArray(schema.doseEvents.status, ['pending', 'snoozed'])
        ))
        .returning({ id: schema.doseEvents.id });
      if (updated.length === 0) continue;

      await db.insert(schema.adherenceLogs).values({
        id: nanoid(),
        doseEventId: event.id,
        patientId: event.patientId,
        status: 'missed',
        confirmedAt: nowIso,
        autoMarked: true,
        createdAt: nowIso,
      }).onConflictDoNothing();

      await alertCaregivers(event, nowIso);
      marked++;
    } catch (error) {
      console.error(`[Job] Could not process missed dose ${event.id}:`, error);
    }
  }

  if (marked > 0) {
    console.log(`[Job] Marked ${marked} doses as missed and alerted caregivers`);
  }
}

async function alertCaregivers(
  missedEvent: {
    id: string;
    patientId: string;
    patientUserId: string;
    scheduledTime: string;
    medicationName: string | null;
    medicationStrength: string | null;
    dosage: string;
    timezone: string | null;
  },
  nowIso: string
) {
  // Get linked caregivers who want alerts
  const caregivers = await db
    .select({
      caregiverId: schema.caregiverLinks.caregiverId,
      caregiverName: schema.users.fullName,
      caregiverEmail: schema.users.email,
    })
    .from(schema.caregiverLinks)
    .innerJoin(schema.users, eq(schema.caregiverLinks.caregiverId, schema.users.id))
    .where(
      and(
        eq(schema.caregiverLinks.patientId, missedEvent.patientId),
        eq(schema.caregiverLinks.receiveAlerts, true),
        eq(schema.users.isActive, true)
      )
    );

  // Get patient name
  const patientUsers = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, missedEvent.patientUserId));
  const patientUser = patientUsers[0];

  const patientName = patientUser?.fullName || 'Patient';
  const medName = `${missedEvent.medicationName || 'Medication'} ${missedEvent.medicationStrength || ''}`.trim();

  for (const caregiver of caregivers) {
    // Respect the patient's sharing choices
    if (!(await caregiverHasConsent(missedEvent.patientId, caregiver.caregiverId, 'receive_alerts'))) continue;

    // Check quiet hours
    const prefsArr = await db
      .select()
      .from(schema.notificationPreferences)
      .where(eq(schema.notificationPreferences.userId, caregiver.caregiverId));
    const prefs = prefsArr[0];

    let channels = ['web_push', 'email'];

    if (prefs?.quietHoursStart && prefs?.quietHoursEnd) {
      const timezone = missedEvent.timezone || 'Europe/Rome';
      const zonedNow = utcToZonedTime(new Date(), timezone);
      const currentTime = format(zonedNow, 'HH:mm');

      if (isWithinQuietHours(currentTime, prefs.quietHoursStart, prefs.quietHoursEnd)) {
        channels = ['email']; // Only email during quiet hours
      }
    }

    // Don't name the medicine to someone the patient hasn't shared medicines with
    const mayNameMedicine = await caregiverHasConsent(missedEvent.patientId, caregiver.caregiverId, 'view_medications');
    const what = mayNameMedicine ? medName : 'A dose';

    await db.insert(schema.notificationQueue).values({
      id: nanoid(),
      recipientId: caregiver.caregiverId,
      notificationType: 'missed_dose_alert',
      title: `${firstName(patientName)} hasn't taken a dose yet`,
      body: `${what} was due at ${missedEvent.scheduledTime} and hasn't been marked as taken. It might be worth a quick call.`,
      data: JSON.stringify({
        doseEventId: missedEvent.id,
        patientId: missedEvent.patientId,
        alertType: 'missed_dose',
        actionUrl: `/caregiver/alerts?event=${missedEvent.id}`,
      }),
      channels: JSON.stringify(channels),
      priority: 'high',
      scheduledFor: nowIso,
      status: 'pending',
      relatedDoseEvent: missedEvent.id,
      createdAt: nowIso,
    });
  }
}

function firstName(fullName: string): string {
  return fullName.split(' ')[0] || fullName;
}

/** Quiet hours can wrap past midnight (e.g. 22:00 to 07:00). Times are 'HH:mm'. */
export function isWithinQuietHours(current: string, start: string, end: string): boolean {
  if (start === end) return false;
  if (start < end) return current >= start && current < end; // same-day window
  return current >= start || current < end; // overnight window
}
