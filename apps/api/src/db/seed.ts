import '../env.js';
import { db, schema } from './index.js';
import { eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import bcrypt from 'bcryptjs';
import { format, subDays, addMinutes } from 'date-fns';
import { zonedTimeToUtc } from 'date-fns-tz';

async function seed() {
  console.log('Seeding database...');

  // Create roles
  const roleData = [
    { name: 'doctor', description: 'Medical doctor who prescribes medications' },
    { name: 'pharmacist', description: 'Pharmacist who manages prescriptions' },
    { name: 'patient', description: 'Patient who takes medications' },
    { name: 'caregiver', description: 'Caregiver who monitors patient adherence' },
  ];

  for (const role of roleData) {
    const existing = await db.select().from(schema.roles).where(eq(schema.roles.name, role.name));
    if (existing.length === 0) {
      await db.insert(schema.roles).values(role);
    }
  }

  const roles = await db.select().from(schema.roles);
  const roleMap = Object.fromEntries(roles.map((r) => [r.name, r.id]));

  // Create demo users
  const passwordHash = await bcrypt.hash('password123', 10);
  const now = new Date().toISOString();

  // Check if users already exist
  const existingUsers = await db.select().from(schema.users);
  if (existingUsers.length > 0) {
    console.log('Database already seeded. Skipping...');
    return;
  }

  // Doctor
  const doctorId = nanoid();
  await db.insert(schema.users).values({
    id: doctorId,
    email: 'doctor@example.com',
    passwordHash,
    fullName: 'Dr. Maria Bianchi',
    phone: '+39 02 1234567',
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(schema.userRoles).values({ userId: doctorId, roleId: roleMap.doctor });

  // Patient (Frank)
  const frankUserId = nanoid();
  await db.insert(schema.users).values({
    id: frankUserId,
    email: 'frank@example.com',
    passwordHash,
    fullName: 'Frank Rossi',
    phone: '+39 333 1234567',
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(schema.userRoles).values({ userId: frankUserId, roleId: roleMap.patient });

  // Create patient profile for Frank
  const frankPatientId = nanoid();
  await db.insert(schema.patients).values({
    id: frankPatientId,
    userId: frankUserId,
    dateOfBirth: '1955-03-15',
    timezone: 'Europe/Rome',
    needsLargeText: true,
    needsSimpleUi: true,
    cognitiveNotes: 'Prefers simple instructions',
    healthConditions: JSON.stringify(['Type 2 Diabetes', 'Hypertension']),
    emergencyContactPhone: '+39 333 7654321',
    createdAt: now,
    updatedAt: now,
  });

  // Caregiver (Son)
  const sonId = nanoid();
  await db.insert(schema.users).values({
    id: sonId,
    email: 'marco@example.com',
    passwordHash,
    fullName: 'Marco Rossi',
    phone: '+39 333 7654321',
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(schema.userRoles).values({ userId: sonId, roleId: roleMap.caregiver });

  // Link caregiver to patient
  await db.insert(schema.caregiverLinks).values({
    id: nanoid(),
    patientId: frankPatientId,
    caregiverId: sonId,
    relationship: 'son',
    isPrimary: true,
    canViewReports: true,
    receiveAlerts: true,
    createdAt: now,
  });

  // Create medications
  const metforminId = nanoid();
  await db.insert(schema.medications).values({
    id: metforminId,
    name: 'Metformin',
    genericName: 'Metformin Hydrochloride',
    form: 'tablet',
    strength: '500mg',
    description: 'Used to control blood sugar levels in type 2 diabetes',
    createdAt: now,
  });

  const lisinoprilId = nanoid();
  await db.insert(schema.medications).values({
    id: lisinoprilId,
    name: 'Lisinopril',
    genericName: 'Lisinopril',
    form: 'tablet',
    strength: '10mg',
    description: 'ACE inhibitor used to treat high blood pressure',
    createdAt: now,
  });

  const aspirinId = nanoid();
  await db.insert(schema.medications).values({
    id: aspirinId,
    name: 'Aspirin',
    genericName: 'Acetylsalicylic Acid',
    form: 'tablet',
    strength: '100mg',
    description: 'Low-dose aspirin for cardiovascular protection',
    createdAt: now,
  });

  // Create prescriptions with schedules.
  // They started two weeks ago so History and Reports have something to show.
  const HISTORY_DAYS = 14;
  const today = format(subDays(new Date(), HISTORY_DAYS), 'yyyy-MM-dd');
  const startedAt = subDays(new Date(), HISTORY_DAYS).toISOString();

  // Metformin prescription (twice daily)
  const metforminRxId = nanoid();
  await db.insert(schema.prescriptions).values({
    id: metforminRxId,
    patientId: frankPatientId,
    medicationId: metforminId,
    prescribedBy: doctorId,
    dosage: '1 tablet',
    frequency: 'twice_daily',
    instructions: 'Take with food',
    startDate: today,
    endDate: null,
    isActive: true,
    gracePeriodMin: 45,
    clinicalNotes: 'Monitor for GI side effects',
    createdAt: now,
    updatedAt: now,
  });

  // Schedules for Metformin
  await db.insert(schema.doseSchedules).values({
    id: nanoid(),
    prescriptionId: metforminRxId,
    scheduledTime: '08:00',
    daysOfWeek: null,
    isActive: true,
    createdAt: startedAt,
  });

  await db.insert(schema.doseSchedules).values({
    id: nanoid(),
    prescriptionId: metforminRxId,
    scheduledTime: '20:00',
    daysOfWeek: null,
    isActive: true,
    createdAt: startedAt,
  });

  // Lisinopril prescription (once daily)
  const lisinoprilRxId = nanoid();
  await db.insert(schema.prescriptions).values({
    id: lisinoprilRxId,
    patientId: frankPatientId,
    medicationId: lisinoprilId,
    prescribedBy: doctorId,
    dosage: '1 tablet',
    frequency: 'once_daily',
    instructions: 'Take in the morning',
    startDate: today,
    endDate: null,
    isActive: true,
    gracePeriodMin: 60,
    clinicalNotes: 'Check potassium levels regularly',
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(schema.doseSchedules).values({
    id: nanoid(),
    prescriptionId: lisinoprilRxId,
    scheduledTime: '08:00',
    daysOfWeek: null,
    isActive: true,
    createdAt: startedAt,
  });

  // Aspirin prescription (once daily)
  const aspirinRxId = nanoid();
  await db.insert(schema.prescriptions).values({
    id: aspirinRxId,
    patientId: frankPatientId,
    medicationId: aspirinId,
    prescribedBy: doctorId,
    dosage: '1 tablet',
    frequency: 'once_daily',
    instructions: 'Take with breakfast',
    startDate: today,
    endDate: null,
    isActive: true,
    gracePeriodMin: 60,
    clinicalNotes: null,
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(schema.doseSchedules).values({
    id: nanoid(),
    prescriptionId: aspirinRxId,
    scheduledTime: '08:00',
    daysOfWeek: null,
    isActive: true,
    createdAt: startedAt,
  });

  // Create notification preferences
  await db.insert(schema.notificationPreferences).values({
    id: nanoid(),
    userId: frankUserId,
    enableWebPush: true,
    enableEmail: true,
    enableSms: false,
    quietHoursStart: '22:00',
    quietHoursEnd: '07:00',
    updatedAt: now,
  });

  await db.insert(schema.notificationPreferences).values({
    id: nanoid(),
    userId: sonId,
    enableWebPush: true,
    enableEmail: true,
    enableSms: false,
    quietHoursStart: '23:00',
    quietHoursEnd: '07:00',
    updatedAt: now,
  });

  await seedHistory(frankPatientId, frankUserId, HISTORY_DAYS);

  console.log('Seeding completed!');
  console.log('\nDemo accounts:');
  console.log('  Doctor:    doctor@example.com / password123');
  console.log('  Patient:   frank@example.com / password123');
  console.log('  Caregiver: marco@example.com / password123');
}

/**
 * Fills in past days with a believable pattern: mostly on time, a few late,
 * evening doses missed now and then (the kind of thing the insights should pick up).
 */
async function seedHistory(patientId: string, patientUserId: string, days: number) {
  const schedules = await db
    .select({
      scheduleId: schema.doseSchedules.id,
      prescriptionId: schema.prescriptions.id,
      time: schema.doseSchedules.scheduledTime,
      grace: schema.prescriptions.gracePeriodMin,
    })
    .from(schema.doseSchedules)
    .innerJoin(schema.prescriptions, eq(schema.doseSchedules.prescriptionId, schema.prescriptions.id))
    .where(eq(schema.prescriptions.patientId, patientId));

  const timezone = 'Europe/Rome';
  let seedRandom = 42;
  const random = () => {
    seedRandom = (seedRandom * 16807) % 2147483647;
    return seedRandom / 2147483647;
  };

  for (let d = days; d >= 1; d--) {
    const date = format(subDays(new Date(), d), 'yyyy-MM-dd');
    for (const sch of schedules) {
      const scheduledAt = zonedTimeToUtc(`${date} ${sch.time}:00`, timezone);
      const graceEndsAt = addMinutes(scheduledAt, sch.grace);
      const isEvening = sch.time >= '17:00';
      const roll = random();
      // Evenings are missed more often than mornings
      const outcome = roll < (isEvening ? 0.25 : 0.05) ? 'missed'
        : roll < (isEvening ? 0.4 : 0.15) ? 'taken_late'
        : 'taken';

      const eventId = nanoid();
      await db.insert(schema.doseEvents).values({
        id: eventId,
        doseScheduleId: sch.scheduleId,
        prescriptionId: sch.prescriptionId,
        patientId,
        scheduledDate: date,
        scheduledTime: sch.time,
        scheduledAt: scheduledAt.toISOString(),
        gracePeriodMin: sch.grace,
        graceEndsAt: graceEndsAt.toISOString(),
        status: outcome === 'missed' ? 'missed' : 'completed',
        reminderCount: 1,
        createdAt: scheduledAt.toISOString(),
        updatedAt: graceEndsAt.toISOString(),
      });

      const confirmedAt = outcome === 'taken'
        ? addMinutes(scheduledAt, Math.floor(random() * 30))
        : outcome === 'taken_late'
          ? addMinutes(graceEndsAt, 10 + Math.floor(random() * 60))
          : graceEndsAt;

      await db.insert(schema.adherenceLogs).values({
        id: nanoid(),
        doseEventId: eventId,
        patientId,
        status: outcome,
        confirmedAt: confirmedAt.toISOString(),
        confirmedBy: outcome === 'missed' ? null : patientUserId,
        autoMarked: outcome === 'missed',
        createdAt: confirmedAt.toISOString(),
      });
    }
  }
}

seed().catch(console.error);
