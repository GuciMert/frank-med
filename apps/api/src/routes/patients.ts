import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, and, sql } from 'drizzle-orm';
import { nanoid, customAlphabet } from 'nanoid';
import bcrypt from 'bcryptjs';
import { updatePatientSchema, createCaregiverLinkSchema, registerPatientSchema } from '@frank-med/shared';

// No look-alike characters (0/O, 1/l/I) so it can be read out over the phone
const makeTemporaryPassword = customAlphabet('abcdefghjkmnpqrstuvwxyz23456789', 10);

export async function patientRoutes(fastify: FastifyInstance) {
  // Register new patient (doctor/pharmacist only)
  fastify.post('/register', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;

    // Check role - only doctors can register patients
    if (!user.roles.includes('doctor') && !user.roles.includes('pharmacist')) {
      return reply.status(403).send({ error: 'Only doctors can register patients', message: 'Only doctors can add patients.' });
    }

    const { email, fullName, phone, password, dateOfBirth, timezone, healthConditions, cognitiveNotes, emergencyContactPhone } =
      registerPatientSchema.parse(request.body);

    // Check if email already exists
    const existingUser = await db.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`);
    if (existingUser.length > 0) {
      return reply.status(400).send({ error: 'There is already an account with this email address.' });
    }

    // Get patient role ID
    const roles = await db.select().from(schema.roles).where(eq(schema.roles.name, 'patient'));
    const patientRole = roles[0];
    if (!patientRole) {
      return reply.status(500).send({ error: 'Patient role not found', message: "The database isn't set up properly (patient role missing). Run the seed script." });
    }

    const now = new Date().toISOString();
    const userId = nanoid();
    const patientId = nanoid();

    // No password given: make a one-off one the doctor can hand over.
    // (A shared default like "password123" lets anyone who knows the
    // patient's email sign in as them.)
    const temporaryPassword = password ? undefined : makeTemporaryPassword();
    const passwordHash = await bcrypt.hash(password || temporaryPassword!, 10);

    // Create user
    await db.insert(schema.users).values({
      id: userId,
      email,
      passwordHash,
      fullName,
      phone,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });

    // Assign patient role
    await db.insert(schema.userRoles).values({
      userId,
      roleId: patientRole.id,
    });

    // Create patient profile
    await db.insert(schema.patients).values({
      id: patientId,
      userId,
      dateOfBirth,
      timezone: timezone || 'Europe/Rome',
      needsLargeText: true,
      needsSimpleUi: true,
      cognitiveNotes,
      healthConditions: healthConditions ? JSON.stringify(healthConditions) : null,
      emergencyContactPhone,
      createdAt: now,
      updatedAt: now,
    });

    // Create notification preferences
    await db.insert(schema.notificationPreferences).values({
      id: nanoid(),
      userId,
      enableWebPush: true,
      enableEmail: true,
      enableSms: false,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      updatedAt: now,
    });

    return reply.status(201).send({
      success: true,
      message: 'Patient registered successfully',
      patient: {
        id: patientId,
        userId,
        email,
        fullName,
      },
      temporaryPassword,
    });
  });

  // Get all patients (doctor/pharmacist only)
  fastify.get('/', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;

    // Check role
    if (!user.roles.includes('doctor') && !user.roles.includes('pharmacist')) {
      return reply.status(403).send({ error: 'Access denied', message: "You don't have access to this." });
    }

    const patients = await db
      .select({
        id: schema.patients.id,
        userId: schema.patients.userId,
        fullName: schema.users.fullName,
        email: schema.users.email,
        phone: schema.users.phone,
        dateOfBirth: schema.patients.dateOfBirth,
        timezone: schema.patients.timezone,
        healthConditions: schema.patients.healthConditions,
        createdAt: schema.patients.createdAt,
      })
      .from(schema.patients)
      .innerJoin(schema.users, eq(schema.patients.userId, schema.users.id));

    return patients.map((p) => ({
      ...p,
      healthConditions: p.healthConditions ? JSON.parse(p.healthConditions) : [],
    }));
  });

  // Get patient by ID
  fastify.get('/:id', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { id } = request.params;

    // Get patient
    const patientResults = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, id));
    const patient = patientResults[0];

    if (!patient) {
      return reply.status(404).send({ error: 'Patient not found', message: "We couldn't find that patient." });
    }

    // Check access
    const isDoctor = user.roles.includes('doctor') || user.roles.includes('pharmacist');
    const isPatient = patient.userId === user.id;
    const caregiverResults = await db
      .select()
      .from(schema.caregiverLinks)
      .where(
        and(
          eq(schema.caregiverLinks.patientId, id),
          eq(schema.caregiverLinks.caregiverId, user.id)
        )
      );
    const isCaregiver = caregiverResults[0];

    if (!isDoctor && !isPatient && !isCaregiver) {
      return reply.status(403).send({ error: 'Access denied', message: "You don't have access to this." });
    }

    // Get user info
    const userInfoResults = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, patient.userId));
    const userInfo = userInfoResults[0];

    return {
      ...patient,
      // Clinical notes are for the care team, not for family members
      cognitiveNotes: isDoctor || isPatient ? patient.cognitiveNotes : undefined,
      healthConditions: patient.healthConditions ? JSON.parse(patient.healthConditions) : [],
      user: userInfo ? {
        id: userInfo.id,
        email: userInfo.email,
        fullName: userInfo.fullName,
        phone: userInfo.phone,
      } : null,
    };
  });

  // Update patient profile
  fastify.patch('/:id', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { id } = request.params;
    const body = updatePatientSchema.parse(request.body);

    // Get patient
    const patientResults = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, id));
    const patient = patientResults[0];

    if (!patient) {
      return reply.status(404).send({ error: 'Patient not found', message: "We couldn't find that patient." });
    }

    // Check access (doctor, patient themselves, or primary caregiver)
    const isDoctor = user.roles.includes('doctor') || user.roles.includes('pharmacist');
    const isPatient = patient.userId === user.id;
    const caregiverResults = await db
      .select()
      .from(schema.caregiverLinks)
      .where(
        and(
          eq(schema.caregiverLinks.patientId, id),
          eq(schema.caregiverLinks.caregiverId, user.id),
          eq(schema.caregiverLinks.isPrimary, true)
        )
      );
    const isPrimaryCaregiver = caregiverResults.length > 0;

    if (!isDoctor && !isPatient && !isPrimaryCaregiver) {
      return reply.status(403).send({ error: 'Access denied', message: "You don't have access to this." });
    }

    const now = new Date().toISOString();

    await db.update(schema.patients)
      .set({
        ...body,
        healthConditions: body.healthConditions ? JSON.stringify(body.healthConditions) : undefined,
        updatedAt: now,
      })
      .where(eq(schema.patients.id, id));

    return { success: true, message: 'Patient updated' };
  });

  // Get patient's caregivers
  fastify.get('/:id/caregivers', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { id } = request.params;

    // Check access
    const patientResults = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, id));
    const patient = patientResults[0];

    if (!patient) {
      return reply.status(404).send({ error: 'Patient not found', message: "We couldn't find that patient." });
    }

    const isDoctor = user.roles.includes('doctor') || user.roles.includes('pharmacist');
    const isPatient = patient.userId === user.id;

    if (!isDoctor && !isPatient) {
      return reply.status(403).send({ error: 'Access denied', message: "You don't have access to this." });
    }

    const caregivers = await db
      .select({
        id: schema.caregiverLinks.id,
        caregiverId: schema.caregiverLinks.caregiverId,
        relationship: schema.caregiverLinks.relationship,
        isPrimary: schema.caregiverLinks.isPrimary,
        canViewReports: schema.caregiverLinks.canViewReports,
        receiveAlerts: schema.caregiverLinks.receiveAlerts,
        fullName: schema.users.fullName,
        email: schema.users.email,
        phone: schema.users.phone,
      })
      .from(schema.caregiverLinks)
      .innerJoin(schema.users, eq(schema.caregiverLinks.caregiverId, schema.users.id))
      .where(eq(schema.caregiverLinks.patientId, id));

    return caregivers;
  });

  // Add caregiver to patient
  fastify.post('/:id/caregivers', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { id } = request.params;
    const body = createCaregiverLinkSchema.parse(request.body);

    // Check access
    const patientResults = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, id));
    const patient = patientResults[0];

    if (!patient) {
      return reply.status(404).send({ error: 'Patient not found', message: "We couldn't find that patient." });
    }

    const isDoctor = user.roles.includes('doctor') || user.roles.includes('pharmacist');
    const isPatient = patient.userId === user.id;

    if (!isDoctor && !isPatient) {
      return reply.status(403).send({ error: 'Access denied', message: "You don't have access to this." });
    }

    // Check if caregiver exists and has caregiver role
    const caregiverResults = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, body.caregiverId));
    const caregiver = caregiverResults[0];

    if (!caregiver) {
      return reply.status(404).send({ error: 'Caregiver not found', message: "We couldn't find that family member's account." });
    }

    // Check if link already exists
    const existingLinkResults = await db
      .select()
      .from(schema.caregiverLinks)
      .where(
        and(
          eq(schema.caregiverLinks.patientId, id),
          eq(schema.caregiverLinks.caregiverId, body.caregiverId)
        )
      );
    const existingLink = existingLinkResults[0];

    if (existingLink) {
      return reply.status(400).send({ error: 'Caregiver already linked', message: 'That person is already linked to this patient.' });
    }

    const now = new Date().toISOString();

    await db.insert(schema.caregiverLinks).values({
      id: nanoid(),
      patientId: id,
      caregiverId: body.caregiverId,
      relationship: body.relationship,
      isPrimary: body.isPrimary,
      canViewReports: body.canViewReports,
      receiveAlerts: body.receiveAlerts,
      createdAt: now,
    });

    return reply.status(201).send({ success: true, message: 'Caregiver linked' });
  });

  // Remove caregiver from patient
  fastify.delete('/:id/caregivers/:caregiverId', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Params: { id: string; caregiverId: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { id, caregiverId } = request.params;

    // Check access
    const patientResults = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, id));
    const patient = patientResults[0];

    if (!patient) {
      return reply.status(404).send({ error: 'Patient not found', message: "We couldn't find that patient." });
    }

    const isDoctor = user.roles.includes('doctor') || user.roles.includes('pharmacist');
    const isPatient = patient.userId === user.id;

    if (!isDoctor && !isPatient) {
      return reply.status(403).send({ error: 'Access denied', message: "You don't have access to this." });
    }

    await db.delete(schema.caregiverLinks)
      .where(
        and(
          eq(schema.caregiverLinks.patientId, id),
          eq(schema.caregiverLinks.caregiverId, caregiverId)
        )
      );

    return { success: true, message: 'Caregiver removed' };
  });
}
