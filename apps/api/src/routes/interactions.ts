import { FastifyInstance } from 'fastify';
import { db, schema } from '../db/index.js';
import { eq, or, and } from 'drizzle-orm';
import { requirePatientAccess } from '../lib/access.js';

/**
 * Does a medicine name like "Metformin 500mg" refer to `drug`?
 * Whole words only. The old two-way substring test meant typing just "a"
 * matched every drug in the list.
 */
function mentionsDrug(medicineName: string, drug: string): boolean {
  if (!medicineName.trim()) return false;
  const escaped = drug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z])${escaped}([^a-z]|$)`, 'i').test(medicineName);
}

// Pre-defined drug interactions (simplified database)
const KNOWN_INTERACTIONS = [
  {
    drug1: 'Metformin',
    drug2: 'Lisinopril',
    severity: 'minor',
    description: 'Lisinopril may enhance the hypoglycemic effect of Metformin.',
    recommendation: 'Monitor blood glucose levels more frequently.',
  },
  {
    drug1: 'Aspirin',
    drug2: 'Lisinopril',
    severity: 'moderate',
    description: 'Aspirin may reduce the antihypertensive effect of Lisinopril.',
    recommendation: 'Monitor blood pressure regularly.',
  },
  {
    drug1: 'Metformin',
    drug2: 'Ibuprofen',
    severity: 'moderate',
    description: 'NSAIDs may increase the risk of lactic acidosis when used with Metformin.',
    recommendation: 'Use with caution. Consider alternative pain relief.',
  },
  {
    drug1: 'Warfarin',
    drug2: 'Aspirin',
    severity: 'major',
    description: 'Concurrent use increases the risk of bleeding significantly.',
    recommendation: 'Avoid concurrent use unless specifically prescribed.',
  },
  {
    drug1: 'Lisinopril',
    drug2: 'Potassium',
    severity: 'major',
    description: 'ACE inhibitors can increase potassium levels. Additional potassium may cause hyperkalemia.',
    recommendation: 'Avoid potassium supplements unless prescribed.',
  },
  {
    drug1: 'Metformin',
    drug2: 'Alcohol',
    severity: 'major',
    description: 'Alcohol increases the risk of lactic acidosis with Metformin.',
    recommendation: 'Avoid excessive alcohol consumption.',
  },
  {
    drug1: 'Simvastatin',
    drug2: 'Grapefruit',
    severity: 'major',
    description: 'Grapefruit can increase simvastatin levels, increasing risk of side effects.',
    recommendation: 'Avoid grapefruit and grapefruit juice.',
  },
  {
    drug1: 'Amlodipine',
    drug2: 'Simvastatin',
    severity: 'moderate',
    description: 'Amlodipine may increase simvastatin levels.',
    recommendation: 'Do not exceed 20mg daily of simvastatin when used with amlodipine.',
  },
  {
    drug1: 'Omeprazole',
    drug2: 'Clopidogrel',
    severity: 'major',
    description: 'Omeprazole reduces the effectiveness of Clopidogrel.',
    recommendation: 'Consider alternative acid reducer like famotidine.',
  },
  {
    drug1: 'Metformin',
    drug2: 'Contrast Dye',
    severity: 'contraindicated',
    description: 'IV contrast dye can cause acute kidney injury, increasing risk of lactic acidosis.',
    recommendation: 'Stop Metformin before and 48 hours after contrast procedures.',
  },
];

export default async function interactionsRoutes(fastify: FastifyInstance) {
  // Check interactions for a medication
  fastify.get<{
    Params: { patientId: string };
    Querystring: { newMedication: string };
  }>('/patients/:patientId/check-interactions', {
    onRequest: [fastify.authenticate],
  }, async (request, reply) => {
    const { patientId } = request.params;
    const { newMedication } = request.query;

    if (!newMedication) {
      return reply.status(400).send({ error: 'newMedication query parameter required', message: 'Please type the name of the medicine to check.' });
    }

    const access = await requirePatientAccess(request.user, patientId, reply, { consent: 'view_medications' });
    if (!access) return;

    // Get current medications for the patient
    const prescriptions = await db.select({
      medicationName: schema.medications.name,
      genericName: schema.medications.genericName,
    })
      .from(schema.prescriptions)
      .leftJoin(schema.medications, eq(schema.prescriptions.medicationId, schema.medications.id))
      .where(
        and(
          eq(schema.prescriptions.patientId, patientId),
          eq(schema.prescriptions.isActive, true)
        )
      );

    const currentMeds = prescriptions
      .map(p => p.medicationName || p.genericName)
      .filter(Boolean) as string[];

    // Check for interactions
    const interactions = [];
    const newMedLower = newMedication.toLowerCase();

    for (const interaction of KNOWN_INTERACTIONS) {
      const drug1Lower = interaction.drug1.toLowerCase();
      const drug2Lower = interaction.drug2.toLowerCase();

      // Check if new medication matches either drug in the interaction
      if (mentionsDrug(newMedLower, drug1Lower)) {
        // Check if any current medication matches the other drug
        for (const currentMed of currentMeds) {
          const currentLower = currentMed.toLowerCase();
          if (mentionsDrug(currentLower, drug2Lower)) {
            interactions.push({
              ...interaction,
              currentMedication: currentMed,
              newMedication,
            });
          }
        }
      }

      // Check reverse direction
      if (mentionsDrug(newMedLower, drug2Lower)) {
        for (const currentMed of currentMeds) {
          const currentLower = currentMed.toLowerCase();
          if (mentionsDrug(currentLower, drug1Lower)) {
            interactions.push({
              ...interaction,
              currentMedication: currentMed,
              newMedication,
            });
          }
        }
      }
    }

    // Deduplicate
    const uniqueInteractions = interactions.filter((v, i, a) =>
      a.findIndex(t => t.drug1 === v.drug1 && t.drug2 === v.drug2) === i
    );

    // Sort by severity
    const severityOrder = { contraindicated: 0, major: 1, moderate: 2, minor: 3 };
    uniqueInteractions.sort((a, b) =>
      (severityOrder[a.severity as keyof typeof severityOrder] ?? 4) -
      (severityOrder[b.severity as keyof typeof severityOrder] ?? 4)
    );

    return {
      hasInteractions: uniqueInteractions.length > 0,
      interactions: uniqueInteractions,
      currentMedications: currentMeds,
      checkedMedication: newMedication,
    };
  });

  // Get all interactions for a patient's current medications
  fastify.get<{
    Params: { patientId: string };
  }>('/patients/:patientId/interactions', {
    onRequest: [fastify.authenticate],
  }, async (request, reply) => {
    const { patientId } = request.params;

    const access = await requirePatientAccess(request.user, patientId, reply, { consent: 'view_medications' });
    if (!access) return;

    // Get current medications
    const prescriptions = await db.select({
      medicationName: schema.medications.name,
      genericName: schema.medications.genericName,
    })
      .from(schema.prescriptions)
      .leftJoin(schema.medications, eq(schema.prescriptions.medicationId, schema.medications.id))
      .where(
        and(
          eq(schema.prescriptions.patientId, patientId),
          eq(schema.prescriptions.isActive, true)
        )
      );

    const currentMeds = prescriptions
      .map(p => p.medicationName || p.genericName)
      .filter(Boolean) as string[];

    const interactions = [];

    // Check all pairs
    for (let i = 0; i < currentMeds.length; i++) {
      for (let j = i + 1; j < currentMeds.length; j++) {
        const med1 = currentMeds[i].toLowerCase();
        const med2 = currentMeds[j].toLowerCase();

        for (const interaction of KNOWN_INTERACTIONS) {
          const drug1Lower = interaction.drug1.toLowerCase();
          const drug2Lower = interaction.drug2.toLowerCase();

          if (
            (mentionsDrug(med1, drug1Lower) &&
             mentionsDrug(med2, drug2Lower)) ||
            (mentionsDrug(med1, drug2Lower) &&
             mentionsDrug(med2, drug1Lower))
          ) {
            interactions.push({
              ...interaction,
              medication1: currentMeds[i],
              medication2: currentMeds[j],
            });
          }
        }
      }
    }

    // Deduplicate and sort by severity
    const uniqueInteractions = interactions.filter((v, i, a) =>
      a.findIndex(t => t.drug1 === v.drug1 && t.drug2 === v.drug2) === i
    );

    const severityOrder = { contraindicated: 0, major: 1, moderate: 2, minor: 3 };
    uniqueInteractions.sort((a, b) =>
      (severityOrder[a.severity as keyof typeof severityOrder] ?? 4) -
      (severityOrder[b.severity as keyof typeof severityOrder] ?? 4)
    );

    return {
      interactions: uniqueInteractions,
      currentMedications: currentMeds,
    };
  });
}
