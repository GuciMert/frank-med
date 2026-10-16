import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, desc, and, gte } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { requirePatientAccess } from '../lib/access.js';

// Vital types with their units and normal ranges
export const VITAL_TYPES = {
  blood_pressure: {
    label: 'Blood Pressure',
    unit: 'mmHg',
    format: 'systolic/diastolic',
    normalRange: { systolic: [90, 120], diastolic: [60, 80] },
  },
  heart_rate: {
    label: 'Heart Rate',
    unit: 'bpm',
    format: 'number',
    normalRange: [60, 100],
  },
  weight: {
    label: 'Weight',
    unit: 'kg',
    format: 'number',
    normalRange: null,
  },
  glucose: {
    label: 'Blood Glucose',
    unit: 'mg/dL',
    format: 'number',
    normalRange: [70, 140], // fasting
  },
  temperature: {
    label: 'Temperature',
    unit: '°C',
    format: 'number',
    normalRange: [36.1, 37.2],
  },
  oxygen: {
    label: 'Oxygen Saturation',
    unit: '%',
    format: 'number',
    normalRange: [95, 100],
  },
};

export default async function vitalsRoutes(fastify: FastifyInstance) {
  // Get vital types
  fastify.get('/vitals/types', async () => {
    return VITAL_TYPES;
  });

  // Log a vital reading
  fastify.post<{
    Params: { patientId: string };
    Body: { type: string; value: string; notes?: string; measuredAt?: string };
  }>('/patients/:patientId/vitals', {
    onRequest: [fastify.authenticate],
  }, async (request, reply) => {
    const { patientId } = request.params;
    const { type, value, notes, measuredAt } = request.body;

    const access = await requirePatientAccess(request.user, patientId, reply, { consent: 'view_vitals' });
    if (!access) return;

    const vitalType = VITAL_TYPES[type as keyof typeof VITAL_TYPES];
    if (!vitalType) {
      return reply.status(400).send({ error: 'Invalid vital type', message: "That type of reading isn't one we know." });
    }

    const cleanValue = String(value ?? '').trim();
    const valid = type === 'blood_pressure'
      ? /^\d{2,3}\s*\/\s*\d{2,3}$/.test(cleanValue)
      : cleanValue !== '' && !Number.isNaN(Number(cleanValue.replace(',', '.')));
    if (!valid) {
      return reply.status(400).send({
        error: type === 'blood_pressure'
          ? 'Blood pressure should look like 120/80'
          : 'Please enter a number',
      });
    }

    const now = new Date().toISOString();

    await db.insert(schema.vitals).values({
      id: nanoid(),
      patientId,
      type,
      value: type === 'blood_pressure' ? cleanValue.replace(/\s/g, '') : cleanValue.replace(',', '.'),
      unit: vitalType.unit,
      notes,
      measuredAt: measuredAt || now,
      recordedBy: request.user.id,
      createdAt: now,
    });

    return { success: true };
  });

  // Get vitals for a patient
  fastify.get<{
    Params: { patientId: string };
    Querystring: { type?: string; days?: string };
  }>('/patients/:patientId/vitals', {
    onRequest: [fastify.authenticate],
  }, async (request, reply) => {
    const { patientId } = request.params;
    const { type, days = '30' } = request.query;
    const daysNum = parseInt(days, 10);

    const access = await requirePatientAccess(request.user, patientId, reply, { consent: 'view_vitals' });
    if (!access) return;

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - daysNum);

    let query = db.select().from(schema.vitals)
      .where(
        and(
          eq(schema.vitals.patientId, patientId),
          gte(schema.vitals.measuredAt, startDate.toISOString())
        )
      )
      .orderBy(desc(schema.vitals.measuredAt));

    const vitalsData = await query;

    // Filter by type if specified
    const filtered = type ? vitalsData.filter(v => v.type === type) : vitalsData;

    // Group by type for charting
    const byType: Record<string, Array<{ value: string; measuredAt: string; notes?: string | null }>> = {};
    for (const vital of filtered) {
      if (!byType[vital.type]) {
        byType[vital.type] = [];
      }
      byType[vital.type].push({
        value: vital.value,
        measuredAt: vital.measuredAt,
        notes: vital.notes,
      });
    }

    // Get latest reading for each type
    const latest: Record<string, { value: string; measuredAt: string; isNormal: boolean }> = {};
    for (const vType of Object.keys(VITAL_TYPES)) {
      const typeVitals = vitalsData.filter(v => v.type === vType);
      if (typeVitals.length > 0) {
        const latestVital = typeVitals[0];
        latest[vType] = {
          value: latestVital.value,
          measuredAt: latestVital.measuredAt,
          isNormal: checkIfNormal(vType, latestVital.value),
        };
      }
    }

    return {
      vitals: filtered,
      byType,
      latest,
      types: VITAL_TYPES,
    };
  });
}

function checkIfNormal(type: string, value: string): boolean {
  const vitalType = VITAL_TYPES[type as keyof typeof VITAL_TYPES];
  if (!vitalType || !vitalType.normalRange) return true;

  if (type === 'blood_pressure') {
    const [systolic, diastolic] = value.split('/').map(Number);
    const range = vitalType.normalRange as { systolic: number[]; diastolic: number[] };
    return (
      systolic >= range.systolic[0] && systolic <= range.systolic[1] &&
      diastolic >= range.diastolic[0] && diastolic <= range.diastolic[1]
    );
  }

  const numValue = parseFloat(value);
  const range = vitalType.normalRange as number[];
  return numValue >= range[0] && numValue <= range[1];
}
