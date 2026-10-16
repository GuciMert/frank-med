import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { formatDateTime, formatDate, formatTime, classNames } from '../../lib/utils';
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
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Alerts</h1>

      {/* Unacknowledged */}
      {unacknowledged.length > 0 && (
        <div className="mb-8">
          <h2 className="text-lg font-semibold text-red-700 mb-4">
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
          <span className="text-4xl mb-4 block" aria-hidden="true">✓</span>
          <p className="text-xl text-gray-700">Nothing to worry about</p>
          <p className="text-gray-500 mt-1">No missed doses so far.</p>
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
            <div className="bg-red-50 rounded-xl p-4 mb-4">
              <h3 className="font-semibold text-red-800 mb-2">
                {selectedAlert.title}
              </h3>
              <p className="text-red-700">{selectedAlert.body}</p>
            </div>

            {selectedAlert.doseEvent && (
              <div className="mb-4">
                {takenLater(selectedAlert) && (
                  <p className="bg-green-50 text-green-800 rounded-xl px-3 py-2 mb-3">
                    {selectedAlert.doseEvent?.status === 'skipped'
                      ? 'Update: they chose to skip this dose.'
                      : 'Good news: this dose was marked as taken later.'}
                  </p>
                )}
                <h4 className="font-medium text-gray-900 mb-2">Details</h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Who</span>
                    <span>{selectedAlert.doseEvent.patientName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Medicine</span>
                    <span>
                      {selectedAlert.doseEvent.medicationName}{' '}
                      {selectedAlert.doseEvent.medicationStrength}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Was due</span>
                    <span>
                      {formatDate(selectedAlert.doseEvent.scheduledDate, 'EEE d MMM')} at{' '}
                      {formatTime(selectedAlert.doseEvent.scheduledTime)}
                      <span className="block text-xs text-gray-500 text-right">their local time</span>
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="text-sm text-gray-500 mb-4">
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
              <div className="bg-green-50 rounded-xl p-3 text-center">
                <p className="text-green-700">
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
        'card w-full text-left transition-all',
        acknowledged
          ? 'bg-gray-50 border-gray-200'
          : 'bg-red-50 border-l-4 border-l-red-500 hover:bg-red-100'
      )}
    >
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <p className={classNames(
            'font-semibold',
            acknowledged ? 'text-gray-600' : 'text-red-800'
          )}>
            {alert.doseEvent?.patientName || 'Patient'}
          </p>
          <p className={classNames(
            'text-sm mt-1',
            acknowledged ? 'text-gray-500' : 'text-red-700'
          )}>
            {alert.body}
          </p>
          <p className="text-xs text-gray-400 mt-2">
            {formatDateTime(alert.createdAt)}
          </p>
        </div>
        {acknowledged && (
          <span className="text-green-600 text-xl" aria-label="Done">✓</span>
        )}
      </div>
    </button>
  );
}
