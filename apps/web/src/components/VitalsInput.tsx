import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import Modal from './Modal';
import LoadingSpinner from './LoadingSpinner';

const VITAL_TYPES = [
  { id: 'blood_pressure', label: 'Blood Pressure', unit: 'mmHg', placeholder: '120/80' },
  { id: 'heart_rate', label: 'Heart Rate', unit: 'bpm', placeholder: '72' },
  { id: 'weight', label: 'Weight', unit: 'kg', placeholder: '70' },
  { id: 'glucose', label: 'Blood Glucose', unit: 'mg/dL', placeholder: '100' },
  { id: 'temperature', label: 'Temperature', unit: '°C', placeholder: '36.6' },
  { id: 'oxygen', label: 'Oxygen Saturation', unit: '%', placeholder: '98' },
];

interface VitalsInputProps {
  isOpen: boolean;
  onClose: () => void;
  patientId: string;
}

export default function VitalsInput({ isOpen, onClose, patientId }: VitalsInputProps) {
  const [selectedType, setSelectedType] = useState('');
  const [value, setValue] = useState('');
  const [notes, setNotes] = useState('');
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: (data: { type: string; value: string; notes?: string }) =>
      api.post(`/patients/${patientId}/vitals`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vitals', patientId] });
      onClose();
      setSelectedType('');
      setValue('');
      setNotes('');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedType || !value) return;

    mutation.mutate({
      type: selectedType,
      value,
      notes: notes || undefined,
    });
  };

  const selectedVitalType = VITAL_TYPES.find(v => v.id === selectedType);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add a reading">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Vital Type
          </label>
          <div className="grid grid-cols-2 gap-2">
            {VITAL_TYPES.map(vitalType => (
              <button
                key={vitalType.id}
                type="button"
                onClick={() => setSelectedType(vitalType.id)}
                className={`p-3 rounded-xl border-2 text-left transition-all ${
                  selectedType === vitalType.id
                    ? 'border-primary-500 bg-primary-50'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <div className="font-medium">{vitalType.label}</div>
                <div className="text-sm text-gray-500">{vitalType.unit}</div>
              </button>
            ))}
          </div>
        </div>

        {selectedType && (
          <>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Value ({selectedVitalType?.unit})
              </label>
              <input
                type="text"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="input"
                placeholder={selectedVitalType?.placeholder}
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Notes (optional)
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="input"
                rows={2}
                placeholder="Anything worth noting? e.g. taken after a walk"
              />
            </div>
          </>
        )}

        {mutation.isError && (
          <p role="alert" className="bg-red-50 text-red-700 rounded-xl px-3 py-2">
            {(mutation.error as Error).message || "That reading wasn't saved. Please check it and try again."}
          </p>
        )}

        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary flex-1"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!selectedType || !value || mutation.isPending}
            className="btn btn-primary flex-1"
          >
            {mutation.isPending ? <LoadingSpinner size="sm" /> : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
