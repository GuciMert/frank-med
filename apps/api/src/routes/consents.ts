import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, and } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { CONSENT_DEFAULTS, type ConsentType } from '../lib/access.js';

// `granted` must be a real boolean: the string "false" used to be stored as "yes".
const consentChangeSchema = z.object({ consentType: z.string(), granted: z.boolean() });
const bulkConsentSchema = z.object({ consents: z.array(consentChangeSchema) });

const CONSENT_TYPES: Array<{ id: ConsentType; label: string; description: string }> = [
  { id: 'view_medications', label: 'My medicines', description: 'Which medicines I take and when' },
  { id: 'view_adherence', label: 'Whether I took them', description: 'My daily check-ins and history' },
  { id: 'view_vitals', label: 'My health readings', description: 'Blood pressure, sugar, weight and similar' },
  { id: 'receive_alerts', label: 'Missed-dose alerts', description: 'A message if I miss a dose' },
  { id: 'manage_prescriptions', label: 'Help with prescriptions', description: 'Ask my doctor about changes for me (not used yet)' },
];

export async function consentRoutes(fastify: FastifyInstance) {
  // Get consent types
  fastify.get('/types', async () => {
    return CONSENT_TYPES;
  });

  // Get consents for a patient's caregiver
  fastify.get('/patient/:patientId/caregiver/:caregiverId', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{
    Params: { patientId: string; caregiverId: string };
  }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { patientId, caregiverId } = request.params;

    // Check access - must be patient, doctor, or the caregiver themselves
    const patientResults = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, patientId));
    const patient = patientResults[0];

    if (!patient) {
      return reply.status(404).send({ error: 'Patient not found', message: "We couldn't find that patient." });
    }

    const isDoctor = user.roles.includes('doctor') || user.roles.includes('pharmacist');
    const isPatient = patient.userId === user.id;
    const isCaregiver = user.id === caregiverId;

    if (!isDoctor && !isPatient && !isCaregiver) {
      return reply.status(403).send({ error: 'Access denied', message: "You don't have access to this." });
    }

    // Get existing consents
    const consents = await db
      .select()
      .from(schema.caregiverConsents)
      .where(
        and(
          eq(schema.caregiverConsents.patientId, patientId),
          eq(schema.caregiverConsents.caregiverId, caregiverId)
        )
      );

    // Map to consent types with status
    const consentMap = Object.fromEntries(
      consents.map(c => [c.consentType, c])
    );

    return CONSENT_TYPES.map(type => ({
      ...type,
      granted: consentMap[type.id] ? consentMap[type.id].granted : CONSENT_DEFAULTS[type.id],
      grantedAt: consentMap[type.id]?.grantedAt || null,
      revokedAt: consentMap[type.id]?.revokedAt || null,
    }));
  });

  // Get all consents for a patient (for patient to manage)
  fastify.get('/patient/:patientId', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{
    Params: { patientId: string };
  }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { patientId } = request.params;

    // Check access - must be patient or doctor
    const patientResults = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, patientId));
    const patient = patientResults[0];

    if (!patient) {
      return reply.status(404).send({ error: 'Patient not found', message: "We couldn't find that patient." });
    }

    const isDoctor = user.roles.includes('doctor') || user.roles.includes('pharmacist');
    const isPatient = patient.userId === user.id;

    if (!isDoctor && !isPatient) {
      return reply.status(403).send({ error: 'Access denied', message: "You don't have access to this." });
    }

    // Get all caregivers with their consents
    const caregiverLinks = await db
      .select({
        linkId: schema.caregiverLinks.id,
        caregiverId: schema.caregiverLinks.caregiverId,
        relationship: schema.caregiverLinks.relationship,
        isPrimary: schema.caregiverLinks.isPrimary,
        fullName: schema.users.fullName,
        email: schema.users.email,
        phone: schema.users.phone,
      })
      .from(schema.caregiverLinks)
      .innerJoin(schema.users, eq(schema.caregiverLinks.caregiverId, schema.users.id))
      .where(eq(schema.caregiverLinks.patientId, patientId));

    // Get all consents
    const allConsents = await db
      .select()
      .from(schema.caregiverConsents)
      .where(eq(schema.caregiverConsents.patientId, patientId));

    // Group consents by caregiver
    const consentsByCaregiver: Record<string, Record<string, any>> = {};
    for (const consent of allConsents) {
      if (!consentsByCaregiver[consent.caregiverId]) {
        consentsByCaregiver[consent.caregiverId] = {};
      }
      consentsByCaregiver[consent.caregiverId][consent.consentType] = consent;
    }

    // Build response
    return caregiverLinks.map(caregiver => ({
      ...caregiver,
      consents: CONSENT_TYPES.map(type => ({
        ...type,
        granted: consentsByCaregiver[caregiver.caregiverId]?.[type.id]
          ? consentsByCaregiver[caregiver.caregiverId][type.id].granted
          : CONSENT_DEFAULTS[type.id],
        grantedAt: consentsByCaregiver[caregiver.caregiverId]?.[type.id]?.grantedAt || null,
      })),
    }));
  });

  // Update consent (patient grants/revokes access)
  fastify.put('/patient/:patientId/caregiver/:caregiverId', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{
    Params: { patientId: string; caregiverId: string };
    Body: { consentType: string; granted: boolean };
  }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { patientId, caregiverId } = request.params;
    const { consentType, granted } = consentChangeSchema.parse(request.body);

    // Validate consent type
    if (!CONSENT_TYPES.some(t => t.id === consentType)) {
      return reply.status(400).send({ error: 'Invalid consent type', message: "That sharing option isn't one we know." });
    }

    // Check access - only patient can manage their consents
    const patientResults = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, patientId));
    const patient = patientResults[0];

    if (!patient) {
      return reply.status(404).send({ error: 'Patient not found', message: "We couldn't find that patient." });
    }

    // What family can see is the patient's own decision, not the doctor's
    if (patient.userId !== user.id) {
      return reply.status(403).send({ error: 'Forbidden', message: 'Only the patient can change who sees their information.' });
    }

    // Check caregiver link exists
    const linkResults = await db
      .select()
      .from(schema.caregiverLinks)
      .where(
        and(
          eq(schema.caregiverLinks.patientId, patientId),
          eq(schema.caregiverLinks.caregiverId, caregiverId)
        )
      );

    if (linkResults.length === 0) {
      return reply.status(404).send({ error: 'Caregiver link not found', message: "That person isn't linked to this patient." });
    }

    const now = new Date().toISOString();

    // Check if consent record exists
    const existingResults = await db
      .select()
      .from(schema.caregiverConsents)
      .where(
        and(
          eq(schema.caregiverConsents.patientId, patientId),
          eq(schema.caregiverConsents.caregiverId, caregiverId),
          eq(schema.caregiverConsents.consentType, consentType)
        )
      );

    if (existingResults.length > 0) {
      // Update existing
      await db.update(schema.caregiverConsents)
        .set({
          granted,
          grantedAt: granted ? now : null,
          revokedAt: granted ? null : now,
          updatedAt: now,
        })
        .where(
          and(
            eq(schema.caregiverConsents.patientId, patientId),
            eq(schema.caregiverConsents.caregiverId, caregiverId),
            eq(schema.caregiverConsents.consentType, consentType)
          )
        );
    } else {
      // Create new
      await db.insert(schema.caregiverConsents).values({
        id: nanoid(),
        patientId,
        caregiverId,
        consentType,
        granted,
        grantedAt: granted ? now : null,
        createdAt: now,
        updatedAt: now,
      });
    }

    return { success: true, message: `Consent ${granted ? 'granted' : 'revoked'}` };
  });

  // Bulk update consents for a caregiver
  fastify.put('/patient/:patientId/caregiver/:caregiverId/bulk', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{
    Params: { patientId: string; caregiverId: string };
    Body: { consents: Array<{ consentType: string; granted: boolean }> };
  }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { patientId, caregiverId } = request.params;
    const { consents } = bulkConsentSchema.parse(request.body);

    // Check access
    const patientResults = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, patientId));
    const patient = patientResults[0];

    if (!patient) {
      return reply.status(404).send({ error: 'Patient not found', message: "We couldn't find that patient." });
    }

    // What family can see is the patient's own decision, not the doctor's
    if (patient.userId !== user.id) {
      return reply.status(403).send({ error: 'Forbidden', message: 'Only the patient can change who sees their information.' });
    }

    const now = new Date().toISOString();

    // Process each consent
    for (const { consentType, granted } of consents) {
      if (!CONSENT_TYPES.some(t => t.id === consentType)) continue;

      const existingResults = await db
        .select()
        .from(schema.caregiverConsents)
        .where(
          and(
            eq(schema.caregiverConsents.patientId, patientId),
            eq(schema.caregiverConsents.caregiverId, caregiverId),
            eq(schema.caregiverConsents.consentType, consentType)
          )
        );

      if (existingResults.length > 0) {
        await db.update(schema.caregiverConsents)
          .set({
            granted,
            grantedAt: granted ? now : null,
            revokedAt: granted ? null : now,
            updatedAt: now,
          })
          .where(
            and(
              eq(schema.caregiverConsents.patientId, patientId),
              eq(schema.caregiverConsents.caregiverId, caregiverId),
              eq(schema.caregiverConsents.consentType, consentType)
            )
          );
      } else {
        await db.insert(schema.caregiverConsents).values({
          id: nanoid(),
          patientId,
          caregiverId,
          consentType,
          granted,
          grantedAt: granted ? now : null,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    return { success: true, message: 'Consents updated' };
  });
}
