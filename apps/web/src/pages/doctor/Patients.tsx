import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import LoadingSpinner from '../../components/LoadingSpinner';
import AdherenceScore from '../../components/AdherenceScore';
import { classNames } from '../../lib/utils';

interface PatientStats {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  adherenceScore: number;
  riskLevel: 'good' | 'warning' | 'danger';
  totalDoses: number;
  completedDoses: number;
}

interface DashboardData {
  patients: PatientStats[];
  summary: {
    total: number;
    atRisk: number;
    needsAttention: number;
    onTrack: number;
  };
}

export default function DoctorPatients() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['doctor-dashboard'],
    queryFn: () => api.get<DashboardData>('/doctor/dashboard'),
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-4">
        <div className="bg-red-50 text-red-800 px-4 py-4 rounded-xl">
          <p>We couldn't load your patient list.</p>
          <button onClick={() => refetch()} className="btn btn-primary mt-3">Try again</button>
        </div>
      </div>
    );
  }

  const summary = data?.summary;
  const patients = data?.patients || [];

  return (
    <div className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-semibold text-gray-900">Your patients</h1>
        <Link to="/doctor/patients/new" className="btn btn-primary">
          + Add patient
        </Link>
      </div>

      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
          {[
            { label: 'At risk', value: summary.atRisk, dot: 'bg-red-700' },
            { label: 'Needs attention', value: summary.needsAttention, dot: 'bg-amber-600' },
            { label: 'On track', value: summary.onTrack, dot: 'bg-primary-600' },
            { label: 'All patients', value: summary.total, dot: '' },
          ].map((stat) => (
            <div key={stat.label} className="card">
              <div className="text-3xl font-semibold text-gray-900">{stat.value}</div>
              <div className="mt-1 flex items-center gap-2 text-gray-700">
                {stat.dot && <span className={classNames('w-2.5 h-2.5 rounded-full', stat.dot)} aria-hidden="true" />}
                {stat.label}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Patient List */}
      <h2 className="text-lg font-semibold text-gray-900 mb-4">All patients</h2>

      {patients.length === 0 ? (
        <div className="card text-center py-8">
          <p className="text-gray-600">No patients yet. Use "Add patient" to register the first one.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {patients.map((patient) => (
            <Link
              key={patient.id}
              to={`/doctor/patients/${patient.id}`}
              className="card block hover:border-gray-400 transition-colors"
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex-1">
                  <h3 className="text-lg font-semibold text-gray-900">
                    {patient.fullName}
                  </h3>
                  <p className="text-gray-600">{patient.email}</p>
                  <p className="text-sm text-gray-600 mt-1">
                    {patient.completedDoses}/{patient.totalDoses} doses this week
                  </p>
                </div>
                <AdherenceScore
                  score={patient.adherenceScore}
                  riskLevel={patient.riskLevel}
                  size="sm"
                />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
