import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from './stores/auth';
import { useSettingsStore } from './stores/settings';
import { useEffect } from 'react';
import LoginPage from './pages/LoginPage';
import PatientTodayPage from './pages/patient/TodayPage';
import PatientHistoryPage from './pages/patient/HistoryPage';
import PatientProfilePage from './pages/patient/ProfilePage';
import PatientConsentManagement from './pages/patient/ConsentManagement';
import CaregiverDashboard from './pages/caregiver/Dashboard';
import CaregiverAlerts from './pages/caregiver/Alerts';
import CaregiverReports from './pages/caregiver/Reports';
import DoctorPatients from './pages/doctor/Patients';
import DoctorPrescriptionForm from './pages/doctor/PrescriptionForm';
import DoctorPatientView from './pages/doctor/PatientView';
import DoctorAddPatient from './pages/doctor/AddPatient';
import Layout from './components/Layout';
import { FullPageLoader } from './components/LoadingSpinner';
import { setupPushNotifications } from './lib/push-notifications';

function ProtectedRoute({ children, allowedRoles }: { children: React.ReactNode; allowedRoles?: string[] }) {
  const { user, token, isChecking } = useAuthStore();
  const location = useLocation();

  if (!user && isChecking) {
    return <FullPageLoader />;
  }

  if (!token || !user) {
    // Remember where they were going so we can send them back after signing in
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (allowedRoles && !allowedRoles.some((role) => user.roles.includes(role))) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

function RoleBasedRedirect() {
  const { user, isChecking } = useAuthStore();

  if (!user && isChecking) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace />;

  if (user.roles.includes('patient')) {
    return <Navigate to="/today" replace />;
  }
  if (user.roles.includes('caregiver')) {
    return <Navigate to="/caregiver" replace />;
  }
  if (user.roles.includes('doctor') || user.roles.includes('pharmacist')) {
    return <Navigate to="/doctor/patients" replace />;
  }

  // Signed in but with no role we know. Sending them to /login just bounced
  // them straight back here, forever.
  return <NoAccess />;
}

function NoAccess() {
  const logout = useAuthStore((s) => s.logout);
  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="card max-w-md text-center">
        <h1 className="text-2xl font-semibold text-gray-900 mb-2">Your account isn't set up yet</h1>
        <p className="text-gray-700 mb-6">
          You're signed in, but nobody has linked your account to a patient or a clinic yet.
          Please ask your doctor's office to finish setting it up.
        </p>
        <button onClick={() => logout()} className="btn btn-secondary w-full">Sign out</button>
      </div>
    </div>
  );
}

export default function App() {
  const { token, checkAuth } = useAuthStore();
  const { seniorMode, highContrast } = useSettingsStore();

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  // Only re-register push if the person already said yes. Asking for permission
  // out of the blue on login gets blocked by browsers and confuses people;
  // the Profile page has a button for it instead.
  useEffect(() => {
    if (token && 'Notification' in window && Notification.permission === 'granted') {
      setupPushNotifications();
    }
  }, [token]);

  // Apply accessibility classes to root element
  useEffect(() => {
    const root = document.documentElement;
    if (seniorMode) {
      root.classList.add('senior-mode');
    } else {
      root.classList.remove('senior-mode');
    }
    if (highContrast) {
      root.classList.add('high-contrast');
    } else {
      root.classList.remove('high-contrast');
    }
  }, [seniorMode, highContrast]);

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      {/* Patient routes */}
      <Route
        path="/today"
        element={
          <ProtectedRoute allowedRoles={['patient']}>
            <Layout>
              <PatientTodayPage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/history"
        element={
          <ProtectedRoute allowedRoles={['patient']}>
            <Layout>
              <PatientHistoryPage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute allowedRoles={['patient']}>
            <Layout>
              <PatientProfilePage />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/consents"
        element={
          <ProtectedRoute allowedRoles={['patient']}>
            <Layout>
              <PatientConsentManagement />
            </Layout>
          </ProtectedRoute>
        }
      />

      {/* Caregiver routes */}
      <Route
        path="/caregiver"
        element={
          <ProtectedRoute allowedRoles={['caregiver']}>
            <Layout>
              <CaregiverDashboard />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/caregiver/alerts"
        element={
          <ProtectedRoute allowedRoles={['caregiver']}>
            <Layout>
              <CaregiverAlerts />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/caregiver/reports"
        element={
          <ProtectedRoute allowedRoles={['caregiver']}>
            <Layout>
              <CaregiverReports />
            </Layout>
          </ProtectedRoute>
        }
      />

      {/* Doctor routes */}
      <Route
        path="/doctor/patients"
        element={
          <ProtectedRoute allowedRoles={['doctor', 'pharmacist']}>
            <Layout>
              <DoctorPatients />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/doctor/patients/new"
        element={
          <ProtectedRoute allowedRoles={['doctor', 'pharmacist']}>
            <Layout>
              <DoctorAddPatient />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/doctor/patients/:patientId"
        element={
          <ProtectedRoute allowedRoles={['doctor', 'pharmacist']}>
            <Layout>
              <DoctorPatientView />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/doctor/patients/:patientId/prescriptions/new"
        element={
          <ProtectedRoute allowedRoles={['doctor', 'pharmacist']}>
            <Layout>
              <DoctorPrescriptionForm />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/doctor/prescriptions/:prescriptionId/edit"
        element={
          <ProtectedRoute allowedRoles={['doctor', 'pharmacist']}>
            <Layout>
              <DoctorPrescriptionForm />
            </Layout>
          </ProtectedRoute>
        }
      />

      {/* Default redirect based on role */}
      <Route path="/" element={<RoleBasedRedirect />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
