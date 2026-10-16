import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, and, ne } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { format } from 'date-fns';
import { utcToZonedTime } from 'date-fns-tz';
import { confirmDoseSchema, snoozeDoseSchema, DEFAULT_TIMEZONE, MAX_REMINDER_COUNT, REMINDER_INTERVAL_MIN } from '@frank-med/shared';
import { requirePatientAccess } from '../lib/access.js';

// How early a dose may be marked as taken, and for how long a dose the
// system marked "missed" can still be corrected by the patient.
const EARLIEST_CONFIRM_MIN = 120;
const LATE_CORRECTION_HOURS = 24;

export async function doseEventRoutes(fastify: FastifyInstance) {
  // Get today's dose events for a patient
  fastify.get('/patient/:patientId/today', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Params: { patientId: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { patientId } = request.params;

    const access = await requirePatientAccess(user, patientId, reply, { consent: 'view_adherence' });
    if (!access) return;
    const { patient } = access;

    const timezone = patient.timezone || DEFAULT_TIMEZONE;
    const now = new Date();
    const zonedNow = utcToZonedTime(now, timezone);
    const today = format(zonedNow, 'yyyy-MM-dd');

    // Get today's dose events with medication details
    const events = await db
      .select({
        id: schema.doseEvents.id,
        scheduledDate: schema.doseEvents.scheduledDate,
        scheduledTime: schema.doseEvents.scheduledTime,
        scheduledAt: schema.doseEvents.scheduledAt,
        gracePeriodMin: schema.doseEvents.gracePeriodMin,
        graceEndsAt: schema.doseEvents.graceEndsAt,
        status: schema.doseEvents.status,
        reminderSentAt: schema.doseEvents.reminderSentAt,
        medicationName: schema.medications.name,
        medicationStrength: schema.medications.strength,
        medicationForm: schema.medications.form,
        dosage: schema.prescriptions.dosage,
        instructions: schema.prescriptions.instructions,
      })
      .from(schema.doseEvents)
      .innerJoin(schema.prescriptions, eq(schema.doseEvents.prescriptionId, schema.prescriptions.id))
      .leftJoin(schema.medications, eq(schema.prescriptions.medicationId, schema.medications.id))
      .where(
        and(
          eq(schema.doseEvents.patientId, patientId),
          eq(schema.doseEvents.scheduledDate, today),
          ne(schema.doseEvents.status, 'cancelled')
        )
      )
      .orderBy(schema.doseEvents.scheduledTime);

    // Get adherence logs for these events
    const eventIds = events.map((e) => e.id);
    const allLogs = eventIds.length > 0
      ? await db
          .select()
          .from(schema.adherenceLogs)
          .where(
            eq(schema.adherenceLogs.patientId, patientId)
          )
      : [];
    const logs = allLogs.filter((l) => eventIds.includes(l.doseEventId));

    const logMap = Object.fromEntries(logs.map((l) => [l.doseEventId, l]));

    // Format response
    const formattedEvents = events.map((e) => {
      const log = logMap[e.id];
      return {
        id: e.id,
        medication: {
          name: e.medicationName || 'Unknown',
          strength: e.medicationStrength,
          form: e.medicationForm,
        },
        dosage: e.dosage,
        instructions: e.instructions,
        scheduledTime: e.scheduledTime,
        scheduledAt: e.scheduledAt,
        gracePeriodMin: e.gracePeriodMin,
        status: e.status,
        confirmedAt: log?.confirmedAt || null,
        adherenceStatus: log?.status || null,
      };
    });

    // Calculate summary
    const summary = {
      total: events.length,
      completed: events.filter((e) => e.status === 'completed').length,
      skipped: events.filter((e) => e.status === 'skipped').length,
      pending: events.filter((e) => e.status === 'pending' || e.status === 'snoozed').length,
      missed: events.filter((e) => e.status === 'missed').length,
    };

    return {
      date: today,
      timezone,
      events: formattedEvents,
      summary,
    };
  });

  // Get dose events for a date range
  fastify.get('/patient/:patientId', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{
    Params: { patientId: string };
    Querystring: { startDate?: string; endDate?: string; status?: string };
  }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { patientId } = request.params;
    const { startDate, endDate, status } = request.query;

    const access = await requirePatientAccess(user, patientId, reply, { consent: 'view_adherence' });
    if (!access) return;

    // Build query
    let events = await db
      .select({
        id: schema.doseEvents.id,
        scheduledDate: schema.doseEvents.scheduledDate,
        scheduledTime: schema.doseEvents.scheduledTime,
        scheduledAt: schema.doseEvents.scheduledAt,
        status: schema.doseEvents.status,
        medicationName: schema.medications.name,
        medicationStrength: schema.medications.strength,
        dosage: schema.prescriptions.dosage,
      })
      .from(schema.doseEvents)
      .innerJoin(schema.prescriptions, eq(schema.doseEvents.prescriptionId, schema.prescriptions.id))
      .leftJoin(schema.medications, eq(schema.prescriptions.medicationId, schema.medications.id))
      .where(eq(schema.doseEvents.patientId, patientId))
      .orderBy(schema.doseEvents.scheduledAt);

    // Filter by date range
    if (startDate) {
      events = events.filter((e) => e.scheduledDate >= startDate);
    }
    if (endDate) {
      events = events.filter((e) => e.scheduledDate <= endDate);
    }
    if (status) {
      events = events.filter((e) => e.status === status);
    }

    return events;
  });

  // Confirm dose taken
  fastify.post('/:id/confirm', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { id } = request.params;
    const body = confirmDoseSchema.parse(request.body);

    const eventResults = await db
      .select()
      .from(schema.doseEvents)
      .where(eq(schema.doseEvents.id, id));
    const event = eventResults[0];

    if (!event) {
      return reply.status(404).send({ error: 'Not found', message: "We couldn't find that dose. Please refresh the page." });
    }

    // Check if user is the patient
    const patientResults = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, event.patientId));
    const patient = patientResults[0];

    if (!patient || patient.userId !== user.id) {
      return reply.status(403).send({ error: 'Forbidden', message: 'Only the patient can mark this dose.' });
    }

    if (event.status === 'cancelled') {
      return reply.status(400).send({ error: 'Cancelled', message: 'Your doctor has changed or stopped this medicine, so there is nothing to do here.' });
    }

    const [existingLog] = await db
      .select()
      .from(schema.adherenceLogs)
      .where(eq(schema.adherenceLogs.doseEventId, id));

    // A log written by the patient is final. A log the system wrote when the
    // grace period ran out ("missed") can still be corrected: people often take
    // the pill and forget to tap the button.
    if (existingLog && !existingLog.autoMarked) {
      return reply.status(400).send({ error: 'Already logged', message: "You've already answered for this dose. Nothing more to do." });
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const graceEndsAt = new Date(event.graceEndsAt);
    const scheduledAt = new Date(event.scheduledAt);

    // Tapping "I took it" on the evening card in the morning is an easy
    // mistake, and it would silence the evening reminder (double-dose risk).
    if (body.status === 'taken' && now.getTime() < scheduledAt.getTime() - EARLIEST_CONFIRM_MIN * 60 * 1000) {
      return reply.status(400).send({
        error: 'Too early',
        message: `This dose isn't due until ${event.scheduledTime}. You can mark it from ${EARLIEST_CONFIRM_MIN / 60} hours before.`,
      });
    }

    // A dose the system marked as missed can be corrected for a day
    // ("I took it, I just forgot to tap"), but not weeks later.
    if (existingLog && now.getTime() > graceEndsAt.getTime() + LATE_CORRECTION_HOURS * 3600 * 1000) {
      return reply.status(400).send({
        error: 'Too late to change',
        message: 'This dose is too old to change now. If something is wrong in your history, please tell your doctor.',
      });
    }

    let adherenceStatus: 'taken' | 'taken_late' | 'skipped';
    if (body.status === 'skipped') {
      adherenceStatus = 'skipped';
    } else if (now > graceEndsAt || existingLog) {
      adherenceStatus = 'taken_late';
    } else {
      adherenceStatus = 'taken';
    }

    if (existingLog) {
      await db.update(schema.adherenceLogs)
        .set({
          status: adherenceStatus,
          confirmedAt: nowIso,
          confirmedBy: user.id,
          autoMarked: false,
          skipReason: body.skipReason,
          notes: body.notes,
        })
        .where(eq(schema.adherenceLogs.id, existingLog.id));
    } else {
      await db.insert(schema.adherenceLogs).values({
        id: nanoid(),
        doseEventId: id,
        patientId: event.patientId,
        status: adherenceStatus,
        confirmedAt: nowIso,
        confirmedBy: user.id,
        autoMarked: false,
        skipReason: body.skipReason,
        notes: body.notes,
        createdAt: nowIso,
      });
    }

    // Skipped doses get their own status so they don't count as "taken"
    // in progress bars and adherence scores.
    const newStatus = body.status === 'skipped' ? 'skipped' : 'completed';
    await db.update(schema.doseEvents)
      .set({ status: newStatus, updatedAt: nowIso })
      .where(eq(schema.doseEvents.id, id));

    return {
      success: true,
      adherenceLog: {
        doseEventId: id,
        status: adherenceStatus,
        confirmedAt: nowIso,
      },
    };
  });

  // Snooze dose
  fastify.post('/:id/snooze', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { id } = request.params;
    const body = snoozeDoseSchema.parse(request.body);

    const eventResults = await db
      .select()
      .from(schema.doseEvents)
      .where(eq(schema.doseEvents.id, id));
    const event = eventResults[0];

    if (!event) {
      return reply.status(404).send({ error: 'Not found', message: "We couldn't find that dose. Please refresh the page." });
    }

    // Check if user is the patient
    const patientResults = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, event.patientId));
    const patient = patientResults[0];

    if (!patient || patient.userId !== user.id) {
      return reply.status(403).send({ error: 'Forbidden', message: 'Only the patient can snooze this dose.' });
    }

    if (event.status !== 'pending' && event.status !== 'snoozed') {
      return reply.status(400).send({ error: 'Cannot snooze', message: "This dose can't be snoozed any more." });
    }

    const now = new Date();
    // Snoozing a dose that isn't due yet would pull its "missed" deadline forward
    if (new Date(event.scheduledAt) > now) {
      return reply.status(400).send({ error: 'Not due yet', message: `This dose isn't due until ${event.scheduledTime}, so there's nothing to snooze yet.` });
    }

    const nowIso = now.toISOString();
    const snoozeEnds = new Date(now.getTime() + body.minutes * 60 * 1000);
    // Leave a little time after the snooze reminder before the dose counts as missed
    const newGraceEnds = new Date(snoozeEnds.getTime() + REMINDER_INTERVAL_MIN * 60 * 1000);
    // Backdate the "last reminder" so the reminder job fires exactly when the snooze ends
    const reminderSentAt = new Date(snoozeEnds.getTime() - REMINDER_INTERVAL_MIN * 60 * 1000);

    // Update dose event
    await db.update(schema.doseEvents)
      .set({
        status: 'snoozed',
        graceEndsAt: newGraceEnds.toISOString(),
        reminderSentAt: reminderSentAt.toISOString(),
        reminderCount: MAX_REMINDER_COUNT - 1, // one more nudge after the snooze
        updatedAt: nowIso,
      })
      .where(eq(schema.doseEvents.id, id));

    return {
      success: true,
      message: `OK, we'll remind you again in ${body.minutes} minutes`,
      newGraceEndsAt: newGraceEnds.toISOString(),
    };
  });
}
