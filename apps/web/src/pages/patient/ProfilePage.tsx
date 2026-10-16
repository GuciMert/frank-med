import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth';
import { useSettingsStore } from '../../stores/settings';
import LoadingSpinner from '../../components/LoadingSpinner';
import Toggle from '../../components/Toggle';
import Modal from '../../components/Modal';
import { getFrequencyDisplay, formatTime, getMedicationImage } from '../../lib/utils';
import { setupPushNotifications, pushSupported, isPushActiveOnThisDevice } from '../../lib/push-notifications';

const PUSH_MESSAGES: Record<string, string> = {
  enabled: "Done. You'll get a reminder on this device when it's time for a medicine.",
  denied: 'Notifications are blocked for this site. You can allow them in your browser settings.',
  unsupported: "This browser can't show reminders. Try Chrome or Safari on your phone, or install the app to your home screen.",
  'not-configured': "Reminders can't be switched on yet: the app hasn't been set up to send them. Please let your doctor's office know.",
  error: "Something went wrong turning on reminders. Please try again.",
};

export default function PatientProfilePage() {
  const { user, setUser } = useAuthStore();
  const { seniorMode, setSeniorMode, highContrast, setHighContrast } = useSettingsStore();
  const queryClient = useQueryClient();

  // Modal states
  const [showEditModal, setShowEditModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [editForm, setEditForm] = useState({ fullName: '', phone: '' });
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [passwordError, setPasswordError] = useState('');
  const [pushMessage, setPushMessage] = useState('');
  const [pushBusy, setPushBusy] = useState(false);
  // "Permission granted" isn't the same as "subscribed": if the second step
  // failed, the old check said reminders were on and hid the retry button.
  const [notificationsOn, setNotificationsOn] = useState(false);
  useEffect(() => {
    let cancelled = false;
    isPushActiveOnThisDevice().then((on) => { if (!cancelled) setNotificationsOn(on); });
    return () => { cancelled = true; };
  }, []);

  const enableReminders = async () => {
    setPushBusy(true);
    const result = await setupPushNotifications();
    setPushMessage(PUSH_MESSAGES[result]);
    setNotificationsOn(result === 'enabled');
    setPushBusy(false);
  };

  // Get patient profile
  const { data: patient, isLoading: patientLoading } = useQuery({
    queryKey: ['patient', user?.patientId],
    queryFn: () => api.get<any>(`/patients/${user?.patientId}`),
    enabled: !!user?.patientId,
  });

  // Get prescriptions
  const { data: prescriptions, isLoading: prescriptionsLoading } = useQuery({
    queryKey: ['prescriptions', user?.patientId],
    queryFn: () => api.get<any[]>(`/prescriptions/patient/${user?.patientId}?active=true`),
    enabled: !!user?.patientId,
  });

  // Update profile mutation
  const updateProfileMutation = useMutation({
    mutationFn: (data: { fullName?: string; phone?: string }) =>
      api.patch('/auth/me', data),
    onSuccess: () => {
      // Update local user state
      if (user) {
        setUser({
          ...user,
          fullName: editForm.fullName || user.fullName,
        });
      }
      queryClient.invalidateQueries({ queryKey: ['patient'] });
      setShowEditModal(false);
    },
  });
  const profileError = updateProfileMutation.isError
    ? (updateProfileMutation.error as Error).message || "Your changes weren't saved. Please try again."
    : '';

  // Change password mutation
  const changePasswordMutation = useMutation({
    mutationFn: (data: { currentPassword: string; newPassword: string }) =>
      api.patch('/auth/me', data),
    onSuccess: () => {
      setShowPasswordModal(false);
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPasswordError('');
    },
    onError: (error: any) => {
      setPasswordError(error.message || "We couldn't change your password. Please try again.");
    },
  });

  const openEditModal = () => {
    setEditForm({
      fullName: user?.fullName || '',
      phone: patient?.user?.phone || '',
    });
    setShowEditModal(true);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfileMutation.mutate({
      fullName: editForm.fullName,
      phone: editForm.phone, // empty clears it
    });
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError("The two new passwords aren't the same.");
      return;
    }

    if (passwordForm.newPassword.length < 8) {
      setPasswordError('Please use at least 8 characters.');
      return;
    }

    changePasswordMutation.mutate({
      currentPassword: passwordForm.currentPassword,
      newPassword: passwordForm.newPassword,
    });
  };

  if (patientLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  return (
    <div className="p-4">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Me</h1>

      {/* Reminders on this device */}
      {pushSupported() && (
        <div className="card mb-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-2">Reminders on this phone</h2>
          <p className="text-gray-600 mb-3">
            {notificationsOn
              ? 'Reminders are on for this device.'
              : 'Get a gentle buzz when it is time for a medicine.'}
          </p>
          {!notificationsOn && (
            <button onClick={enableReminders} disabled={pushBusy} className="btn btn-primary w-full">
              {pushBusy ? <LoadingSpinner size="sm" /> : 'Turn on reminders'}
            </button>
          )}
          {pushMessage && <p role="status" className="mt-3 text-gray-700">{pushMessage}</p>}
        </div>
      )}

      {/* Display settings */}
      <div className="card mb-6 bg-gradient-to-r from-blue-50 to-indigo-50 border-blue-200">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Make it easier to read</h2>
        <div className="space-y-4">
          <Toggle
            enabled={seniorMode}
            onChange={setSeniorMode}
            label="Bigger text and buttons"
          />
          <Toggle
            enabled={highContrast}
            onChange={setHighContrast}
            label="Stronger colours"
            description="Darker text and clearer outlines"
          />
        </div>
      </div>

      {/* Caregiver Consents Link */}
      <Link
        to="/consents"
        className="card mb-6 block hover:shadow-md transition-shadow bg-gradient-to-r from-purple-50 to-pink-50 border-purple-200"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Who can see my medicines</h2>
            <p className="text-sm text-gray-600 mt-1">
              Choose what your family or carers can see
            </p>
          </div>
          <svg className="w-6 h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </div>
      </Link>

      {/* Personal Info */}
      <div className="card mb-6">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-semibold text-gray-900">My details</h2>
          <button
            onClick={openEditModal}
            className="text-primary-600 hover:text-primary-700 font-medium text-sm"
          >
            Edit
          </button>
        </div>
        <div className="space-y-3">
          <div className="flex justify-between">
            <span className="text-gray-500">Name</span>
            <span className="font-medium">{user?.fullName}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500">Email</span>
            <span className="font-medium">{user?.email}</span>
          </div>
          {patient?.user?.phone && (
            <div className="flex justify-between">
              <span className="text-gray-500">Phone</span>
              <span className="font-medium">{patient.user.phone}</span>
            </div>
          )}
          {patient?.dateOfBirth && (
            <div className="flex justify-between">
              <span className="text-gray-500">Born</span>
              <span className="font-medium">{patient.dateOfBirth}</span>
            </div>
          )}
        </div>

        {/* Change Password Button */}
        <button
          onClick={() => setShowPasswordModal(true)}
          className="mt-4 w-full btn btn-secondary"
        >
          Change password
        </button>
      </div>

      {/* Health Conditions */}
      {patient?.healthConditions && patient.healthConditions.length > 0 && (
        <div className="card mb-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">My conditions</h2>
          <div className="flex flex-wrap gap-2">
            {patient.healthConditions.map((condition: string, index: number) => (
              <span
                key={index}
                className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-sm"
              >
                {condition}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Active Medications */}
      <div className="card">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">My medicines</h2>

        {prescriptionsLoading ? (
          <LoadingSpinner size="md" className="py-4" />
        ) : prescriptions?.length === 0 ? (
          <p className="text-gray-500 text-center py-4">
            You have no medicines right now
          </p>
        ) : (
          <div className="space-y-4">
            {prescriptions?.map((rx: any) => (
              <div key={rx.id} className="border border-gray-100 rounded-xl p-4">
                <div className="flex items-start gap-3">
                  {/* Medication Image */}
                  <img
                    src={getMedicationImage(rx.medicationName)}
                    alt=""
                    className="w-16 h-16 object-contain flex-shrink-0"
                  />

                  <div className="flex-1">
                    <div className="flex items-start justify-between mb-2">
                      <div>
                        <h3 className="font-semibold text-gray-900">
                          {rx.medicationName} {rx.medicationStrength}
                        </h3>
                        <p className="text-gray-600">{rx.dosage}</p>
                      </div>
                      <span className="text-sm text-gray-500">
                        {getFrequencyDisplay(rx.frequency)}
                      </span>
                    </div>

                    {rx.instructions && (
                      <p className="text-sm text-gray-500 mb-2">
                        {rx.instructions}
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
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Emergency Contact */}
      {patient?.emergencyContactPhone && (
        <div className="card mt-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">If you need help</h2>
          <a
            href={`tel:${patient.emergencyContactPhone}`}
            className="btn btn-primary w-full"
          >
            Call my emergency contact
          </a>
          <p className="text-gray-500 text-sm text-center mt-2">{patient.emergencyContactPhone}</p>
        </div>
      )}

      {/* Edit Profile Modal */}
      <Modal
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        title="Edit my details"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Name
            </label>
            <input
              type="text"
              value={editForm.fullName}
              onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
              className="input"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Phone
            </label>
            <input
              type="tel"
              value={editForm.phone}
              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              className="input"
              placeholder="+39 123 456 7890"
            />
          </div>
          {profileError && (
            <p role="alert" className="bg-red-50 text-red-700 rounded-xl px-3 py-2">{profileError}</p>
          )}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowEditModal(false)}
              className="btn btn-secondary flex-1"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={updateProfileMutation.isPending}
              className="btn btn-primary flex-1"
            >
              {updateProfileMutation.isPending ? <LoadingSpinner size="sm" /> : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Change Password Modal */}
      <Modal
        isOpen={showPasswordModal}
        onClose={() => {
          setShowPasswordModal(false);
          setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
          setPasswordError('');
        }}
        title="Change password"
      >
        <form onSubmit={handlePasswordSubmit} className="space-y-4">
          {passwordError && (
            <div className="bg-red-50 text-red-700 px-4 py-2 rounded-lg text-sm">
              {passwordError}
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Your current password
            </label>
            <input
              type="password"
              value={passwordForm.currentPassword}
              onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
              className="input"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              New password (at least 8 characters)
            </label>
            <input
              type="password"
              value={passwordForm.newPassword}
              onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
              className="input"
              required
              minLength={8}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Type the new password again
            </label>
            <input
              type="password"
              value={passwordForm.confirmPassword}
              onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
              className="input"
              required
            />
          </div>
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowPasswordModal(false);
                setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
                setPasswordError('');
              }}
              className="btn btn-secondary flex-1"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={changePasswordMutation.isPending}
              className="btn btn-primary flex-1"
            >
              {changePasswordMutation.isPending ? <LoadingSpinner size="sm" /> : 'Save new password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
