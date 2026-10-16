import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { classNames, getStatusText, formatTime, firstName } from '../../lib/utils';
import { useAuthStore } from '../../stores/auth';
import LoadingSpinner from '../../components/LoadingSpinner';

export default function CaregiverDashboard() {
  // Get linked patients
  const { data: patients, isLoading: patientsLoading } = useQuery({
    queryKey: ['caregiver-patients'],
    queryFn: () => api.get<any[]>('/caregiver/patients'),
  });

  // Get recent alerts
  const { data: alerts } = useQuery({
    queryKey: ['caregiver-alerts', 'recent'],
    queryFn: () => api.get<any[]>('/caregiver/alerts?limit=20'),
    refetchInterval: 60000,
  });
  const { user } = useAuthStore();

  // An alert stops being urgent once someone has looked at it, or once the dose was taken after all
  const unacknowledgedAlerts = alerts?.filter((a) => !a.acknowledged && !['completed', 'skipped'].includes(a.doseEvent?.status)) || [];

  if (patientsLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  return (
    <div className="p-4">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Hi {firstName(user?.fullName)}</h1>

      {/* Alerts Summary */}
      {unacknowledgedAlerts.length > 0 && (
        <Link to="/caregiver/alerts" className="block mb-6">
          <div className="card bg-red-50 border-l-4 border-l-red-500">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-lg font-semibold text-red-800">
                  {unacknowledgedAlerts.length === 1
                    ? '1 missed dose needs a look'
                    : `${unacknowledgedAlerts.length} missed doses need a look`}
                </p>
                <p className="text-red-700 text-sm">
                  Tap to see which ones
                </p>
              </div>
              <span className="text-3xl" aria-hidden="true">🔔</span>
            </div>
          </div>
        </Link>
      )}

      {/* Patients */}
      <h2 className="text-lg font-semibold text-gray-900 mb-4">Today</h2>

      {patients?.length === 0 ? (
        <div className="card text-center py-8">
          <p className="text-gray-700">You're not linked to anyone yet.</p>
          <p className="text-gray-500 mt-1">Their doctor can add you as a family contact.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {patients?.map((patient) => (
            <PatientCard key={patient.patientId} patient={patient} />
          ))}
        </div>
      )}
    </div>
  );
}

function PatientCard({ patient }: { patient: any }) {
  // Get patient's today status
  const { data: todayStatus, isLoading, error } = useQuery({
    queryKey: ['caregiver-patient-today', patient.patientId],
    queryFn: () => api.get<any>(`/caregiver/patients/${patient.patientId}/today`),
    refetchInterval: 60000,
  });
  const name = firstName(patient.patientName);

  return (
    <div className="card">
      <div className="flex items-start justify-between mb-4">
        <div>
          <h3 className="text-xl font-bold text-gray-900">{patient.patientName}</h3>
          {patient.relationship && <p className="text-gray-500">You're their {patient.relationship}</p>}
        </div>
        {patient.isPrimary && (
          <span className="badge bg-primary-100 text-primary-800">Main contact</span>
        )}
      </div>

      {isLoading ? (
        <LoadingSpinner size="sm" className="py-4" />
      ) : todayStatus ? (
        <>
          <p className="text-gray-800 mb-3">
            {todayStatus.summary.total === 0
              ? `${name} has no medicines today.`
              : todayStatus.summary.missed > 0
                ? `${name} has missed ${todayStatus.summary.missed} so far today.`
                : todayStatus.summary.pending === 0
                  ? `${name} has taken everything for today.`
                  : `${name} is on track today.`}
          </p>
          {/* Summary */}
          <div className="grid grid-cols-3 gap-2 mb-4">
            <div className="bg-green-50 rounded-xl p-3 text-center">
              <p className="text-2xl font-bold text-green-600">
                {todayStatus.summary.completed}
              </p>
              <p className="text-xs text-green-700">Taken</p>
            </div>
            <div className="bg-blue-50 rounded-xl p-3 text-center">
              <p className="text-2xl font-bold text-blue-600">
                {todayStatus.summary.pending}
              </p>
              <p className="text-xs text-blue-700">Still to take</p>
            </div>
            <div className="bg-red-50 rounded-xl p-3 text-center">
              <p className="text-2xl font-bold text-red-600">
                {todayStatus.summary.missed}
              </p>
              <p className="text-xs text-red-700">Missed</p>
            </div>
          </div>

          {/* Today's events */}
          {todayStatus.events.length > 0 && (
            <div className="space-y-2">
              {todayStatus.events.map((event: any) => (
                <div
                  key={event.id}
                  className={classNames(
                    'flex items-center justify-between p-2 rounded-lg text-sm',
                    event.status === 'completed' && 'bg-green-50',
                    event.status === 'missed' && 'bg-red-50',
                    (event.status === 'pending' || event.status === 'snoozed' || event.status === 'skipped') && 'bg-gray-50'
                  )}
                >
                  <div>
                    <span className="font-medium">{event.medication}</span>
                    <span className="text-gray-500 ml-2">{formatTime(event.time)}</span>
                  </div>
                  <span
                    className={classNames(
                      'text-xs px-2 py-1 rounded-full',
                      event.status === 'completed' && 'bg-green-200 text-green-800',
                      event.status === 'missed' && 'bg-red-200 text-red-800',
                      (event.status === 'pending' || event.status === 'snoozed' || event.status === 'skipped') && 'bg-gray-200 text-gray-800'
                    )}
                  >
                    {getStatusText(event.adherenceStatus || event.status)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="text-gray-600 text-center py-4">
          {(error as any)?.status === 403
            ? `${name} has chosen not to share their daily check-ins.`
            : "We couldn't load today's check-ins. Please try again in a moment."}
        </p>
      )}

      {/* Contact button */}
      {patient.patientPhone && (
        <a
          href={`tel:${patient.patientPhone}`}
          className="btn btn-primary w-full mt-4"
        >
          Call {name}
        </a>
      )}
    </div>
  );
}
