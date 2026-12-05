import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { formatDateTime, formatDate, formatTime, classNames } from '../../lib/utils';
import { Check } from 'lucide-react';
import LoadingSpinner from '../../components/LoadingSpinner';
import Modal from '../../components/Modal';

export default function CaregiverAlerts() {
  const queryClient = useQueryClient();
  const [selectedAlert, setSelectedAlert] = useState<any>(null);
  const [showModal, setShowModal] = useState(false);

  const { data: alerts, isLoading } = useQuery({
    queryKey: ['caregiver-alerts', 'all'],
    queryFn: () => api.get<any[]>('/caregiver/alerts?limit=50'),
  });

  const acknowledgeMutation = useMutation({
    mutationFn: (alertId: string) =>
      api.post(`/caregiver/alerts/${alertId}/acknowledge`, {}),
    onSuccess: () => {
      // Matches both the dashboard ('recent') and this page ('all')
      queryClient.invalidateQueries({ queryKey: ['caregiver-alerts'] });
      setShowModal(false);
      setSelectedAlert(null);
    },
  });

  const handleAlertClick = (alert: any) => {
    setSelectedAlert(alert);
    setShowModal(true);
  };

  const handleAcknowledge = () => {
    if (selectedAlert) {
      acknowledgeMutation.mutate(selectedAlert.id);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  // Resolved by the patient: taken late, or a deliberate skip
  const takenLater = (a: any) => ['completed', 'skipped'].includes(a.doseEvent?.status);
  const unacknowledged = alerts?.filter((a) => !a.acknowledged && !takenLater(a)) || [];
  const acknowledged = alerts?.filter((a) => a.acknowledged || takenLater(a)) || [];

  return (
    <div className="p-4">
      <h1 className="text-2xl font-semibold text-gray-900 mb-6">Alerts</h1>

      {/* Unacknowledged */}
      {unacknowledged.length > 0 && (
        <div className="mb-8">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">
            Needs a look ({unacknowledged.length})
          </h2>
          <div className="space-y-3">
            {unacknowledged.map((alert) => (
              <AlertCard
                key={alert.id}
                alert={alert}
                onClick={() => handleAlertClick(alert)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Acknowledged */}
      {acknowledged.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold text-gray-600 mb-4">
            Earlier ({acknowledged.length})
          </h2>
          <div className="space-y-3">
            {acknowledged.map((alert) => (
              <AlertCard
                key={alert.id}
                alert={alert}
                onClick={() => handleAlertClick(alert)}
                acknowledged
              />
            ))}
          </div>
        </div>
      )}

      {alerts?.length === 0 && (
        <div className="card text-center py-12">
          <Check size={32} strokeWidth={1.75} className="mx-auto mb-4 text-primary-700" aria-hidden="true" />
          <p className="text-xl text-gray-900">No alerts right now</p>
          <p className="text-gray-600 mt-1">You'll see one here if a dose is missed.</p>
        </div>
      )}

      {/* Alert Detail Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title="Missed dose"
      >
        {selectedAlert && (
          <div>
            <div className="bg-gray-100 rounded-xl p-4 mb-4">
              <h3 className="font-semibold text-gray-900 mb-2">
                {selectedAlert.title}
              </h3>
              <p className="text-gray-700">{selectedAlert.body}</p>
            </div>

            {selectedAlert.doseEvent && (
              <div className="mb-4">
                {takenLater(selectedAlert) && (
                  <p className="bg-primary-50 text-primary-800 rounded-xl px-3 py-2 mb-3">
                    {selectedAlert.doseEvent?.status === 'skipped'
                      ? 'Update: they chose to skip this dose.'
                      : 'Good news: this dose was marked as taken later.'}
                  </p>
                )}
                <h4 className="font-medium text-gray-900 mb-2">Details</h4>
                <div className="space-y-2">
                  <div className="flex justify-between gap-3">
                    <span className="text-gray-600">Who</span>
                    <span>{selectedAlert.doseEvent.patientName}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-gray-600">Medicine</span>
                    <span>
                      {selectedAlert.doseEvent.medicationName}{' '}
                      {selectedAlert.doseEvent.medicationStrength}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-gray-600">Was due</span>
                    <span>
                      {formatDate(selectedAlert.doseEvent.scheduledDate, 'EEE d MMM')} at{' '}
                      {formatTime(selectedAlert.doseEvent.scheduledTime)}
                      <span className="block text-sm text-gray-600 text-right">their local time</span>
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="text-gray-600 mb-4">
              Sent {formatDateTime(selectedAlert.createdAt)}
            </div>

            {!selectedAlert.acknowledged ? (
              <div className="space-y-3">
                <button
                  onClick={handleAcknowledge}
                  disabled={acknowledgeMutation.isPending}
                  className="btn btn-primary w-full"
                >
                  {acknowledgeMutation.isPending ? (
                    <LoadingSpinner size="sm" className="mx-auto" />
                  ) : (
                    "I've checked on them"
                  )}
                </button>
                <button
                  onClick={() => setShowModal(false)}
                  className="btn btn-secondary w-full"
                >
                  Close
                </button>
              </div>
            ) : (
              <div className="bg-primary-50 rounded-xl p-3 text-center">
                <p className="text-primary-700">
                  {selectedAlert.acknowledgedAt
                    ? `You checked on this at ${formatDateTime(selectedAlert.acknowledgedAt)}`
                    : "They've since marked it as taken. Nothing for you to do."}
                </p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

function AlertCard({
  alert,
  onClick,
  acknowledged = false,
}: {
  alert: any;
  onClick: () => void;
  acknowledged?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={classNames(
        'card w-full text-left transition-colors',
        acknowledged ? 'bg-gray-50' : 'border-2 border-red-700 hover:bg-gray-100'
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1">
          <p className={classNames('font-semibold', acknowledged ? 'text-gray-700' : 'text-gray-900')}>
            {alert.doseEvent?.patientName || 'Patient'}
          </p>
          <p className="text-gray-700 mt-1">{alert.body}</p>
          <p className="text-sm text-gray-600 mt-2">{formatDateTime(alert.createdAt)}</p>
        </div>
        {acknowledged && (
          <Check size={24} strokeWidth={1.75} className="text-primary-700 shrink-0" aria-label="Done" />
        )}
      </div>
    </button>
  );
}
