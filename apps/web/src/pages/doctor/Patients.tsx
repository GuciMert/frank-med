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
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Your patients</h1>
        <Link to="/doctor/patients/new" className="btn btn-primary">
          + Add patient
        </Link>
      </div>

      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-2 gap-3 mb-6">
          <div className="card bg-red-50 border-red-200">
            <div className="text-3xl font-bold text-red-600">{summary.atRisk}</div>
            <div className="text-sm text-red-700">At Risk</div>
          </div>
          <div className="card bg-yellow-50 border-yellow-200">
            <div className="text-3xl font-bold text-yellow-600">{summary.needsAttention}</div>
            <div className="text-sm text-yellow-700">Needs Attention</div>
          </div>
          <div className="card bg-green-50 border-green-200">
            <div className="text-3xl font-bold text-green-600">{summary.onTrack}</div>
            <div className="text-sm text-green-700">On Track</div>
          </div>
          <div className="card bg-gray-50">
            <div className="text-3xl font-bold text-gray-600">{summary.total}</div>
            <div className="text-sm text-gray-700">Total Patients</div>
          </div>
        </div>
      )}

      {/* Patient List */}
      <h2 className="text-lg font-semibold text-gray-900 mb-4">All patients</h2>

      {patients.length === 0 ? (
        <div className="card text-center py-8">
          <p className="text-gray-500">No patients yet. Use "Add patient" to register the first one.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {patients.map((patient) => (
            <Link
              key={patient.id}
              to={`/doctor/patients/${patient.id}`}
              className={classNames(
                'card block hover:shadow-md transition-all',
                patient.riskLevel === 'danger' ? 'border-l-4 border-l-red-500' :
                patient.riskLevel === 'warning' ? 'border-l-4 border-l-yellow-500' :
                'border-l-4 border-l-green-500'
              )}
            >
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <h3 className="text-lg font-semibold text-gray-900">
                    {patient.fullName}
                  </h3>
                  <p className="text-gray-500 text-sm">{patient.email}</p>
                  <p className="text-sm text-gray-600 mt-1">
                    {patient.completedDoses}/{patient.totalDoses} doses this week
                  </p>
                </div>
                <AdherenceScore
                  score={patient.adherenceScore}
                  riskLevel={patient.riskLevel}
                  size="sm"
                  showLabel={false}
                />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
