import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, and, desc, gte } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { requirePatientAccess } from '../lib/access.js';

// Common side effects list
export const COMMON_SIDE_EFFECTS = [
  { id: 'none', label: 'None', icon: '✓' },
  { id: 'nausea', label: 'Nausea', icon: '🤢' },
  { id: 'dizziness', label: 'Dizziness', icon: '💫' },
  { id: 'headache', label: 'Headache', icon: '🤕' },
  { id: 'fatigue', label: 'Fatigue', icon: '😴' },
  { id: 'stomach_pain', label: 'Stomach Pain', icon: '🤮' },
  { id: 'drowsiness', label: 'Drowsiness', icon: '😪' },
  { id: 'dry_mouth', label: 'Dry Mouth', icon: '👄' },
  { id: 'other', label: 'Other', icon: '❓' },
];

export default async function sideEffectsRoutes(fastify: FastifyInstance) {
  // Get side effects list (for form options)
  fastify.get('/side-effects/options', async () => {
    return COMMON_SIDE_EFFECTS;
  });

  // Log side effects for a dose event
  fastify.post<{
    Params: { doseEventId: string };
    Body: { effects: string[]; severity?: string; notes?: string };
  }>('/dose-events/:doseEventId/side-effects', {
    onRequest: [fastify.authenticate],
  }, async (request, reply) => {
    const { doseEventId } = request.params;
    const { effects, severity = 'mild', notes } = request.body;

    // Get the dose event
    const doseEvents = await db.select().from(schema.doseEvents).where(eq(schema.doseEvents.id, doseEventId));
    const doseEvent = doseEvents[0];

    if (!doseEvent) {
      return reply.status(404).send({ error: 'Dose event not found', message: "We couldn't find that dose. Please refresh the page." });
    }

    const access = await requirePatientAccess(request.user, doseEvent.patientId, reply);
    if (!access) return;

    if (!Array.isArray(effects) || effects.length === 0) {
      return reply.status(400).send({ error: 'Pick at least one option (or "None")', message: 'Pick at least one option, or "None".' });
    }

    const now = new Date().toISOString();

    // Check if side effect already logged
    const existing = await db.select().from(schema.sideEffects)
      .where(eq(schema.sideEffects.doseEventId, doseEventId));

    if (existing.length > 0) {
      // Update existing
      await db.update(schema.sideEffects)
        .set({
          effects: JSON.stringify(effects),
          severity,
          notes,
        })
        .where(eq(schema.sideEffects.doseEventId, doseEventId));

      return { success: true, updated: true };
    }

    // Create new side effect log
    await db.insert(schema.sideEffects).values({
      id: nanoid(),
      doseEventId,
      patientId: doseEvent.patientId,
      prescriptionId: doseEvent.prescriptionId,
      effects: JSON.stringify(effects),
      severity,
      notes,
      reportedAt: now,
      createdAt: now,
    });

    return { success: true, created: true };
  });

  // Get side effects for a patient (doctor/caregiver view)
  fastify.get<{
    Params: { patientId: string };
    Querystring: { days?: string };
  }>('/patients/:patientId/side-effects', {
    onRequest: [fastify.authenticate],
  }, async (request, reply) => {
    const { patientId } = request.params;
    const days = parseInt(request.query.days || '30', 10);

    const access = await requirePatientAccess(request.user, patientId, reply, { consent: 'view_medications' });
    if (!access) return;

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const sideEffectsData = await db.select({
      id: schema.sideEffects.id,
      effects: schema.sideEffects.effects,
      severity: schema.sideEffects.severity,
      notes: schema.sideEffects.notes,
      reportedAt: schema.sideEffects.reportedAt,
      medicationName: schema.medications.name,
      dosage: schema.prescriptions.dosage,
    })
      .from(schema.sideEffects)
      .innerJoin(schema.prescriptions, eq(schema.sideEffects.prescriptionId, schema.prescriptions.id))
      .leftJoin(schema.medications, eq(schema.prescriptions.medicationId, schema.medications.id))
      .where(and(
        eq(schema.sideEffects.patientId, patientId),
        gte(schema.sideEffects.reportedAt, startDate.toISOString())
      ))
      .orderBy(desc(schema.sideEffects.reportedAt));

    // Parse effects JSON and format response
    const formatted = sideEffectsData.map(se => ({
      ...se,
      effects: JSON.parse(se.effects),
    }));

    // Group by medication for summary
    const byMedication: Record<string, { effects: Record<string, number>; total: number }> = {};
    for (const se of formatted) {
      const medName = se.medicationName || 'Unknown';
      if (!byMedication[medName]) {
        byMedication[medName] = { effects: {}, total: 0 };
      }
      byMedication[medName].total++;
      for (const effect of se.effects) {
        byMedication[medName].effects[effect] = (byMedication[medName].effects[effect] || 0) + 1;
      }
    }

    return {
      sideEffects: formatted,
      summary: byMedication,
    };
  });
}
