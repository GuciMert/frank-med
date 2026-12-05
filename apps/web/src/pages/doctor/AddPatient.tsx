import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { ArrowLeft } from 'lucide-react';
import LoadingSpinner from '../../components/LoadingSpinner';

const HEALTH_CONDITIONS = [
  'Type 2 Diabetes',
  'Type 1 Diabetes',
  'Hypertension',
  'Heart Disease',
  'Asthma',
  'COPD',
  'Arthritis',
  'Chronic Kidney Disease',
  'Depression',
  'Anxiety',
  'Alzheimer\'s',
  'Parkinson\'s',
];

export default function AddPatient() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState({
    email: '',
    fullName: '',
    phone: '',
    password: '',
    dateOfBirth: '',
    timezone: 'Europe/Rome',
    healthConditions: [] as string[],
    cognitiveNotes: '',
    emergencyContactPhone: '',
  });
  const [customCondition, setCustomCondition] = useState('');
  const [created, setCreated] = useState<{ fullName: string; email: string; temporaryPassword?: string } | null>(null);

  const mutation = useMutation({
    mutationFn: (data: typeof formData) => {
      // Empty optional fields are left out rather than sent as "" (the
      // server would reject an empty date of birth or a blank password).
      const payload = Object.fromEntries(
        Object.entries({ ...data, email: data.email.trim().toLowerCase() })
          .filter(([, v]) => !(typeof v === 'string' && v.trim() === ''))
      );
      return api.post('/patients/register', payload);
    },
    onSuccess: (result: any) => {
      queryClient.invalidateQueries({ queryKey: ['doctor-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      setCreated({
        fullName: result.patient?.fullName ?? formData.fullName,
        email: result.patient?.email ?? formData.email,
        temporaryPassword: result.temporaryPassword,
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    mutation.mutate(formData);
  };

  if (created) {
    return (
      <div className="p-4 max-w-lg">
        <div className="card">
          <h1 className="text-2xl font-semibold text-gray-900 mb-2">{created.fullName} is set up</h1>
          <p className="text-gray-700 mb-4">They can sign in with:</p>
          <dl className="bg-gray-50 rounded-xl p-4 space-y-2 mb-4">
            <div>
              <dt className="text-sm text-gray-500">Email</dt>
              <dd className="text-lg font-medium text-gray-900 break-all">{created.email}</dd>
            </div>
            {created.temporaryPassword && (
              <div>
                <dt className="text-sm text-gray-500">Password</dt>
                <dd className="text-2xl font-mono font-semibold tracking-wider text-gray-900">{created.temporaryPassword}</dd>
              </div>
            )}
          </dl>
          {created.temporaryPassword && (
            <p className="text-sm text-gray-600 mb-6">
              Write this down or give it to them now. It won't be shown again. They can change it
              under "Me" once they're signed in.
            </p>
          )}
          <div className="flex flex-col gap-3">
            <button onClick={() => navigate('/doctor/patients')} className="btn btn-primary w-full">
              Back to my patients
            </button>
          </div>
        </div>
      </div>
    );
  }

  const toggleCondition = (condition: string) => {
    setFormData(prev => ({
      ...prev,
      healthConditions: prev.healthConditions.includes(condition)
        ? prev.healthConditions.filter(c => c !== condition)
        : [...prev.healthConditions, condition],
    }));
  };

  const addCustomCondition = () => {
    if (customCondition && !formData.healthConditions.includes(customCondition)) {
      setFormData(prev => ({
        ...prev,
        healthConditions: [...prev.healthConditions, customCondition],
      }));
      setCustomCondition('');
    }
  };

  return (
    <div className="p-4">
      <Link
        to="/doctor/patients"
        className="inline-flex items-center gap-2 text-primary-700 hover:text-primary-800 mb-4 min-h-touch"
      >
        <ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" />
        Back to patients
      </Link>

      <h1 className="text-2xl font-semibold text-gray-900 mb-6">Add a patient</h1>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Basic Info */}
        <div className="card">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">About them</h2>

          <div className="space-y-4">
            <div>
              <label className="block text-gray-700 font-medium mb-2">
                Full name *
              </label>
              <input
                type="text"
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                className="input"
                placeholder="Maria Rossi"
                required
              />
            </div>

            <div>
              <label className="block text-gray-700 font-medium mb-2">
                Email *
              </label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="input"
                placeholder="patient@example.com"
                required
              />
            </div>

            <div>
              <label className="block text-gray-700 font-medium mb-2">
                Phone
              </label>
              <input
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="input"
                placeholder="+39 333 1234567"
              />
            </div>

            <div>
              <label className="block text-gray-700 font-medium mb-2">
                Date of birth
              </label>
              <input
                type="date"
                value={formData.dateOfBirth}
                onChange={(e) => setFormData({ ...formData, dateOfBirth: e.target.value })}
                className="input"
              />
            </div>

            <div>
              <label className="block text-gray-700 font-medium mb-2">
                Password <span className="font-normal text-gray-500">(optional)</span>
              </label>
              <input
                type="password"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                className="input"
                placeholder="Leave empty and we'll make one up"
                minLength={8}
                autoComplete="new-password"
              />
              <p className="text-sm text-gray-500 mt-1">At least 8 characters. If you leave it empty, you'll see a one-time password to hand over.</p>
            </div>
          </div>
        </div>

        {/* Health Conditions */}
        <div className="card">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Health conditions</h2>

          <div className="flex flex-wrap gap-2 mb-4">
            {HEALTH_CONDITIONS.map(condition => (
              <button
                key={condition}
                type="button"
                onClick={() => toggleCondition(condition)}
                className={`px-3 py-2 rounded-lg border-2 text-sm transition-colors ${
                  formData.healthConditions.includes(condition)
                    ? 'border-primary-600 bg-primary-50 text-primary-800'
                    : 'border-gray-300 hover:border-gray-400'
                }`}
              >
                {condition}
              </button>
            ))}
          </div>

          {/* Custom condition input */}
          <div className="flex gap-2">
            <input
              type="text"
              value={customCondition}
              onChange={(e) => setCustomCondition(e.target.value)}
              className="input flex-1"
              placeholder="Add custom condition"
            />
            <button
              type="button"
              onClick={addCustomCondition}
              className="btn btn-secondary"
            >
              Add
            </button>
          </div>

          {/* Selected conditions */}
          {formData.healthConditions.length > 0 && (
            <div className="mt-4">
              <p className="text-sm text-gray-500 mb-2">Selected:</p>
              <div className="flex flex-wrap gap-2">
                {formData.healthConditions.map(condition => (
                  <span
                    key={condition}
                    className="bg-gray-100 text-gray-800 px-2 py-1 rounded-md text-sm flex items-center gap-2"
                  >
                    {condition}
                    <button
                      type="button"
                      onClick={() => toggleCondition(condition)}
                      className="text-gray-700 hover:text-gray-900"
                    >
                      x
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Additional Info */}
        <div className="card">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Other details</h2>

          <div className="space-y-4">
            <div>
              <label className="block text-gray-700 font-medium mb-2">
                Emergency contact phone
              </label>
              <input
                type="tel"
                value={formData.emergencyContactPhone}
                onChange={(e) => setFormData({ ...formData, emergencyContactPhone: e.target.value })}
                className="input"
                placeholder="+39 333 7654321"
              />
            </div>

            <div>
              <label className="block text-gray-700 font-medium mb-2">
                Notes on memory or understanding
              </label>
              <textarea
                value={formData.cognitiveNotes}
                onChange={(e) => setFormData({ ...formData, cognitiveNotes: e.target.value })}
                className="input"
                rows={3}
                placeholder="Any notes about cognitive needs, preferences, etc."
              />
            </div>
          </div>
        </div>

        {/* Error */}
        {mutation.isError && (
          <div className="bg-red-50 text-red-700 px-4 py-3 rounded-xl">
            {(mutation.error as any)?.message || "We couldn't register this patient. Please try again."}
          </div>
        )}

        {/* Submit */}
        <button
          type="submit"
          disabled={mutation.isPending}
          className="btn btn-primary w-full"
        >
          {mutation.isPending ? <LoadingSpinner size="sm" /> : 'Add patient'}
        </button>
      </form>
    </div>
  );
}
