import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, and, gte, lte } from 'drizzle-orm';
import { format, subDays } from 'date-fns';
import { utcToZonedTime } from 'date-fns-tz';
import { DEFAULT_TIMEZONE } from '@frank-med/shared';
import { requirePatientAccess, isClinician } from '../lib/access.js';

type DoseEventRow = typeof schema.doseEvents.$inferSelect;

/** Score = taken / doses that were due. Waiting and cancelled doses don't count against anyone. */
function scoreEvents(events: DoseEventRow[]) {
  const counted = events.filter((e) => e.status !== 'cancelled');
  const completed = counted.filter((e) => e.status === 'completed').length;
  const missed = counted.filter((e) => e.status === 'missed').length;
  const skipped = counted.filter((e) => e.status === 'skipped').length;
  const pending = counted.filter((e) => e.status === 'pending' || e.status === 'snoozed').length;
  const due = counted.length - pending;
  const score = due > 0 ? Math.round((completed / due) * 100) : 100;
  return { total: counted.length, due, completed, missed, skipped, pending, score };
}

function riskFor(score: number): 'good' | 'warning' | 'danger' {
  if (score >= 90) return 'good';
  if (score >= 70) return 'warning';
  return 'danger';
}

function todayIn(timezone: string | null | undefined) {
  return utcToZonedTime(new Date(), timezone || DEFAULT_TIMEZONE);
}

export default async function analyticsRoutes(fastify: FastifyInstance) {
  // Get adherence score for a patient
  fastify.get<{
    Params: { patientId: string };
    Querystring: { days?: string };
  }>('/patients/:patientId/adherence-score', {
    onRequest: [fastify.authenticate],
  }, async (request, reply) => {
    const { patientId } = request.params;
    const days = parseInt(request.query.days || '7', 10);

    const access = await requirePatientAccess(request.user, patientId, reply, { consent: 'view_adherence' });
    if (!access) return;

    const now = todayIn(access.patient.timezone);
    const startDate = format(subDays(now, days), 'yyyy-MM-dd');
    const endDate = format(now, 'yyyy-MM-dd');

    // Get all dose events for the period
    const events = await db.select()
      .from(schema.doseEvents)
      .where(
        and(
          eq(schema.doseEvents.patientId, patientId),
          gte(schema.doseEvents.scheduledDate, startDate),
          lte(schema.doseEvents.scheduledDate, endDate)
        )
      );

    const { score, total, completed, missed, skipped, pending } = scoreEvents(events);
    const riskLevel = riskFor(score);

    return {
      score,
      riskLevel,
      total,
      completed,
      missed,
      skipped,
      pending,
      period: { startDate, endDate, days },
    };
  });

  // Get adherence trends (daily breakdown)
  fastify.get<{
    Params: { patientId: string };
    Querystring: { days?: string };
  }>('/patients/:patientId/adherence-trends', {
    onRequest: [fastify.authenticate],
  }, async (request, reply) => {
    const { patientId } = request.params;
    const days = parseInt(request.query.days || '30', 10);

    const access = await requirePatientAccess(request.user, patientId, reply, { consent: 'view_adherence' });
    if (!access) return;
    const now = todayIn(access.patient.timezone);

    const trends: Array<{ date: string; score: number; total: number; completed: number }> = [];

    for (let i = days - 1; i >= 0; i--) {
      const date = format(subDays(now, i), 'yyyy-MM-dd');

      const events = await db.select()
        .from(schema.doseEvents)
        .where(
          and(
            eq(schema.doseEvents.patientId, patientId),
            eq(schema.doseEvents.scheduledDate, date)
          )
        );

      const { total, completed, score } = scoreEvents(events);

      trends.push({ date, score, total, completed });
    }

    return { trends };
  });

  // Detect patterns and generate insights
  fastify.get<{
    Params: { patientId: string };
  }>('/patients/:patientId/insights', {
    onRequest: [fastify.authenticate],
  }, async (request, reply) => {
    const { patientId } = request.params;

    const access = await requirePatientAccess(request.user, patientId, reply, { consent: 'view_adherence' });
    if (!access) return;
    // Frank reads these on his own Today screen, so talk to him, not about him
    const toPatient = access.isPatient;
    const now = todayIn(access.patient.timezone);

    // Get last 14 days of events
    const startDate = format(subDays(now, 14), 'yyyy-MM-dd');
    const events = await db.select()
      .from(schema.doseEvents)
      .where(
        and(
          eq(schema.doseEvents.patientId, patientId),
          gte(schema.doseEvents.scheduledDate, startDate)
        )
      );

    const insights: Array<{
      type: string;
      message: string;
      severity: 'info' | 'warning' | 'alert';
      data?: any;
    }> = [];

    // Pattern 1: Time-based misses
    const missedByTime: Record<string, number> = {};
    const totalByTime: Record<string, number> = {};

    for (const event of events) {
      const hour = parseInt(event.scheduledTime.split(':')[0], 10);
      const timeSlot = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';

      totalByTime[timeSlot] = (totalByTime[timeSlot] || 0) + 1;
      if (event.status === 'missed') {
        missedByTime[timeSlot] = (missedByTime[timeSlot] || 0) + 1;
      }
    }

    for (const [timeSlot, missed] of Object.entries(missedByTime)) {
      const total = totalByTime[timeSlot] || 0;
      const missRate = total > 0 ? (missed / total) * 100 : 0;
      if (missRate > 30 && missed >= 3) {
        insights.push({
          type: 'missed_time_pattern',
          message: toPatient
            ? `Your ${timeSlot} doses are the ones that slip most often (${missed} missed in the last two weeks).`
            : `Often misses ${timeSlot} doses (${missed} missed in the last two weeks)`,
          severity: missRate > 50 ? 'alert' : 'warning',
          data: { timeSlot, missed, total, missRate: Math.round(missRate) },
        });
      }
    }

    // Pattern 2: Weekend pattern
    const weekendEvents = events.filter(e => {
      const day = new Date(e.scheduledDate).getDay();
      return day === 0 || day === 6;
    });
    const weekdayEvents = events.filter(e => {
      const day = new Date(e.scheduledDate).getDay();
      return day !== 0 && day !== 6;
    });

    const weekendMissRate = weekendEvents.length > 0
      ? weekendEvents.filter(e => e.status === 'missed').length / weekendEvents.length
      : 0;
    const weekdayMissRate = weekdayEvents.length > 0
      ? weekdayEvents.filter(e => e.status === 'missed').length / weekdayEvents.length
      : 0;

    if (weekendMissRate > weekdayMissRate + 0.2 && weekendEvents.length >= 4) {
      insights.push({
        type: 'weekend_pattern',
        message: toPatient
          ? `Weekends are trickier: ${Math.round(weekendMissRate * 100)}% of weekend doses were missed, compared with ${Math.round(weekdayMissRate * 100)}% on weekdays.`
          : `Weekend adherence is worse than weekdays (${Math.round(weekendMissRate * 100)}% missed vs ${Math.round(weekdayMissRate * 100)}%)`,
        severity: 'warning',
        data: { weekendMissRate: Math.round(weekendMissRate * 100), weekdayMissRate: Math.round(weekdayMissRate * 100) },
      });
    }

    // Pattern 3: Consecutive misses (events must be in time order for this to mean anything)
    const ordered = events
      .filter(e => e.status !== 'cancelled' && e.status !== 'pending' && e.status !== 'snoozed')
      .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));

    let consecutiveMisses = 0;
    let maxConsecutive = 0;

    for (let i = 0; i < ordered.length; i++) {
      if (ordered[i].status === 'missed') {
        consecutiveMisses++;
        maxConsecutive = Math.max(maxConsecutive, consecutiveMisses);
      } else {
        consecutiveMisses = 0;
      }
    }

    if (maxConsecutive >= 3) {
      insights.push({
        type: 'consecutive_misses',
        message: toPatient
          ? `${maxConsecutive} doses in a row were missed recently. If something is getting in the way, tell your doctor or family.`
          : `${maxConsecutive} missed doses in a row`,
        severity: 'alert',
        data: { maxConsecutive },
      });
    }

    // Pattern 4: Improving or declining trend
    const weekAgo = format(subDays(now, 7), 'yyyy-MM-dd');
    const firstWeek = scoreEvents(events.filter(e => e.scheduledDate < weekAgo));
    const secondWeek = scoreEvents(events.filter(e => e.scheduledDate >= weekAgo));

    if (firstWeek.due >= 5 && secondWeek.due >= 5) {
      const firstWeekScore = firstWeek.score / 100;
      const secondWeekScore = secondWeek.score / 100;

      if (secondWeekScore > firstWeekScore + 0.15) {
        insights.push({
          type: 'improving_trend',
          message: toPatient
            ? `Nice work. You took ${Math.round(secondWeekScore * 100)}% of your doses this week, up from ${Math.round(firstWeekScore * 100)}% the week before.`
            : `Improving: ${Math.round(secondWeekScore * 100)}% this week vs ${Math.round(firstWeekScore * 100)}% last week`,
          severity: 'info',
          data: { firstWeekScore: Math.round(firstWeekScore * 100), secondWeekScore: Math.round(secondWeekScore * 100) },
        });
      } else if (secondWeekScore < firstWeekScore - 0.15) {
        insights.push({
          type: 'declining_trend',
          message: toPatient
            ? `This week was harder: ${Math.round(secondWeekScore * 100)}% of doses taken, down from ${Math.round(firstWeekScore * 100)}%.`
            : `Declining: ${Math.round(secondWeekScore * 100)}% this week vs ${Math.round(firstWeekScore * 100)}% last week`,
          severity: 'alert',
          data: { firstWeekScore: Math.round(firstWeekScore * 100), secondWeekScore: Math.round(secondWeekScore * 100) },
        });
      }
    }

    return { insights };
  });

  // Doctor dashboard - all patients overview
  fastify.get('/doctor/dashboard', {
    onRequest: [fastify.authenticate],
  }, async (request, reply) => {
    if (!isClinician(request.user)) {
      return reply.status(403).send({ error: 'Access denied', message: "You don't have access to this." });
    }

    // Get all patients
    const patients = await db.select({
      id: schema.patients.id,
      userId: schema.patients.userId,
      fullName: schema.users.fullName,
      email: schema.users.email,
    })
      .from(schema.patients)
      .innerJoin(schema.users, eq(schema.patients.userId, schema.users.id));

    const startDate = format(subDays(new Date(), 7), 'yyyy-MM-dd');
    const endDate = format(new Date(), 'yyyy-MM-dd');

    const patientStats = await Promise.all(patients.map(async (patient) => {
      const events = await db.select()
        .from(schema.doseEvents)
        .where(
          and(
            eq(schema.doseEvents.patientId, patient.id),
            gte(schema.doseEvents.scheduledDate, startDate),
            lte(schema.doseEvents.scheduledDate, endDate)
          )
        );

      const { total, completed, score } = scoreEvents(events);
      const riskLevel = riskFor(score);

      return {
        ...patient,
        adherenceScore: score,
        riskLevel,
        totalDoses: total,
        completedDoses: completed,
      };
    }));

    // Sort by risk level (danger first)
    patientStats.sort((a, b) => {
      const order = { danger: 0, warning: 1, good: 2 };
      return order[a.riskLevel] - order[b.riskLevel];
    });

    return {
      patients: patientStats,
      summary: {
        total: patients.length,
        atRisk: patientStats.filter(p => p.riskLevel === 'danger').length,
        needsAttention: patientStats.filter(p => p.riskLevel === 'warning').length,
        onTrack: patientStats.filter(p => p.riskLevel === 'good').length,
      },
    };
  });
}
