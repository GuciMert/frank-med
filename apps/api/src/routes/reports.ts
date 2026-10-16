import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, and } from 'drizzle-orm';
import { format, startOfWeek, endOfWeek, parseISO } from 'date-fns';
import { utcToZonedTime } from 'date-fns-tz';
import { DEFAULT_TIMEZONE } from '@frank-med/shared';
import { requirePatientAccess } from '../lib/access.js';

type Log = typeof schema.adherenceLogs.$inferSelect;

/**
 * Adherence is measured against doses that were actually due.
 * Doses still waiting (pending/snoozed) and doses the doctor cancelled
 * are left out, otherwise every morning would look like a bad day.
 */
function adherenceStats(events: Array<{ id: string; status: string }>, logMap: Record<string, Log>) {
  const relevant = events.filter((e) => e.status !== 'cancelled');
  const taken = relevant.filter((e) => logMap[e.id]?.status === 'taken').length;
  const takenLate = relevant.filter((e) => logMap[e.id]?.status === 'taken_late').length;
  const missed = relevant.filter((e) => e.status === 'missed').length;
  const skipped = relevant.filter((e) => e.status === 'skipped').length;
  const pending = relevant.filter((e) => e.status === 'pending' || e.status === 'snoozed').length;
  const due = relevant.length - pending;
  const adherenceRate = due > 0 ? Math.round(((taken + takenLate) / due) * 100) : 100;
  return { total: relevant.length, due, taken, takenLate, missed, skipped, pending, adherenceRate };
}


export async function reportRoutes(fastify: FastifyInstance) {
  async function checkAccess(user: any, patientId: string, reply: FastifyReply) {
    const access = await requirePatientAccess(user, patientId, reply, { caregiverNeedsReports: true, consent: 'view_adherence' });
    return access ? access.patient : null;
  }

  // Daily adherence summary
  fastify.get('/patient/:patientId/daily', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{
    Params: { patientId: string };
    Querystring: { date?: string };
  }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { patientId } = request.params;
    const { date } = request.query;

    const patient = await checkAccess(user, patientId, reply);
    if (!patient) return;

    const timezone = patient.timezone || DEFAULT_TIMEZONE;
    const targetDate = date || format(utcToZonedTime(new Date(), timezone), 'yyyy-MM-dd');

    // Get all dose events for the day
    const events = await db
      .select({
        id: schema.doseEvents.id,
        status: schema.doseEvents.status,
        scheduledTime: schema.doseEvents.scheduledTime,
        medicationName: schema.medications.name,
        dosage: schema.prescriptions.dosage,
      })
      .from(schema.doseEvents)
      .innerJoin(schema.prescriptions, eq(schema.doseEvents.prescriptionId, schema.prescriptions.id))
      .leftJoin(schema.medications, eq(schema.prescriptions.medicationId, schema.medications.id))
      .where(
        and(
          eq(schema.doseEvents.patientId, patientId),
          eq(schema.doseEvents.scheduledDate, targetDate)
        )
      );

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

    const { total, taken, takenLate, missed, skipped, pending, adherenceRate } = adherenceStats(events, logMap);

    return {
      date: targetDate,
      total,
      taken,
      takenLate,
      missed,
      skipped,
      pending,
      adherenceRate,
      events: events.map((e) => ({
        ...e,
        adherenceStatus: logMap[e.id]?.status || null,
        confirmedAt: logMap[e.id]?.confirmedAt || null,
      })),
    };
  });

  // Weekly adherence report
  fastify.get('/patient/:patientId/weekly', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{
    Params: { patientId: string };
    Querystring: { weekOf?: string; startDate?: string; endDate?: string };
  }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { patientId } = request.params;
    const { weekOf, startDate, endDate } = request.query;

    const patient = await checkAccess(user, patientId, reply);
    if (!patient) return;

    const timezone = patient.timezone || DEFAULT_TIMEZONE;
    // "Today" is the patient's today, not the server's
    const baseDate = weekOf ? parseISO(weekOf) : utcToZonedTime(new Date(), timezone);
    // An explicit range (used by the month calendar) overrides the week
    const weekStart = startDate || format(startOfWeek(baseDate, { weekStartsOn: 1 }), 'yyyy-MM-dd');
    const weekEnd = endDate || format(endOfWeek(baseDate, { weekStartsOn: 1 }), 'yyyy-MM-dd');

    // Get all dose events for the week
    const allEvents = await db
      .select({
        id: schema.doseEvents.id,
        status: schema.doseEvents.status,
        scheduledDate: schema.doseEvents.scheduledDate,
        medicationId: schema.prescriptions.medicationId,
        medicationName: schema.medications.name,
      })
      .from(schema.doseEvents)
      .innerJoin(schema.prescriptions, eq(schema.doseEvents.prescriptionId, schema.prescriptions.id))
      .leftJoin(schema.medications, eq(schema.prescriptions.medicationId, schema.medications.id))
      .where(eq(schema.doseEvents.patientId, patientId));
    const events = allEvents.filter((e) => e.scheduledDate >= weekStart && e.scheduledDate <= weekEnd);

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

    const { total, due, taken, takenLate, missed, skipped, pending, adherenceRate } = adherenceStats(events, logMap);

    // Group by medication
    const byMedication: Record<string, { name: string; total: number; due: number; taken: number; missed: number }> = {};
    for (const event of events) {
      if (event.status === 'cancelled') continue;
      const medKey = event.medicationId || 'unknown';
      const medName = event.medicationName || 'Unknown';

      if (!byMedication[medKey]) {
        byMedication[medKey] = { name: medName, total: 0, due: 0, taken: 0, missed: 0 };
      }

      byMedication[medKey].total++;
      if (event.status !== 'pending' && event.status !== 'snoozed') byMedication[medKey].due++;

      const log = logMap[event.id];
      if (log) {
        if (log.status === 'taken' || log.status === 'taken_late') {
          byMedication[medKey].taken++;
        } else if (log.status === 'missed') {
          byMedication[medKey].missed++;
        }
      }
    }

    // Group by day
    const byDay: Record<string, { total: number; due: number; taken: number; missed: number }> = {};
    for (const event of events) {
      if (event.status === 'cancelled') continue;
      if (!byDay[event.scheduledDate]) {
        byDay[event.scheduledDate] = { total: 0, due: 0, taken: 0, missed: 0 };
      }

      byDay[event.scheduledDate].total++;
      if (event.status !== 'pending' && event.status !== 'snoozed') byDay[event.scheduledDate].due++;

      const log = logMap[event.id];
      if (log) {
        if (log.status === 'taken' || log.status === 'taken_late') {
          byDay[event.scheduledDate].taken++;
        } else if (log.status === 'missed') {
          byDay[event.scheduledDate].missed++;
        }
      }
    }

    return {
      period: 'weekly',
      startDate: weekStart,
      endDate: weekEnd,
      total,
      due,
      pending,
      taken,
      takenLate,
      missed,
      skipped,
      adherenceRate,
      byMedication: Object.values(byMedication).map((m) => ({
        ...m,
        adherenceRate: m.due > 0 ? Math.round((m.taken / m.due) * 100) : 100,
      })),
      byDay: Object.entries(byDay).map(([date, stats]) => ({
        date,
        ...stats,
        adherenceRate: stats.due > 0 ? Math.round((stats.taken / stats.due) * 100) : 100,
      })).sort((a, b) => a.date.localeCompare(b.date)),
    };
  });

  // Export report (CSV)
  fastify.get('/patient/:patientId/export', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{
    Params: { patientId: string };
    Querystring: { startDate: string; endDate: string; format?: string };
  }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { patientId } = request.params;
    const { startDate, endDate, format: exportFormat = 'csv' } = request.query;

    if (!startDate || !endDate) {
      return reply.status(400).send({ error: 'startDate and endDate are required (YYYY-MM-DD)', message: 'Please choose a start and end date.' });
    }

    const patient = await checkAccess(user, patientId, reply);
    if (!patient) return;

    // Get patient user info
    const patientUserResults = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, patient.userId));
    const patientUser = patientUserResults[0];

    // Get all dose events in range
    const allEvents = await db
      .select({
        id: schema.doseEvents.id,
        scheduledDate: schema.doseEvents.scheduledDate,
        scheduledTime: schema.doseEvents.scheduledTime,
        status: schema.doseEvents.status,
        medicationName: schema.medications.name,
        medicationStrength: schema.medications.strength,
        dosage: schema.prescriptions.dosage,
      })
      .from(schema.doseEvents)
      .innerJoin(schema.prescriptions, eq(schema.doseEvents.prescriptionId, schema.prescriptions.id))
      .leftJoin(schema.medications, eq(schema.prescriptions.medicationId, schema.medications.id))
      .where(eq(schema.doseEvents.patientId, patientId));
    const events = allEvents.filter((e) => e.scheduledDate >= startDate && e.scheduledDate <= endDate);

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

    if (exportFormat === 'csv') {
      // Generate proper CSV with separate columns
      const headers = ['Date', 'Time', 'Medication', 'Dosage', 'Status', 'Confirmed At', 'Notes'];
      const rows = events.map((e) => {
        const log = logMap[e.id];
        return [
          e.scheduledDate,
          e.scheduledTime,
          `${e.medicationName || 'Unknown'} ${e.medicationStrength || ''}`.trim(),
          e.dosage,
          log?.status || e.status,
          log?.confirmedAt || '',
          log?.notes || '',
        ];
      });

      // Calculate summary stats
      const stats = adherenceStats(events, logMap);
      const total = stats.total;
      const taken = stats.taken + stats.takenLate;
      const missed = stats.missed;
      const adherenceRate = stats.adherenceRate;

      const csv = [
        // Header section
        'MEDICATION ADHERENCE REPORT',
        '',
        'Patient Name,' + (patientUser?.fullName || 'Patient'),
        'Report Period,' + startDate + ' to ' + endDate,
        'Generated On,' + new Date().toISOString().split('T')[0],
        '',
        'SUMMARY',
        'Total Doses,' + total,
        'Taken,' + taken,
        'Missed,' + missed,
        'Skipped,' + stats.skipped,
        'Adherence Rate,' + adherenceRate + '%',
        '',
        'DETAILED LOG',
        headers.join(','),
        ...rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')),
      ].join('\r\n');

      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename="adherence-report-${startDate}-${endDate}.csv"`);
      return csv;
    }

    // Return JSON by default
    return {
      patient: patientUser?.fullName,
      startDate,
      endDate,
      events: events.map((e) => ({
        ...e,
        adherenceStatus: logMap[e.id]?.status || null,
        confirmedAt: logMap[e.id]?.confirmedAt || null,
        notes: logMap[e.id]?.notes || null,
      })),
    };
  });
}
