import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, and, inArray } from 'drizzle-orm';
import { generateDoseEvents } from '../jobs/generate-dose-events.js';
import { requirePatientAccess } from '../lib/access.js';
import { nanoid } from 'nanoid';
import { createPrescriptionSchema, updatePrescriptionSchema, isValidTimezone, DEFAULT_TIMEZONE } from '@frank-med/shared';
import { formatInTimeZone } from 'date-fns-tz';

type ScheduleRow = typeof schema.doseSchedules.$inferSelect;

// Old schedules are kept (inactive) so history still points somewhere, but
// nobody should see "8:00 and 9:00" after the doctor moved a dose to 9:00.
// For a stopped prescription every schedule is inactive, so show the last set.
function currentSchedules(rows: ScheduleRow[], prescriptionActive: boolean) {
  let shown = rows.filter((s) => s.isActive);
  if (shown.length === 0 && !prescriptionActive && rows.length > 0) {
    const latest = rows.reduce((max, s) => (s.createdAt > max ? s.createdAt : max), rows[0].createdAt);
    shown = rows.filter((s) => s.createdAt === latest);
  }
  return shown
    .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime))
    .map((s) => ({
      id: s.id,
      time: s.scheduledTime,
      daysOfWeek: s.daysOfWeek ? JSON.parse(s.daysOfWeek) : null,
      isActive: s.isActive,
    }));
}

// Regenerating doses is a convenience after a save; if it fails the nightly
// job will catch up, so it must never turn a successful save into an error.
async function refreshDoseEvents() {
  try {
    await generateDoseEvents();
  } catch (error) {
    console.error('[Prescriptions] Dose generation after save failed:', error);
  }
}

export async function prescriptionRoutes(fastify: FastifyInstance) {
  // Get prescriptions for a patient
  fastify.get('/patient/:patientId', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Params: { patientId: string }; Querystring: { active?: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { patientId } = request.params;
    const activeOnly = request.query.active === 'true';

    const access = await requirePatientAccess(user, patientId, reply, { consent: 'view_medications' });
    if (!access) return;
    const isDoctor = access.isClinician;

    const prescriptions = await db
      .select({
        id: schema.prescriptions.id,
        patientId: schema.prescriptions.patientId,
        medicationId: schema.prescriptions.medicationId,
        medicationName: schema.medications.name,
        medicationStrength: schema.medications.strength,
        medicationForm: schema.medications.form,
        dosage: schema.prescriptions.dosage,
        frequency: schema.prescriptions.frequency,
        instructions: schema.prescriptions.instructions,
        startDate: schema.prescriptions.startDate,
        endDate: schema.prescriptions.endDate,
        isActive: schema.prescriptions.isActive,
        gracePeriodMin: schema.prescriptions.gracePeriodMin,
        clinicalNotes: schema.prescriptions.clinicalNotes,
        prescribedBy: schema.prescriptions.prescribedBy,
        prescriberName: schema.users.fullName,
        createdAt: schema.prescriptions.createdAt,
      })
      .from(schema.prescriptions)
      .leftJoin(schema.medications, eq(schema.prescriptions.medicationId, schema.medications.id))
      .leftJoin(schema.users, eq(schema.prescriptions.prescribedBy, schema.users.id))
      .where(eq(schema.prescriptions.patientId, patientId));

    // Filter active if requested
    const result = activeOnly
      ? prescriptions.filter((p) => p.isActive)
      : prescriptions;

    // Get schedules for each prescription
    const prescriptionsWithSchedules = await Promise.all(result.map(async (p) => {
      const schedules = await db
        .select()
        .from(schema.doseSchedules)
        .where(eq(schema.doseSchedules.prescriptionId, p.id));

      return {
        ...p,
        // Hide clinical notes from non-doctors
        clinicalNotes: isDoctor ? p.clinicalNotes : undefined,
        schedules: currentSchedules(schedules, p.isActive),
      };
    }));

    return prescriptionsWithSchedules;
  });

  // Get single prescription
  fastify.get('/:id', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { id } = request.params;

    const prescriptionResults = await db
      .select({
        id: schema.prescriptions.id,
        patientId: schema.prescriptions.patientId,
        medicationId: schema.prescriptions.medicationId,
        medicationName: schema.medications.name,
        medicationStrength: schema.medications.strength,
        medicationForm: schema.medications.form,
        dosage: schema.prescriptions.dosage,
        frequency: schema.prescriptions.frequency,
        instructions: schema.prescriptions.instructions,
        startDate: schema.prescriptions.startDate,
        endDate: schema.prescriptions.endDate,
        isActive: schema.prescriptions.isActive,
        gracePeriodMin: schema.prescriptions.gracePeriodMin,
        clinicalNotes: schema.prescriptions.clinicalNotes,
        prescribedBy: schema.prescriptions.prescribedBy,
        prescriberName: schema.users.fullName,
        createdAt: schema.prescriptions.createdAt,
      })
      .from(schema.prescriptions)
      .leftJoin(schema.medications, eq(schema.prescriptions.medicationId, schema.medications.id))
      .leftJoin(schema.users, eq(schema.prescriptions.prescribedBy, schema.users.id))
      .where(eq(schema.prescriptions.id, id));
    const prescription = prescriptionResults[0];

    if (!prescription) {
      return reply.status(404).send({ error: 'Prescription not found', message: "We couldn't find that prescription. It may have been removed." });
    }

    const access = await requirePatientAccess(user, prescription.patientId, reply, { consent: 'view_medications' });
    if (!access) return;
    const isDoctor = access.isClinician;

    // Get schedules
    const schedules = await db
      .select()
      .from(schema.doseSchedules)
      .where(eq(schema.doseSchedules.prescriptionId, id));

    return {
      ...prescription,
      clinicalNotes: isDoctor ? prescription.clinicalNotes : undefined,
      schedules: currentSchedules(schedules, prescription.isActive),
    };
  });

  // Create prescription (doctor/pharmacist only)
  fastify.post('/patient/:patientId', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Params: { patientId: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { patientId } = request.params;

    // Check role
    if (!user.roles.includes('doctor') && !user.roles.includes('pharmacist')) {
      return reply.status(403).send({ error: 'Only doctors and pharmacists can create prescriptions', message: 'Only a doctor or pharmacist can write prescriptions.' });
    }

    const body = createPrescriptionSchema.parse(request.body);

    // Check patient exists
    const patientResults = await db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, patientId));
    const patient = patientResults[0];

    if (!patient) {
      return reply.status(404).send({ error: 'Patient not found', message: "We couldn't find that patient." });
    }

    const now = new Date().toISOString();

    // Medication, prescription and schedules are saved together: a half-saved
    // prescription (no schedules) would silently never remind anyone.
    const prescriptionId = nanoid();
    await db.transaction(async (tx) => {
    let medicationId = body.medicationId;

    if (!medicationId) {
      // Create new medication entry
      medicationId = nanoid();
      await tx.insert(schema.medications).values({
        id: medicationId,
        name: body.medicationName,
        strength: body.medicationStrength,
        form: body.medicationForm,
        createdAt: now,
      });
    }

    await tx.insert(schema.prescriptions).values({
      id: prescriptionId,
      patientId,
      medicationId,
      prescribedBy: user.id,
      dosage: body.dosage,
      frequency: body.frequency,
      instructions: body.instructions,
      startDate: body.startDate,
      endDate: body.endDate,
      isActive: true,
      gracePeriodMin: body.gracePeriodMin,
      clinicalNotes: body.clinicalNotes,
      createdAt: now,
      updatedAt: now,
    });

    for (const schedule of body.schedules) {
      await tx.insert(schema.doseSchedules).values({
        id: nanoid(),
        prescriptionId,
        scheduledTime: schedule.time,
        daysOfWeek: schedule.daysOfWeek?.length ? JSON.stringify(schedule.daysOfWeek) : null,
        isActive: true,
        createdAt: now,
      });
    }
    });

    // Create today's doses right away instead of waiting for the next job run,
    // so the patient sees the new medicine on their Today screen.
    await refreshDoseEvents();

    return reply.status(201).send({
      success: true,
      prescriptionId,
      message: 'Prescription created successfully',
    });
  });

  // Update prescription
  fastify.patch('/:id', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { id } = request.params;

    // Check role
    if (!user.roles.includes('doctor') && !user.roles.includes('pharmacist')) {
      return reply.status(403).send({ error: 'Only doctors and pharmacists can update prescriptions', message: 'Only a doctor or pharmacist can change prescriptions.' });
    }

    const body = updatePrescriptionSchema.parse(request.body);

    const prescriptionResults = await db
      .select()
      .from(schema.prescriptions)
      .where(eq(schema.prescriptions.id, id));
    const prescription = prescriptionResults[0];

    if (!prescription) {
      return reply.status(404).send({ error: 'Prescription not found', message: "We couldn't find that prescription. It may have been removed." });
    }

    const now = new Date().toISOString();

    // The medicine itself (name, strength, form) lives in a shared
    // medications row. Editing it in place would also change every other
    // patient on that medicine, so a change gets its own row instead.
    let medicationId = prescription.medicationId;
    if (body.medicationName !== undefined || body.medicationStrength !== undefined || body.medicationForm !== undefined) {
      const [currentMed] = prescription.medicationId
        ? await db.select().from(schema.medications).where(eq(schema.medications.id, prescription.medicationId))
        : [];
      const wanted = {
        name: body.medicationName ?? currentMed?.name ?? '',
        strength: body.medicationStrength ?? currentMed?.strength ?? null,
        form: body.medicationForm ?? currentMed?.form ?? null,
      };
      const changed = !currentMed
        || wanted.name !== currentMed.name
        || (wanted.strength || null) !== (currentMed.strength || null)
        || (wanted.form || null) !== (currentMed.form || null);
      if (changed && wanted.name) {
        medicationId = nanoid();
        await db.insert(schema.medications).values({
          id: medicationId,
          name: wanted.name,
          strength: wanted.strength || undefined,
          form: (wanted.form || undefined) as any,
          createdAt: now,
        });
      }
    }

    await db.update(schema.prescriptions)
      .set({
        medicationId,
        startDate: body.startDate,
        dosage: body.dosage,
        frequency: body.frequency,
        instructions: body.instructions,
        endDate: body.endDate,
        gracePeriodMin: body.gracePeriodMin,
        clinicalNotes: body.clinicalNotes,
        updatedAt: now,
      })
      .where(eq(schema.prescriptions.id, id));

    // Only replace schedules if the times/days actually changed
    const currentSchedules = await db
      .select()
      .from(schema.doseSchedules)
      .where(and(eq(schema.doseSchedules.prescriptionId, id), eq(schema.doseSchedules.isActive, true)));
    const scheduleKey = (list: Array<{ time: string; daysOfWeek?: number[] | null }>) =>
      list.map((x) => `${x.time}|${x.daysOfWeek?.length ? [...x.daysOfWeek].sort().join(',') : '*'}`).sort().join(';');
    const schedulesChanged = !!body.schedules && scheduleKey(body.schedules) !== scheduleKey(
      currentSchedules.map((c) => ({ time: c.scheduledTime, daysOfWeek: c.daysOfWeek ? JSON.parse(c.daysOfWeek) : null }))
    );

    if (body.schedules && schedulesChanged) {
      // Deactivate (don't delete) old schedules. Dose events point at them,
      // and deleting would cascade away the patient's history.
      await db.update(schema.doseSchedules)
        .set({ isActive: false })
        .where(eq(schema.doseSchedules.prescriptionId, id));

      // Create new schedules
      for (const schedule of body.schedules) {
        await db.insert(schema.doseSchedules).values({
          id: nanoid(),
          prescriptionId: id,
          scheduledTime: schedule.time,
          daysOfWeek: schedule.daysOfWeek?.length ? JSON.stringify(schedule.daysOfWeek) : null,
          isActive: true,
          createdAt: now,
        });
      }

      // Cancel doses that haven't happened yet; they get recreated from the new times
      await db.update(schema.doseEvents)
        .set({ status: 'cancelled', updatedAt: now })
        .where(
          and(
            eq(schema.doseEvents.prescriptionId, id),
            inArray(schema.doseEvents.status, ['pending', 'snoozed'])
          )
        );
    }

    await refreshDoseEvents();

    return { success: true, message: 'Prescription updated' };
  });

  // Discontinue prescription
  fastify.delete('/:id', {
    onRequest: [(fastify as any).authenticate],
  }, async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
    const user = (request as any).user;
    const { id } = request.params;

    // Check role
    if (!user.roles.includes('doctor') && !user.roles.includes('pharmacist')) {
      return reply.status(403).send({ error: 'Only doctors and pharmacists can discontinue prescriptions', message: 'Only a doctor or pharmacist can stop a prescription.' });
    }

    const prescriptionResults = await db
      .select()
      .from(schema.prescriptions)
      .where(eq(schema.prescriptions.id, id));
    const prescription = prescriptionResults[0];

    if (!prescription) {
      return reply.status(404).send({ error: 'Prescription not found', message: "We couldn't find that prescription. It may have been removed." });
    }

    const now = new Date().toISOString();
    // "Today" for the patient, not for the server's UTC clock
    const [patient] = await db.select().from(schema.patients).where(eq(schema.patients.id, prescription.patientId));
    const tz = patient?.timezone && isValidTimezone(patient.timezone) ? patient.timezone : DEFAULT_TIMEZONE;
    const today = formatInTimeZone(new Date(), tz, 'yyyy-MM-dd');

    // Soft delete - set end date to today and mark inactive
    await db.update(schema.prescriptions)
      .set({
        isActive: false,
        endDate: today,
        updatedAt: now,
      })
      .where(eq(schema.prescriptions.id, id));

    // Deactivate schedules
    await db.update(schema.doseSchedules)
      .set({ isActive: false })
      .where(eq(schema.doseSchedules.prescriptionId, id));

    // Cancel doses that are still waiting
    await db.update(schema.doseEvents)
      .set({ status: 'cancelled', updatedAt: now })
      .where(
        and(
          eq(schema.doseEvents.prescriptionId, id),
          inArray(schema.doseEvents.status, ['pending', 'snoozed'])
        )
      );

    return { success: true, message: 'Prescription discontinued' };
  });
}
