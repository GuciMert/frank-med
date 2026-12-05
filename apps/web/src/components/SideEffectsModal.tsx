import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '../lib/api';
import Modal from './Modal';
import LoadingSpinner from './LoadingSpinner';

const SIDE_EFFECTS = [
  { id: 'nausea', label: 'Feeling sick' },
  { id: 'dizziness', label: 'Dizzy' },
  { id: 'headache', label: 'Headache' },
  { id: 'fatigue', label: 'Tired' },
  { id: 'stomach_pain', label: 'Stomach ache' },
  { id: 'drowsiness', label: 'Sleepy' },
  { id: 'dry_mouth', label: 'Dry mouth' },
  { id: 'other', label: 'Something else' },
];

const SEVERITY = [
  { id: 'mild', label: 'A little' },
  { id: 'moderate', label: 'Quite a lot' },
  { id: 'severe', label: 'Very bad' },
];

interface SideEffectsModalProps {
  isOpen: boolean;
  onClose: () => void;
  doseEventId: string;
  medicationName: string;
}

export default function SideEffectsModal({
  isOpen,
  onClose,
  doseEventId,
  medicationName,
}: SideEffectsModalProps) {
  const [selectedEffects, setSelectedEffects] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [severity, setSeverity] = useState('mild');

  const mutation = useMutation({
    mutationFn: (data: { effects: string[]; severity: string; notes?: string }) =>
      api.post(`/dose-events/${doseEventId}/side-effects`, data),
    onSuccess: () => {
      onClose();
      setSelectedEffects([]);
      setNotes('');
      setSeverity('mild');
    },
  });

  const toggleEffect = (effectId: string) => {
    if (effectId === 'none') {
      setSelectedEffects(['none']);
      return;
    }

    setSelectedEffects(prev => {
      const filtered = prev.filter(e => e !== 'none');
      if (filtered.includes(effectId)) {
        return filtered.filter(e => e !== effectId);
      }
      return [...filtered, effectId];
    });
  };

  const reportFine = () => {
    mutation.mutate({ effects: ['none'], severity: 'none' });
  };

  const handleSubmit = () => {
    if (selectedEffects.length === 0) return;
    mutation.mutate({ effects: selectedEffects, severity, notes: notes || undefined });
  };

  const handleClose = () => {
    onClose();
    setSelectedEffects([]);
    setNotes('');
    setSeverity('mild');
  };

  const hasEffects = selectedEffects.length > 0 && !selectedEffects.includes('none');

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="How do you feel?">
      <div className="space-y-4">
        <p className="text-gray-700">
          Anything unusual since you took <strong>{medicationName}</strong>?
          Your doctor will see what you tell us here.
        </p>

        <button
          onClick={reportFine}
          disabled={mutation.isPending}
          className="btn btn-success w-full"
        >
          I feel fine
        </button>

        <p className="text-gray-600 text-center">or tap what you're feeling:</p>

        <div className="flex flex-wrap gap-2">
          {SIDE_EFFECTS.map(effect => (
            <button
              key={effect.id}
              onClick={() => toggleEffect(effect.id)}
              aria-pressed={selectedEffects.includes(effect.id)}
              className={`side-effect-chip ${selectedEffects.includes(effect.id) ? 'selected' : ''}`}
            >
              {effect.label}
            </button>
          ))}
        </div>

        {hasEffects && (
          <div className="space-y-3">
            <div>
              <p className="block font-medium text-gray-800 mb-2">How bad is it?</p>
              <div className="grid grid-cols-3 gap-2">
                {SEVERITY.map(level => (
                  <button
                    key={level.id}
                    onClick={() => setSeverity(level.id)}
                    aria-pressed={severity === level.id}
                    className={`px-3 py-3 rounded-xl border-2 font-medium ${
                      severity === level.id
                        ? level.id === 'severe'
                          ? 'border-red-500 bg-red-50 text-red-700'
                          : level.id === 'moderate'
                          ? 'border-amber-600 bg-amber-50 text-amber-900'
                          : 'border-primary-600 bg-primary-50 text-primary-700'
                        : 'border-gray-200 text-gray-700'
                    }`}
                  >
                    {level.label}
                  </button>
                ))}
              </div>
            </div>

            {severity === 'severe' && (
              <p role="alert" className="bg-red-50 text-red-800 rounded-xl px-4 py-3">
                If you feel very unwell, please call your doctor now. In an emergency, call 112.
              </p>
            )}

            <div>
              <label htmlFor="side-effect-notes" className="block font-medium text-gray-800 mb-2">
                Anything else? (you can leave this empty)
              </label>
              <textarea
                id="side-effect-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="input"
                rows={2}
              />
            </div>

            <button
              onClick={handleSubmit}
              disabled={mutation.isPending}
              className="btn btn-primary w-full"
            >
              {mutation.isPending ? <LoadingSpinner size="sm" /> : 'Send to my doctor'}
            </button>
          </div>
        )}

        {mutation.isError && (
          <p role="alert" className="text-red-700">{(mutation.error as Error).message}</p>
        )}

        <button onClick={handleClose} className="w-full text-gray-600 underline py-2">
          Not now
        </button>
      </div>
    </Modal>
  );
}
