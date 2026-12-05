import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, downloadFile } from '../../lib/api';
import { formatDate, getAdherenceColor, firstName } from '../../lib/utils';
import LoadingSpinner from '../../components/LoadingSpinner';
import { format, subDays } from 'date-fns';

export default function CaregiverReports() {
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [exportError, setExportError] = useState('');

  // Get linked patients
  const { data: patients, isLoading: patientsLoading } = useQuery({
    queryKey: ['caregiver-patients'],
    queryFn: () => api.get<any[]>('/caregiver/patients'),
  });

  // Auto-select first patient
  useEffect(() => {
    if (patients && patients.length > 0 && !selectedPatientId) {
      setSelectedPatientId(patients[0].patientId);
    }
  }, [patients, selectedPatientId]);

  // Get weekly report for selected patient
  const { data: weeklyReport, isLoading: reportLoading, error: reportError } = useQuery({
    queryKey: ['weekly-report', selectedPatientId],
    queryFn: () => api.get<any>(`/reports/patient/${selectedPatientId}/weekly`),
    enabled: !!selectedPatientId,
  });

  const handleExport = async () => {
    if (!selectedPatientId) return;

    const startDate = format(subDays(new Date(), 30), 'yyyy-MM-dd');
    const endDate = format(new Date(), 'yyyy-MM-dd');

    setExportError('');
    try {
      await downloadFile(
        `/reports/patient/${selectedPatientId}/export?startDate=${startDate}&endDate=${endDate}&format=csv`,
        `medicine-report-${startDate}-to-${endDate}.csv`
      );
    } catch (error: any) {
      setExportError(error.message || "The download didn't work. Please try again.");
    }
  };

  if (patientsLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (!patients || patients.length === 0) {
    return (
      <div className="p-4">
        <h1 className="text-2xl font-semibold text-gray-900 mb-6">Reports</h1>
        <div className="card text-center py-8">
          <p className="text-gray-700">You're not linked to anyone yet.</p>
        </div>
      </div>
    );
  }

  const selectedPatient = patients.find((p) => p.patientId === selectedPatientId);

  return (
    <div className="p-4">
      <h1 className="text-2xl font-semibold text-gray-900 mb-6">Reports</h1>

      {/* Patient Selector */}
      {patients.length > 1 && (
        <div className="mb-6">
          <label className="block text-gray-700 font-medium mb-2">
            Whose report?
          </label>
          <select
            value={selectedPatientId || ''}
            onChange={(e) => setSelectedPatientId(e.target.value)}
            className="input"
          >
            {patients.map((patient) => (
              <option key={patient.patientId} value={patient.patientId}>
                {patient.patientName}
              </option>
            ))}
          </select>
        </div>
      )}

      {selectedPatient && (
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-gray-900">
            {selectedPatient.patientName}
          </h2>
          {selectedPatient.relationship && <p className="text-gray-600">You're {firstName(selectedPatient.patientName)}'s {selectedPatient.relationship}</p>}
        </div>
      )}

      {reportLoading ? (
        <LoadingSpinner size="lg" className="py-12" />
      ) : weeklyReport ? (
        <>
          {/* Overall Stats */}
          <div className="card mb-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">
              This week
            </h3>
            <p className="text-gray-600 mb-4">
              {formatDate(weeklyReport.startDate, 'd MMM')} – {formatDate(weeklyReport.endDate)}
            </p>

            <div className="grid grid-cols-2 gap-4 mb-4">
              <div className="rounded-xl p-4 text-center border border-gray-200">
                <p className={`text-3xl font-semibold ${getAdherenceColor(weeklyReport.adherenceRate)}`}>
                  {weeklyReport.adherenceRate}%
                </p>
                <p className="text-sm text-gray-600">of doses taken so far</p>
              </div>
              <div className="rounded-xl p-4 text-center border border-gray-200">
                <p className="text-3xl font-semibold text-gray-900">
                  {weeklyReport.total}
                </p>
                <p className="text-sm text-gray-600">doses this week</p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-2 gap-y-4 text-center">
              <div>
                <p className="text-xl font-semibold text-gray-900">{weeklyReport.taken}</p>
                <p className="text-sm text-gray-600">On time</p>
              </div>
              <div>
                <p className="text-xl font-semibold text-gray-900">{weeklyReport.takenLate}</p>
                <p className="text-sm text-gray-600">Late</p>
              </div>
              <div>
                <p className={`text-xl font-semibold ${weeklyReport.missed > 0 ? 'text-red-700' : 'text-gray-900'}`}>{weeklyReport.missed}</p>
                <p className="text-sm text-gray-600">Missed</p>
              </div>
              <div>
                <p className="text-xl font-semibold text-gray-900">{weeklyReport.skipped}</p>
                <p className="text-sm text-gray-600">Skipped</p>
              </div>
            </div>
          </div>

          {/* By Day */}
          {weeklyReport.byDay && weeklyReport.byDay.length > 0 && (
            <div className="card mb-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                Day by day
              </h3>
              <div className="space-y-3">
                {weeklyReport.byDay.map((day: any) => (
                  <div key={day.date} className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900 whitespace-nowrap">{formatDate(day.date, 'EEE d MMM')}</p>
                      <p className="text-sm text-gray-600">
                        {day.due === 0
                          ? `${day.total} to come`
                          : `${day.taken} of ${day.due} taken${day.total > day.due ? ` · ${day.total - day.due} to come` : ''}`}
                      </p>
                    </div>
                    {/* A day with nothing due yet has no rate (the API reports 100) */}
                    {day.due === 0 ? (
                      <span className="text-gray-600 shrink-0">Not yet</span>
                    ) : (
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="w-20 h-2 bg-gray-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              day.adherenceRate >= 80
                                ? 'bg-primary-600'
                                : day.adherenceRate >= 50
                                ? 'bg-amber-600'
                                : 'bg-red-600'
                            }`}
                            style={{ width: `${day.adherenceRate}%` }}
                          />
                        </div>
                        <span className="text-sm font-medium w-12 text-right">{day.adherenceRate}%</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* By Medication */}
          {weeklyReport.byMedication && weeklyReport.byMedication.length > 0 && (
            <div className="card mb-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                By medicine
              </h3>
              <div className="space-y-3">
                {weeklyReport.byMedication.map((med: any, index: number) => (
                  <div key={index} className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-gray-900">{med.name}</p>
                      <p className="text-sm text-gray-600">
                        {med.taken} of {med.due} taken
                      </p>
                    </div>
                    <span className={`text-lg font-semibold ${getAdherenceColor(med.adherenceRate)}`}>
                      {med.adherenceRate}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Export Button */}
          <button
            onClick={handleExport}
            className="btn btn-secondary w-full"
          >
            Download the last 30 days (spreadsheet)
          </button>
          {exportError && <p role="alert" className="text-red-700 mt-2">{exportError}</p>}
        </>
      ) : (
        <div className="card text-center py-8">
          <p className="text-gray-600">
            {(reportError as any)?.status === 403
              ? 'This person has chosen not to share their history with you.'
              : 'Nothing to show yet.'}
          </p>
        </div>
      )}
    </div>
  );
}
