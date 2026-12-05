import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { Bell, ChevronRight } from 'lucide-react';
import { format } from 'date-fns';
import { classNames, getStatusText, formatTime, firstName } from '../../lib/utils';
import LoadingSpinner from '../../components/LoadingSpinner';
import DoseSlots from '../../components/DoseSlots';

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
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-gray-900">Today</h1>
        <p className="text-gray-600 mt-1">{format(new Date(), 'EEEE d MMMM')}</p>
      </div>

      {/* Alerts Summary */}
      {unacknowledgedAlerts.length > 0 && (
        <Link to="/caregiver/alerts" className="card mb-6 flex items-center gap-3 border-2 border-red-700 hover:bg-gray-100 transition-colors">
          <Bell size={24} strokeWidth={1.75} className="text-red-700 shrink-0" aria-hidden="true" />
          <div className="flex-1">
            <p className="text-lg font-semibold text-gray-900">
              {unacknowledgedAlerts.length === 1
                ? '1 missed dose needs a look'
                : `${unacknowledgedAlerts.length} missed doses need a look`}
            </p>
            <p className="text-gray-600">Tap to see which ones</p>
          </div>
          <ChevronRight size={24} strokeWidth={1.75} className="text-gray-500 shrink-0" aria-hidden="true" />
        </Link>
      )}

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
      <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
        <div>
          <h3 className="text-xl font-semibold text-gray-900">{patient.patientName}</h3>
          {patient.relationship && <p className="text-gray-600">You're {name}'s {patient.relationship}</p>}
        </div>
        {patient.isPrimary && (
          <span className="badge bg-gray-100 text-gray-800 whitespace-nowrap">Main contact</span>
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
                ? `${name} has missed ${todayStatus.summary.missed} ${todayStatus.summary.missed === 1 ? 'dose' : 'doses'} so far today.`
                : todayStatus.summary.pending === 0
                  ? `${name} has taken everything for today.`
                  : `${name} is on track today.`}
          </p>
          {/* The same pill box Frank sees */}
          <div className="mb-2">
            <DoseSlots doses={todayStatus.events.map((e: any) => ({ time: e.time, status: e.status }))} />
          </div>
          <p className="text-gray-600 mb-4">
            {todayStatus.summary.completed} taken · {todayStatus.summary.pending} still to take · {todayStatus.summary.missed} missed
          </p>

          {/* Today's events */}
          {todayStatus.events.length > 0 && (
            <div>
              {todayStatus.events.map((event: any) => (
                <div
                  key={event.id}
                  className="flex items-center justify-between gap-3 py-2 border-b border-gray-200 last:border-b-0"
                >
                  <div>
                    <span className="font-medium text-gray-900">{event.medication}</span>
                    <span className="text-gray-600 ml-2">{formatTime(event.time)}</span>
                  </div>
                  <span
                    className={classNames(
                      'badge whitespace-nowrap',
                      event.status === 'completed' && 'badge-completed',
                      event.status === 'missed' && 'badge-missed',
                      (event.status === 'pending' || event.status === 'snoozed' || event.status === 'skipped') && 'badge-pending'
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
