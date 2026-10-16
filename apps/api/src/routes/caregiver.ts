import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, and, desc, ne } from 'drizzle-orm';
import { format } from 'date-fns';
import { utcToZonedTime } from 'date-fns-tz';
import { DEFAULT_TIMEZONE } from '@frank-med/shared';
import { caregiverHasConsent } from '../lib/access.js';

export async function caregiverRoutes(fastify: FastifyInstance) {
  // Get linked patients for caregiver
  fastify.get('/patients', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;

    if (!user.roles.includes('caregiver')) {
      return reply.status(403).send({ error: 'Access denied', message: "You don't have access to this." });
    }

    const links = await db
      .select({
        linkId: schema.caregiverLinks.id,
        patientId: schema.caregiverLinks.patientId,
        relationship: schema.caregiverLinks.relationship,
        isPrimary: schema.caregiverLinks.isPrimary,
        canViewReports: schema.caregiverLinks.canViewReports,
        receiveAlerts: schema.caregiverLinks.receiveAlerts,
        patientName: schema.users.fullName,
        patientEmail: schema.users.email,
        patientPhone: schema.users.phone,
      })
      .from(schema.caregiverLinks)
      .innerJoin(schema.patients, eq(schema.caregiverLinks.patientId, schema.patients.id))
      .innerJoin(schema.users, eq(schema.patients.userId, schema.users.id))
      .where(eq(schema.caregiverLinks.caregiverId, user.id));

    return links;
  });

  // Get alerts for caregiver
  fastify.get('/alerts', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Querystring: { status?: string; limit?: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { status, limit = '50' } = request.query;

    if (!user.roles.includes('caregiver')) {
      return reply.status(403).send({ error: 'Access denied', message: "You don't have access to this." });
    }

    // Get caregiver's linked patients
    const links = await db
      .select({ patientId: schema.caregiverLinks.patientId })
      .from(schema.caregiverLinks)
      .where(
        and(
          eq(schema.caregiverLinks.caregiverId, user.id),
          eq(schema.caregiverLinks.receiveAlerts, true)
        )
      );

    const patientIds = links.map((l) => l.patientId);

    if (patientIds.length === 0) {
      return [];
    }

    // Get notifications sent to this caregiver
    const alerts = await db
      .select({
        id: schema.notificationQueue.id,
        type: schema.notificationQueue.notificationType,
        title: schema.notificationQueue.title,
        body: schema.notificationQueue.body,
        data: schema.notificationQueue.data,
        status: schema.notificationQueue.status,
        sentAt: schema.notificationQueue.sentAt,
        createdAt: schema.notificationQueue.createdAt,
        doseEventId: schema.notificationQueue.relatedDoseEvent,
      })
      .from(schema.notificationQueue)
      .where(
        and(
          eq(schema.notificationQueue.recipientId, user.id),
          eq(schema.notificationQueue.notificationType, 'missed_dose_alert')
        )
      )
      .orderBy(desc(schema.notificationQueue.createdAt))
      .limit(parseInt(limit));

    // Enrich with patient and medication info
    const enrichedAlerts = await Promise.all(alerts.map(async (alert) => {
      const data = alert.data ? JSON.parse(alert.data) : {};

      // Get dose event details if available
      let doseEvent = null;
      if (alert.doseEventId) {
        const eventResults = await db
          .select({
            scheduledDate: schema.doseEvents.scheduledDate,
            scheduledTime: schema.doseEvents.scheduledTime,
            patientId: schema.doseEvents.patientId,
            status: schema.doseEvents.status,
            medicationName: schema.medications.name,
            medicationStrength: schema.medications.strength,
            dosage: schema.prescriptions.dosage,
          })
          .from(schema.doseEvents)
          .innerJoin(schema.prescriptions, eq(schema.doseEvents.prescriptionId, schema.prescriptions.id))
          .leftJoin(schema.medications, eq(schema.prescriptions.medicationId, schema.medications.id))
          .where(eq(schema.doseEvents.id, alert.doseEventId));
        const event = eventResults[0];

        if (event) {
          // Get patient name
          const patientResults = await db
            .select({ fullName: schema.users.fullName })
            .from(schema.patients)
            .innerJoin(schema.users, eq(schema.patients.userId, schema.users.id))
            .where(eq(schema.patients.id, event.patientId));
          const patient = patientResults[0];

          doseEvent = {
            ...event,
            patientName: patient?.fullName,
          };
        }
      }

      return {
        id: alert.id,
        type: alert.type,
        title: alert.title,
        body: alert.body,
        status: alert.status,
        sentAt: alert.sentAt,
        createdAt: alert.createdAt,
        doseEvent,
        acknowledged: data.acknowledged || false,
        acknowledgedAt: data.acknowledgedAt || null,
      };
    }));

    return enrichedAlerts;
  });

  // Acknowledge alert
  fastify.post('/alerts/:id/acknowledge', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Params: { id: string }; Body: { notes?: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { id } = request.params;
    const { notes } = request.body as { notes?: string };

    if (!user.roles.includes('caregiver')) {
      return reply.status(403).send({ error: 'Access denied', message: "You don't have access to this." });
    }

    const alertResults = await db
      .select()
      .from(schema.notificationQueue)
      .where(
        and(
          eq(schema.notificationQueue.id, id),
          eq(schema.notificationQueue.recipientId, user.id)
        )
      );
    const alert = alertResults[0];

    if (!alert) {
      return reply.status(404).send({ error: 'Alert not found', message: "We couldn't find that alert. It may already be cleared." });
    }

    const now = new Date().toISOString();
    const existingData = alert.data ? JSON.parse(alert.data) : {};
    const newData = {
      ...existingData,
      acknowledged: true,
      acknowledgedAt: now,
      acknowledgedBy: user.id,
      acknowledgeNotes: notes,
    };

    await db.update(schema.notificationQueue)
      .set({ data: JSON.stringify(newData) })
      .where(eq(schema.notificationQueue.id, id));

    return { success: true, message: 'Alert acknowledged' };
  });

  // Get patient's today status (quick view for caregiver)
  fastify.get('/patients/:patientId/today', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Params: { patientId: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { patientId } = request.params;

    // Verify caregiver has access
    const linkResults = await db
      .select()
      .from(schema.caregiverLinks)
      .where(
        and(
          eq(schema.caregiverLinks.caregiverId, user.id),
          eq(schema.caregiverLinks.patientId, patientId)
        )
      );
    const link = linkResults[0];

    if (!link) {
      return reply.status(403).send({ error: 'Access denied', message: "You don't have access to this." });
    }

    if (!(await caregiverHasConsent(patientId, user.id, 'view_adherence'))) {
      return reply.status(403).send({ error: 'The patient has chosen not to share this with you', message: "They've chosen not to share this with you." });
    }

    const patientResults = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, patientId));
    const patient = patientResults[0];

    if (!patient) {
      return reply.status(404).send({ error: 'Patient not found', message: "We couldn't find that patient." });
    }

    const timezone = patient.timezone || DEFAULT_TIMEZONE;
    const today = format(utcToZonedTime(new Date(), timezone), 'yyyy-MM-dd');

    // Get today's events
    const events = await db
      .select({
        id: schema.doseEvents.id,
        scheduledTime: schema.doseEvents.scheduledTime,
        status: schema.doseEvents.status,
        medicationName: schema.medications.name,
        dosage: schema.prescriptions.dosage,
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

    // Get adherence logs
    const eventIds = events.map((e) => e.id);
    const allLogs = eventIds.length > 0
      ? await db
          .select()
          .from(schema.adherenceLogs)
          .where(eq(schema.adherenceLogs.patientId, patientId))
      : [];
    const logs = allLogs.filter((l) => eventIds.includes(l.doseEventId));

    const logMap = Object.fromEntries(logs.map((l) => [l.doseEventId, l]));

    // Get patient name
    const patientUserResults = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, patient.userId));
    const patientUser = patientUserResults[0];

    return {
      patient: {
        id: patientId,
        name: patientUser?.fullName,
      },
      date: today,
      events: events.map((e) => ({
        id: e.id,
        time: e.scheduledTime,
        medication: e.medicationName,
        dosage: e.dosage,
        status: e.status,
        adherenceStatus: logMap[e.id]?.status || null,
        confirmedAt: logMap[e.id]?.confirmedAt || null,
      })),
      summary: {
        total: events.length,
        completed: events.filter((e) => e.status === 'completed').length,
        skipped: events.filter((e) => e.status === 'skipped').length,
        missed: events.filter((e) => e.status === 'missed').length,
        pending: events.filter((e) => e.status === 'pending' || e.status === 'snoozed').length,
      },
    };
  });
}
