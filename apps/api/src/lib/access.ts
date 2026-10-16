import type { FastifyReply } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '../db/index.js';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  roles: string[];
}

export function isClinician(user: AuthUser): boolean {
  return user.roles.includes('doctor') || user.roles.includes('pharmacist');
}

type Patient = typeof schema.patients.$inferSelect;

/**
 * What a linked caregiver can see is up to the patient (Profile → "Who can see my medicines").
 * No record yet means the default below; an explicit "off" always wins.
 */
export type ConsentType = 'view_medications' | 'view_adherence' | 'view_vitals' | 'receive_alerts' | 'manage_prescriptions';
export const CONSENT_DEFAULTS: Record<ConsentType, boolean> = {
  view_medications: true,
  view_adherence: true,
  view_vitals: true,
  receive_alerts: true,
  manage_prescriptions: false,
};

export async function caregiverHasConsent(patientId: string, caregiverId: string, consent: ConsentType) {
  const [record] = await db
    .select()
    .from(schema.caregiverConsents)
    .where(and(
      eq(schema.caregiverConsents.patientId, patientId),
      eq(schema.caregiverConsents.caregiverId, caregiverId),
      eq(schema.caregiverConsents.consentType, consent),
    ));
  return record ? record.granted : CONSENT_DEFAULTS[consent];
}

export interface PatientAccess {
  patient: Patient;
  isClinician: boolean;
  isPatient: boolean;
  isCaregiver: boolean;
}

/**
 * Checks whether `user` may see data for `patientId`.
 * Clinicians, the patient themself and linked caregivers are allowed.
 * Sends a 404/403 on the reply and returns null when access is refused,
 * so callers can simply `if (!access) return;`.
 */
export async function requirePatientAccess(
  user: AuthUser,
  patientId: string,
  reply: FastifyReply,
  options: { caregiverNeedsReports?: boolean; allowCaregiver?: boolean; consent?: ConsentType } = {}
): Promise<PatientAccess | null> {
  const { caregiverNeedsReports = false, allowCaregiver = true, consent } = options;

  const [patient] = await db.select().from(schema.patients).where(eq(schema.patients.id, patientId));
  if (!patient) {
    reply.status(404).send({ error: 'Patient not found', message: "We couldn't find that patient." });
    return null;
  }

  const clinician = isClinician(user);
  const isPatient = patient.userId === user.id;

  let isCaregiver = false;
  if (!clinician && !isPatient && allowCaregiver) {
    const conditions = [
      eq(schema.caregiverLinks.patientId, patientId),
      eq(schema.caregiverLinks.caregiverId, user.id),
    ];
    if (caregiverNeedsReports) conditions.push(eq(schema.caregiverLinks.canViewReports, true));
    const links = await db.select().from(schema.caregiverLinks).where(and(...conditions));
    isCaregiver = links.length > 0;

    if (isCaregiver && consent && !(await caregiverHasConsent(patientId, user.id, consent))) {
      reply.status(403).send({ error: 'The patient has chosen not to share this with you', message: "They've chosen not to share this with you." });
      return null;
    }
  }

  if (!clinician && !isPatient && !isCaregiver) {
    reply.status(403).send({ error: 'Access denied', message: "You don't have access to this." });
    return null;
  }

  return { patient, isClinician: clinician, isPatient, isCaregiver };
}
