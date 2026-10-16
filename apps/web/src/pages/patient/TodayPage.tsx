import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth';
import { getGreeting, firstName, formatDate, formatTime } from '../../lib/utils';
import DoseCard from '../../components/DoseCard';
import Modal from '../../components/Modal';
import LoadingSpinner from '../../components/LoadingSpinner';
import SideEffectsModal from '../../components/SideEffectsModal';
import InsightCard from '../../components/InsightCard';
import type { TodayDosesResponse } from '@frank-med/shared';

type Dose = TodayDosesResponse['events'][number] & { scheduledAt?: string };

export default function PatientTodayPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [selectedDose, setSelectedDose] = useState<Dose | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showSnoozeModal, setShowSnoozeModal] = useState(false);
  const [doseForSideEffects, setDoseForSideEffects] = useState<Dose | null>(null);
  const [toast, setToast] = useState('');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['today-doses', user?.patientId],
    queryFn: () => api.get<TodayDosesResponse>(`/dose-events/patient/${user?.patientId}/today`),
    enabled: !!user?.patientId,
    refetchInterval: 60000,
  });

  const { data: insightsData } = useQuery({
    queryKey: ['insights', user?.patientId],
    queryFn: () => api.get<{ insights: any[] }>(`/patients/${user?.patientId}/insights`),
    enabled: !!user?.patientId,
  });

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 4000);
  };

  const closeConfirm = () => {
    setShowConfirmModal(false);
    setSelectedDose(null);
    confirmMutation.reset();
  };

  const confirmMutation = useMutation({
    mutationFn: ({ doseEventId, status }: { doseEventId: string; status: 'taken' | 'skipped' }) =>
      api.post(`/dose-events/${doseEventId}/confirm`, { status }),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['today-doses'] });
      queryClient.invalidateQueries({ queryKey: ['weekly-report'] });
      queryClient.invalidateQueries({ queryKey: ['daily-report'] });
      queryClient.invalidateQueries({ queryKey: ['insights'] });
      const dose = selectedDose;
      setShowConfirmModal(false);
      setSelectedDose(null);
      if (variables.status === 'taken' && dose) {
        showToast(`Got it: ${dose.medication.name} marked as taken.`);
        setDoseForSideEffects(dose);
      } else {
        showToast("OK, we've noted that you skipped it.");
      }
    },
  });

  const snoozeMutation = useMutation({
    mutationFn: ({ doseEventId, minutes }: { doseEventId: string; minutes: number }) =>
      api.post(`/dose-events/${doseEventId}/snooze`, { minutes }),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['today-doses'] });
      setShowSnoozeModal(false);
      setSelectedDose(null);
      showToast(`OK, we'll remind you again in ${variables.minutes} minutes.`);
    },
  });

  if (!user?.patientId) {
    return (
      <div className="p-4">
        <div className="card text-center py-8">
          <p className="text-xl text-gray-700">We couldn't find your medicine list.</p>
          <p className="text-gray-500 mt-2">Try signing out and back in. If it keeps happening, ask your doctor's office.</p>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-4">
        <div className="bg-red-50 text-red-800 px-4 py-4 rounded-xl">
          <p className="text-lg">We couldn't load today's medicines.</p>
          <button onClick={() => refetch()} className="btn btn-primary mt-3">
            Try again
          </button>
        </div>
      </div>
    );
  }

  const events = data.events as Dose[];
  const { total, completed, skipped, missed } = data.summary;
  const handled = completed + (skipped ?? 0);
  const allDone = total > 0 && handled === total;
  const nextDose = events.find((e) => e.status === 'pending' || e.status === 'snoozed');
  const isMissedSelection = selectedDose?.status === 'missed';

  return (
    <div className="p-4">
      {/* Greeting */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">
          {getGreeting()}, {firstName(user?.fullName)}
        </h1>
        <p className="text-gray-600 mt-1">{formatDate(data.date, 'EEEE d MMMM')}</p>
      </div>

      {/* Where the day stands, in a sentence */}
      {total > 0 && (
        <div className="card mb-6 bg-gradient-to-r from-primary-50 to-primary-100">
          <p className="text-2xl font-bold text-gray-900">
            {allDone
              ? "You're all done for today."
              : `${completed} of ${total} taken so far`}
          </p>
          <p className="text-gray-700 mt-1">
            {allDone
              ? 'Nothing else to take. See you tomorrow.'
              : nextDose
                ? `Next: ${nextDose.medication.name} at ${formatTime(nextDose.scheduledTime)}`
                : missed > 0
                  ? 'Some doses are marked as missed. If you took them, tap "Yes, I took it".'
                  : ''}
          </p>
          <div
            className="mt-3 h-3 bg-white/70 rounded-full overflow-hidden"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={handled}
            aria-label="Medicines handled today"
          >
            <div
              className="h-full bg-primary-500 rounded-full transition-all duration-500"
              style={{ width: `${total ? (handled / total) * 100 : 0}%` }}
            />
          </div>
        </div>
      )}

      {/* Dose list */}
      <div className="space-y-4">
        {events.length === 0 ? (
          <div className="card text-center py-8">
            <p className="text-xl text-gray-700">No medicines today.</p>
            <p className="text-gray-500 mt-1">Enjoy your day.</p>
          </div>
        ) : (
          events.map((dose) => (
            <DoseCard
              key={dose.id}
              {...dose}
              onTaken={() => {
                setSelectedDose(dose);
                setShowConfirmModal(true);
              }}
              onSnooze={() => {
                setSelectedDose(dose);
                setShowSnoozeModal(true);
              }}
            />
          ))
        )}
      </div>

      {/* Patterns worth knowing about. Kept below the medicines so they never push them off screen. */}
      {insightsData?.insights && insightsData.insights.length > 0 && (
        <div className="mt-8 space-y-3">
          <h2 className="text-lg font-semibold text-gray-900">Something we noticed</h2>
          {insightsData.insights.slice(0, 2).map((insight, index) => (
            <InsightCard key={index} insight={insight} audience="patient" />
          ))}
        </div>
      )}

      {/* Confirm */}
      <Modal
        isOpen={showConfirmModal}
        onClose={closeConfirm}
        title={selectedDose ? `${selectedDose.medication.name} ${selectedDose.medication.strength ?? ''}`.trim() : undefined}
      >
        <div className="text-center">
          {selectedDose && (
            <p className="text-lg font-semibold text-primary-700 mb-1">Due at {formatTime(selectedDose.scheduledTime)}</p>
          )}
          <p className="text-xl text-gray-800 mb-1">{selectedDose?.dosage}</p>
          {selectedDose?.instructions && (
            <p className="text-gray-600 mb-4">{selectedDose.instructions}</p>
          )}
          {isMissedSelection && (
            <p className="text-gray-600 mb-4">
              It's fine to tell us now. We'll mark it as taken late and let your family know you're OK.
            </p>
          )}

          {confirmMutation.isError && (
            <p role="alert" className="bg-red-50 text-red-700 rounded-xl px-3 py-2 mb-3">
              {(confirmMutation.error as Error).message}
            </p>
          )}

          <div className="space-y-3 mt-4">
            <button
              onClick={() => selectedDose && confirmMutation.mutate({ doseEventId: selectedDose.id, status: 'taken' })}
              disabled={confirmMutation.isPending}
              className="btn btn-success btn-lg w-full"
            >
              {confirmMutation.isPending ? <LoadingSpinner size="sm" className="mx-auto" /> : 'Yes, I took it'}
            </button>

            {!isMissedSelection && (
              <button
                onClick={() => selectedDose && confirmMutation.mutate({ doseEventId: selectedDose.id, status: 'skipped' })}
                disabled={confirmMutation.isPending}
                className="btn btn-secondary w-full"
              >
                I'm skipping this one
              </button>
            )}

            <button onClick={closeConfirm} className="text-gray-600 hover:text-gray-800 py-2 underline">
              Go back
            </button>
          </div>
        </div>
      </Modal>

      {/* Snooze */}
      <Modal
        isOpen={showSnoozeModal}
        onClose={() => setShowSnoozeModal(false)}
        title="Remind me again in…"
      >
        <div className="text-center">
          {snoozeMutation.isError && (
            <p role="alert" className="bg-red-50 text-red-700 rounded-xl px-3 py-2 mb-3">
              {(snoozeMutation.error as Error).message}
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            {[15, 30, 45, 60].map((minutes) => (
              <button
                key={minutes}
                onClick={() => selectedDose && snoozeMutation.mutate({ doseEventId: selectedDose.id, minutes })}
                disabled={snoozeMutation.isPending}
                className="btn btn-warning"
              >
                {minutes === 60 ? '1 hour' : `${minutes} minutes`}
              </button>
            ))}
          </div>

          <button
            onClick={() => setShowSnoozeModal(false)}
            className="text-gray-600 hover:text-gray-800 py-2 mt-4 underline"
          >
            Go back
          </button>
        </div>
      </Modal>

      {doseForSideEffects && (
        <SideEffectsModal
          isOpen
          onClose={() => setDoseForSideEffects(null)}
          doseEventId={doseForSideEffects.id}
          medicationName={doseForSideEffects.medication?.name || 'your medicine'}
        />
      )}

      {/* Small confirmation message */}
      {toast && (
        <div
          role="status"
          className="fixed left-4 right-4 bottom-24 z-50 mx-auto max-w-md bg-gray-900 text-white text-lg rounded-2xl px-5 py-4 shadow-xl animate-fade-in"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
