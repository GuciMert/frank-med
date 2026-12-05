import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { ArrowLeft } from 'lucide-react';
import LoadingSpinner from '../../components/LoadingSpinner';
import { FREQUENCY_DISPLAY, MEDICATION_FORM_DISPLAY } from '@frank-med/shared';
import { format } from 'date-fns';

interface Schedule {
  time: string;
  daysOfWeek?: number[];
}

interface Interaction {
  drug1: string;
  drug2: string;
  severity: 'contraindicated' | 'major' | 'moderate' | 'minor';
  description: string;
  recommendation: string;
  currentMedication: string;
}

export default function DoctorPrescriptionForm() {
  const { patientId, prescriptionId } = useParams<{ patientId?: string; prescriptionId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isEditing = !!prescriptionId;

  // Form state
  const [medicationName, setMedicationName] = useState('');
  const [medicationStrength, setMedicationStrength] = useState('');
  const [medicationForm, setMedicationForm] = useState('tablet');
  const [dosage, setDosage] = useState('');
  const [frequency, setFrequency] = useState('once_daily');
  const [instructions, setInstructions] = useState('');
  const [startDate, setStartDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState('');
  const [gracePeriodMin, setGracePeriodMin] = useState(45);
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [schedules, setSchedules] = useState<Schedule[]>([{ time: '08:00' }]);
  const [error, setError] = useState('');
  // Interactions found for the medicine being saved. Saving again after
  // seeing them counts as "I know, prescribe anyway".
  const [warnings, setWarnings] = useState<{ forName: string; items: Interaction[] } | null>(null);
  const [checking, setChecking] = useState(false);

  // Get existing prescription if editing
  const { data: prescription, isLoading: prescriptionLoading } = useQuery({
    queryKey: ['prescription', prescriptionId],
    queryFn: () => api.get<any>(`/prescriptions/${prescriptionId}`),
    enabled: isEditing,
  });

  // Populate form when editing
  useEffect(() => {
    if (prescription) {
      setMedicationName(prescription.medicationName || '');
      setMedicationStrength(prescription.medicationStrength || '');
      setMedicationForm(prescription.medicationForm || 'tablet');
      setDosage(prescription.dosage || '');
      setFrequency(prescription.frequency || 'once_daily');
      setInstructions(prescription.instructions || '');
      setStartDate(prescription.startDate || '');
      setEndDate(prescription.endDate || '');
      setGracePeriodMin(prescription.gracePeriodMin || 45);
      setClinicalNotes(prescription.clinicalNotes || '');
      if (prescription.schedules && prescription.schedules.length > 0) {
        // The API sends daysOfWeek: null for "every day"; leave it out
        setSchedules(prescription.schedules.map((s: any) => (
          s.daysOfWeek?.length ? { time: s.time, daysOfWeek: s.daysOfWeek } : { time: s.time }
        )));
      }
    }
  }, [prescription]);

  // Create mutation
  const createMutation = useMutation({
    mutationFn: (data: any) => api.post(`/prescriptions/patient/${patientId}`, data),
    onSuccess: () => {
      refreshPatientData(patientId);
      navigate(`/doctor/patients/${patientId}`);
    },
    onError: (err: any) => {
      setError(err.message || "The prescription wasn't saved. Please try again.");
    },
  });

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: (data: any) => api.patch(`/prescriptions/${prescriptionId}`, data),
    onSuccess: () => {
      refreshPatientData(prescription?.patientId);
      queryClient.invalidateQueries({ queryKey: ['prescription', prescriptionId] });
      navigate(`/doctor/patients/${prescription?.patientId}`);
    },
    onError: (err: any) => {
      setError(err.message || "Your changes weren't saved. Please try again.");
    },
  });

  // Without this the patient page shows the old list for up to a minute and
  // it looks like the save didn't work (which invites a duplicate).
  function refreshPatientData(pid?: string) {
    if (!pid) return;
    for (const key of ['prescriptions', 'interactions', 'patient', 'today-doses', 'daily-report', 'weekly-report']) {
      queryClient.invalidateQueries({ queryKey: [key, pid] });
    }
    queryClient.invalidateQueries({ queryKey: ['doctor-dashboard'] });
  }

  const addSchedule = () => {
    setSchedules([...schedules, { time: '12:00' }]);
  };

  const removeSchedule = (index: number) => {
    if (schedules.length > 1) {
      setSchedules(schedules.filter((_, i) => i !== index));
    }
  };

  const updateScheduleTime = (index: number, time: string) => {
    const newSchedules = [...schedules];
    newSchedules[index] = { ...newSchedules[index], time };
    setSchedules(newSchedules);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // Check against the patient's other medicines before saving a new one
    const pid = isEditing ? prescription?.patientId : patientId;
    const name = medicationName.trim();
    if (pid && name && warnings?.forName !== name) {
      setChecking(true);
      try {
        const result = await api.get<{ interactions: Interaction[] }>(
          `/patients/${pid}/check-interactions?newMedication=${encodeURIComponent(name)}`
        );
        // When editing, the medicine itself is in the "current" list; ignore self-matches
        const items = result.interactions.filter((i) => i.currentMedication.toLowerCase() !== name.toLowerCase());
        if (items.length > 0) {
          setWarnings({ forName: name, items });
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }
      } catch {
        // The check is a safety net, not a gate: if it fails, still let the doctor save
      } finally {
        setChecking(false);
      }
    }

    const data = {
      medicationName,
      medicationStrength,
      medicationForm,
      dosage,
      frequency,
      instructions: instructions || undefined,
      startDate,
      endDate: endDate || null,
      gracePeriodMin,
      clinicalNotes: clinicalNotes || undefined,
      schedules,
    };

    if (isEditing) {
      updateMutation.mutate(data);
    } else {
      createMutation.mutate(data);
    }
  };

  const isLoading = checking || createMutation.isPending || updateMutation.isPending;
  const acknowledgedWarnings = !!warnings && warnings.forName === medicationName.trim();

  if (isEditing && prescriptionLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  const backLink = isEditing
    ? `/doctor/patients/${prescription?.patientId}`
    : `/doctor/patients/${patientId}`;

  return (
    <div className="p-4 pb-24">
      <Link
        to={backLink}
        className="inline-flex items-center gap-2 text-primary-700 hover:text-primary-800 mb-4 min-h-touch"
      >
        <ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" />
        Back
      </Link>

      <h1 className="text-2xl font-semibold text-gray-900 mb-6">
        {isEditing ? 'Edit prescription' : 'New prescription'}
      </h1>

      {error && (
        <div role="alert" className="bg-red-50 text-red-700 px-4 py-3 rounded-xl mb-4">
          {error}
        </div>
      )}

      {acknowledgedWarnings && (
        <div role="alert" className="bg-red-50 border border-red-200 px-4 py-4 rounded-xl mb-4">
          <h2 className="font-semibold text-red-800 mb-2">
            {warnings!.forName} may interact with this patient's other medicines
          </h2>
          <ul className="space-y-3">
            {warnings!.items.map((i) => (
              <li key={`${i.drug1}-${i.drug2}`} className="text-red-900">
                <span className="font-semibold capitalize">{i.severity === 'contraindicated' ? 'Do not combine' : i.severity}</span>
                {' '}with {i.currentMedication}: {i.description}
                <span className="block text-sm text-red-700 mt-0.5">{i.recommendation}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-red-700 mt-3">If you still want to go ahead, press the save button again.</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Medication */}
        <div className="card">
          <h2 className="font-semibold text-gray-900 mb-4">Medicine</h2>

          <div className="space-y-4">
            <div>
              <label className="block text-gray-700 font-medium mb-1">
                Medicine name *
              </label>
              <input
                type="text"
                value={medicationName}
                onChange={(e) => setMedicationName(e.target.value)}
                className="input"
                placeholder="Metformin"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-gray-700 font-medium mb-1">
                  Strength
                </label>
                <input
                  type="text"
                  value={medicationStrength}
                  onChange={(e) => setMedicationStrength(e.target.value)}
                  className="input"
                  placeholder="500mg"
                />
              </div>
              <div>
                <label className="block text-gray-700 font-medium mb-1">
                  Form
                </label>
                <select
                  value={medicationForm}
                  onChange={(e) => setMedicationForm(e.target.value)}
                  className="input"
                >
                  {Object.entries(MEDICATION_FORM_DISPLAY).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Dosing */}
        <div className="card">
          <h2 className="font-semibold text-gray-900 mb-4">Dosing</h2>

          <div className="space-y-4">
            <div>
              <label className="block text-gray-700 font-medium mb-1">
                Dosage *
              </label>
              <input
                type="text"
                value={dosage}
                onChange={(e) => setDosage(e.target.value)}
                className="input"
                placeholder="1 tablet"
                required
              />
            </div>

            <div>
              <label className="block text-gray-700 font-medium mb-1">
                Frequency
              </label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value)}
                className="input"
              >
                {Object.entries(FREQUENCY_DISPLAY).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-gray-700 font-medium mb-1">
                Instructions for the patient
              </label>
              <textarea
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="input"
                rows={2}
                placeholder="Take with food"
              />
            </div>
          </div>
        </div>

        {/* Schedule Times */}
        <div className="card">
          <h2 className="font-semibold text-gray-900 mb-4">Times of day</h2>

          <div className="space-y-3">
            {schedules.map((schedule, index) => (
              <div key={index} className="flex items-center gap-3">
                <input
                  type="time"
                  value={schedule.time}
                  onChange={(e) => updateScheduleTime(index, e.target.value)}
                  className="input flex-1"
                  required
                />
                {schedules.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeSchedule(index)}
                    className="text-red-500 hover:text-red-700 px-2"
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addSchedule}
            className="mt-3 text-primary-600 hover:text-primary-700 font-medium"
          >
            + Add a time
          </button>
        </div>

        {/* Dates & Settings */}
        <div className="card">
          <h2 className="font-semibold text-gray-900 mb-4">Dates and timing</h2>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-gray-700 font-medium mb-1">
                  Start date *
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="input"
                  required
                />
              </div>
              <div>
                <label className="block text-gray-700 font-medium mb-1">
                  End date
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="input"
                  placeholder="Ongoing"
                />
              </div>
            </div>

            <div>
              <label className="block text-gray-700 font-medium mb-1">
                Minutes before a dose counts as missed
              </label>
              <input
                type="number"
                value={gracePeriodMin}
                onChange={(e) => setGracePeriodMin(parseInt(e.target.value) || 45)}
                className="input"
                min={5}
                max={180}
              />
              <p className="text-sm text-gray-600 mt-1">
                After this, the dose is marked as missed and family is told
              </p>
            </div>
          </div>
        </div>

        {/* Clinical Notes */}
        <div className="card">
          <h2 className="font-semibold text-gray-900 mb-4">Clinical notes</h2>
          <textarea
            value={clinicalNotes}
            onChange={(e) => setClinicalNotes(e.target.value)}
            className="input"
            rows={3}
            placeholder="Only you and other clinicians see this"
          />
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={isLoading}
          className="btn btn-primary btn-lg w-full"
        >
          {isLoading ? (
            <LoadingSpinner size="sm" className="mx-auto" />
          ) : acknowledgedWarnings ? (
            isEditing ? 'Save anyway' : 'Prescribe anyway'
          ) : isEditing ? (
            'Save changes'
          ) : (
            'Save prescription'
          )}
        </button>
      </form>
    </div>
  );
}
