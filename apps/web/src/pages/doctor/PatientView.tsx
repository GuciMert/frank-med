import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { getFrequencyDisplay, formatTime, formatDate, classNames } from '../../lib/utils';
import LoadingSpinner from '../../components/LoadingSpinner';
import AdherenceScore from '../../components/AdherenceScore';
import InsightCard from '../../components/InsightCard';
import VitalsInput from '../../components/VitalsInput';
import ExportReport from '../../components/ExportReport';

export default function DoctorPatientView() {
  const { patientId } = useParams<{ patientId: string }>();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'overview' | 'vitals' | 'side-effects' | 'history'>('overview');
  const [showVitalsModal, setShowVitalsModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);

  // Get patient details
  const { data: patient, isLoading: patientLoading } = useQuery({
    queryKey: ['patient', patientId],
    queryFn: () => api.get<any>(`/patients/${patientId}`),
    enabled: !!patientId,
  });

  // Get prescriptions
  const { data: prescriptions, isLoading: prescriptionsLoading } = useQuery({
    queryKey: ['prescriptions', patientId],
    queryFn: () => api.get<any[]>(`/prescriptions/patient/${patientId}`),
    enabled: !!patientId,
  });

  // Get adherence score
  const { data: adherenceData } = useQuery({
    queryKey: ['adherence-score', patientId],
    queryFn: () => api.get<any>(`/patients/${patientId}/adherence-score?days=7`),
    enabled: !!patientId,
  });

  // Get insights
  const { data: insightsData } = useQuery({
    queryKey: ['insights', patientId],
    queryFn: () => api.get<{ insights: any[] }>(`/patients/${patientId}/insights`),
    enabled: !!patientId,
  });

  // Get vitals
  const { data: vitalsData } = useQuery({
    queryKey: ['vitals', patientId],
    queryFn: () => api.get<any>(`/patients/${patientId}/vitals`),
    enabled: !!patientId && activeTab === 'vitals',
  });

  // Get side effects
  const { data: sideEffectsData } = useQuery({
    queryKey: ['side-effects', patientId],
    queryFn: () => api.get<any>(`/patients/${patientId}/side-effects`),
    enabled: !!patientId && activeTab === 'side-effects',
  });

  // Get drug interactions
  const { data: interactionsData } = useQuery({
    queryKey: ['interactions', patientId],
    queryFn: () => api.get<any>(`/patients/${patientId}/interactions`),
    enabled: !!patientId,
  });

  // Discontinue prescription
  const discontinueMutation = useMutation({
    mutationFn: (prescriptionId: string) =>
      api.delete(`/prescriptions/${prescriptionId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['prescriptions', patientId] });
      queryClient.invalidateQueries({ queryKey: ['interactions', patientId] });
    },
  });

  const handleDiscontinue = (prescriptionId: string, medicationName: string) => {
    if (confirm(`Stop ${medicationName}? Any doses still waiting today will be cancelled.`)) {
      discontinueMutation.mutate(prescriptionId);
    }
  };

  if (patientLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (!patient) {
    return (
      <div className="p-4">
        <div className="card text-center py-8">
          <p className="text-gray-500">We couldn't find this patient. They may have been removed, or the link is wrong.</p>
        </div>
      </div>
    );
  }

  const activePrescriptions = prescriptions?.filter((p) => p.isActive) || [];
  const inactivePrescriptions = prescriptions?.filter((p) => !p.isActive) || [];

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'vitals', label: 'Vitals' },
    { id: 'side-effects', label: 'Side Effects' },
    { id: 'history', label: 'History' },
  ];

  return (
    <div className="p-4">
      {/* Back link */}
      <Link
        to="/doctor/patients"
        className="text-primary-600 hover:text-primary-700 mb-4 inline-block"
      >
        ← Back to patients
      </Link>

      {/* Patient header */}
      <div className="card mb-4">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{patient.user?.fullName}</h1>
            <p className="text-gray-500">{patient.user?.email}</p>
            {patient.dateOfBirth && (
              <p className="text-sm text-gray-500 mt-1">DOB: {patient.dateOfBirth}</p>
            )}
          </div>
          {adherenceData && (
            <AdherenceScore
              score={adherenceData.score}
              riskLevel={adherenceData.riskLevel}
              size="md"
            />
          )}
        </div>

        {patient.healthConditions && patient.healthConditions.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-3">
            {patient.healthConditions.map((condition: string, i: number) => (
              <span
                key={i}
                className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-sm"
              >
                {condition}
              </span>
            ))}
          </div>
        )}
      </div>

      {discontinueMutation.isError && (
        <div role="alert" className="bg-red-50 text-red-700 px-4 py-3 rounded-xl mb-4">
          {(discontinueMutation.error as Error).message || "That medicine wasn't stopped. Please try again."}
        </div>
      )}

      {/* Drug Interactions Warning */}
      {interactionsData?.interactions && interactionsData.interactions.length > 0 && (
        <div className="card mb-4 bg-red-50 border-red-200">
          <h3 className="font-semibold text-red-800 mb-2">Some of these medicines interact</h3>
          <div className="space-y-2">
            {interactionsData.interactions.map((interaction: any, i: number) => (
              <div key={i} className="text-sm">
                <span className={classNames(
                  'inline-block px-2 py-0.5 rounded text-xs font-medium mr-2',
                  interaction.severity === 'contraindicated' ? 'bg-red-600 text-white' :
                  interaction.severity === 'major' ? 'bg-red-500 text-white' :
                  interaction.severity === 'moderate' ? 'bg-yellow-500 text-white' :
                  'bg-gray-500 text-white'
                )}>
                  {interaction.severity}
                </span>
                <strong>{interaction.medication1}</strong> + <strong>{interaction.medication2}</strong>
                <p className="text-red-700 mt-1">{interaction.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Insights */}
      {insightsData?.insights && insightsData.insights.length > 0 && (
        <div className="mb-4 space-y-2">
          {insightsData.insights.slice(0, 2).map((insight, i) => (
            <InsightCard key={i} insight={insight} />
          ))}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 mb-4 overflow-x-auto">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={classNames(
              'px-4 py-2 rounded-lg font-medium whitespace-nowrap',
              activeTab === tab.id
                ? 'bg-primary-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <>
          {/* Add prescription button */}
          <Link
            to={`/doctor/patients/${patientId}/prescriptions/new`}
            className="btn btn-primary w-full mb-6"
          >
            + Add a prescription
          </Link>

          {/* Active prescriptions */}
          <h2 className="text-lg font-semibold text-gray-900 mb-4">
            Active Prescriptions ({activePrescriptions.length})
          </h2>

          {prescriptionsLoading ? (
            <LoadingSpinner size="md" className="py-4" />
          ) : activePrescriptions.length === 0 ? (
            <div className="card text-center py-6 mb-6">
              <p className="text-gray-500">No active prescriptions</p>
            </div>
          ) : (
            <div className="space-y-4 mb-6">
              {activePrescriptions.map((rx) => (
                <div key={rx.id} className="card">
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <h3 className="font-semibold text-gray-900">
                        {rx.medicationName} {rx.medicationStrength}
                      </h3>
                      <p className="text-gray-600">{rx.dosage}</p>
                      <p className="text-sm text-gray-500">
                        {getFrequencyDisplay(rx.frequency)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Link
                        to={`/doctor/prescriptions/${rx.id}/edit`}
                        className="text-primary-600 hover:text-primary-700 text-sm"
                      >
                        Edit
                      </Link>
                      <button
                        onClick={() => handleDiscontinue(rx.id, rx.medicationName)}
                        className="text-red-600 hover:text-red-700 text-sm"
                      >
                        Stop
                      </button>
                    </div>
                  </div>

                  {rx.instructions && (
                    <p className="text-sm text-gray-500 mb-2">{rx.instructions}</p>
                  )}

                  {rx.clinicalNotes && (
                    <p className="text-sm text-yellow-700 bg-yellow-50 p-2 rounded mb-2">
                      Note: {rx.clinicalNotes}
                    </p>
                  )}

                  {rx.schedules && rx.schedules.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {rx.schedules.map((schedule: any) => (
                        <span
                          key={schedule.id}
                          className="bg-gray-100 text-gray-700 px-2 py-1 rounded text-sm"
                        >
                          {formatTime(schedule.time)}
                        </span>
                      ))}
                    </div>
                  )}

                  <p className="text-xs text-gray-400 mt-3">
                    Started: {formatDate(rx.startDate)}
                    {rx.endDate && ` | Ends: ${formatDate(rx.endDate)}`}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Inactive prescriptions */}
          {inactivePrescriptions.length > 0 && (
            <>
              <h2 className="text-lg font-semibold text-gray-500 mb-4">
                Discontinued ({inactivePrescriptions.length})
              </h2>
              <div className="space-y-3">
                {inactivePrescriptions.map((rx) => (
                  <div key={rx.id} className="card bg-gray-50 opacity-75">
                    <h3 className="font-medium text-gray-600">
                      {rx.medicationName} {rx.medicationStrength}
                    </h3>
                    <p className="text-sm text-gray-500">
                      {rx.startDate} to {rx.endDate || 'ongoing'}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {activeTab === 'vitals' && (
        <div>
          <button
            onClick={() => setShowVitalsModal(true)}
            className="btn btn-primary w-full mb-4"
          >
            + Add a reading
          </button>

          {vitalsData?.latest && Object.keys(vitalsData.latest).length > 0 ? (
            <div className="grid grid-cols-2 gap-3">
              {Object.entries(vitalsData.latest).map(([type, data]: [string, any]) => (
                <div
                  key={type}
                  className={classNames(
                    'card',
                    data.isNormal ? 'bg-green-50' : 'bg-red-50'
                  )}
                >
                  <div className="text-sm text-gray-500 capitalize">
                    {type.replace(/_/g, ' ')}
                  </div>
                  <div className="text-2xl font-bold">
                    {data.value}
                  </div>
                  <div className="text-xs text-gray-400">
                    {formatDate(data.measuredAt, 'MMM d, HH:mm')}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="card text-center py-8">
              <p className="text-gray-500">No vitals recorded</p>
            </div>
          )}
        </div>
      )}

      {activeTab === 'side-effects' && (
        <div>
          {sideEffectsData?.sideEffects && sideEffectsData.sideEffects.length > 0 ? (
            <div className="space-y-3">
              {sideEffectsData.sideEffects.map((se: any) => (
                <div key={se.id} className="card">
                  <div className="flex justify-between items-start mb-2">
                    <span className="font-medium">{se.medicationName}</span>
                    {se.severity !== 'none' && <span className={classNames(
                      'text-xs px-2 py-1 rounded',
                      se.severity === 'severe' ? 'bg-red-100 text-red-700' :
                      se.severity === 'moderate' ? 'bg-yellow-100 text-yellow-700' :
                      'bg-green-100 text-green-700'
                    )}>
                      {se.severity}
                    </span>}
                  </div>
                  <div className="flex flex-wrap gap-1 mb-2">
                    {se.effects.includes('none') ? (
                      <span className="text-green-700 text-sm">Reported feeling fine</span>
                    ) : se.effects.map((effect: string, i: number) => (
                      <span key={i} className="bg-gray-100 px-2 py-1 rounded text-sm">
                        {effect.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                  {se.notes && <p className="text-sm text-gray-600">{se.notes}</p>}
                  <p className="text-xs text-gray-400 mt-2">
                    {formatDate(se.reportedAt, 'MMM d, yyyy HH:mm')}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="card text-center py-8">
              <p className="text-gray-500">No side effects reported</p>
            </div>
          )}
        </div>
      )}

      {activeTab === 'history' && (
        <div>
          <button
            onClick={() => setShowExportModal(true)}
            className="btn btn-primary w-full mb-4"
          >
            Download a report
          </button>
          <div className="card text-center py-8">
            <p className="text-gray-500">Download a PDF or spreadsheet of which doses were taken, for any date range.</p>
          </div>
        </div>
      )}

      {/* Vitals Modal */}
      {patientId && (
        <VitalsInput
          isOpen={showVitalsModal}
          onClose={() => setShowVitalsModal(false)}
          patientId={patientId}
        />
      )}

      {/* Export Report Modal */}
      {patientId && patient?.user?.fullName && (
        <ExportReport
          isOpen={showExportModal}
          onClose={() => setShowExportModal(false)}
          patientId={patientId}
          patientName={patient.user.fullName}
        />
      )}
    </div>
  );
}
