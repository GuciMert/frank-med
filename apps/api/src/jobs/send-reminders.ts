import { db, schema } from '../db/index.js';
import { eq, and, lte, or } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { subMinutes } from 'date-fns';
import { MAX_REMINDER_COUNT, REMINDER_INTERVAL_MIN } from '@frank-med/shared';

export async function sendReminders() {
  const now = new Date();
  const nowIso = now.toISOString();
  const followupThreshold = subMinutes(now, REMINDER_INTERVAL_MIN).toISOString();

  // Find pending dose events that are due for a reminder
  const dueEvents = await db
    .select({
      id: schema.doseEvents.id,
      patientId: schema.doseEvents.patientId,
      scheduledAt: schema.doseEvents.scheduledAt,
      graceEndsAt: schema.doseEvents.graceEndsAt,
      reminderSentAt: schema.doseEvents.reminderSentAt,
      reminderCount: schema.doseEvents.reminderCount,
      medicationName: schema.medications.name,
      medicationStrength: schema.medications.strength,
      dosage: schema.prescriptions.dosage,
      instructions: schema.prescriptions.instructions,
      patientUserId: schema.patients.userId,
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
        lte(schema.doseEvents.scheduledAt, nowIso)
      )
    );

  for (const event of dueEvents) {
    // Skip if grace period has ended
    if (event.graceEndsAt <= nowIso) continue;

    // Skip if max reminders sent
    if (event.reminderCount >= MAX_REMINDER_COUNT) continue;

    // Skip if reminder was sent recently (unless it's the first reminder)
    if (event.reminderSentAt && event.reminderSentAt > followupThreshold) continue;

    // Check if a reminder notification was recently sent for this event
    const notifications = await db
      .select()
      .from(schema.notificationQueue)
      .where(
        and(
          eq(schema.notificationQueue.relatedDoseEvent, event.id),
          eq(schema.notificationQueue.notificationType, 'dose_reminder'),
          eq(schema.notificationQueue.status, 'sent')
        )
      );
    const recentNotification = notifications.find((n) => n.sentAt && n.sentAt > followupThreshold);

    if (recentNotification) continue;

    // Build notification
    const isFollowup = event.reminderCount > 0;
    const title = isFollowup ? 'Just a reminder: your medicine is still waiting' : 'Time for your medicine';
    const medName = `${event.medicationName || 'Medication'} ${event.medicationStrength || ''}`.trim();
    let body = `${medName}, ${event.dosage}`;
    if (event.instructions) {
      body += `\n${event.instructions}`;
    }

    // Queue notification
    await db.insert(schema.notificationQueue).values({
      id: nanoid(),
      recipientId: event.patientUserId,
      notificationType: 'dose_reminder',
      title,
      body,
      data: JSON.stringify({
        doseEventId: event.id,
        actionUrl: `/today?highlight=${event.id}`,
      }),
      channels: JSON.stringify(['web_push']),
      priority: 'high',
      scheduledFor: nowIso,
      status: 'pending',
      relatedDoseEvent: event.id,
      createdAt: nowIso,
    });

    // Update reminder tracking
    await db.update(schema.doseEvents)
      .set({
        reminderSentAt: nowIso,
        reminderCount: event.reminderCount + 1,
        updatedAt: nowIso,
      })
      .where(eq(schema.doseEvents.id, event.id));
  }
}
