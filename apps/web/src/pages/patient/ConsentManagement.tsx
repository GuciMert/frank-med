import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth';
import LoadingSpinner from '../../components/LoadingSpinner';
import Toggle from '../../components/Toggle';
import Modal from '../../components/Modal';
import { classNames } from '../../lib/utils';

interface ConsentType {
  id: string;
  label: string;
  description: string;
  granted: boolean;
  grantedAt: string | null;
}

interface CaregiverWithConsents {
  linkId: string;
  caregiverId: string;
  relationship: string;
  isPrimary: boolean;
  fullName: string;
  email: string;
  phone: string | null;
  consents: ConsentType[];
}

export default function ConsentManagement() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [selectedCaregiver, setSelectedCaregiver] = useState<CaregiverWithConsents | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [pendingConsents, setPendingConsents] = useState<Record<string, boolean>>({});

  const { data: caregivers, isLoading } = useQuery({
    queryKey: ['consents', user?.patientId],
    queryFn: () => api.get<CaregiverWithConsents[]>(`/consents/patient/${user?.patientId}`),
    enabled: !!user?.patientId,
  });

  const updateConsentsMutation = useMutation({
    mutationFn: ({ caregiverId, consents }: { caregiverId: string; consents: Array<{ consentType: string; granted: boolean }> }) =>
      api.put(`/consents/patient/${user?.patientId}/caregiver/${caregiverId}/bulk`, { consents }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['consents', user?.patientId] });
      setShowEditModal(false);
      setSelectedCaregiver(null);
      setPendingConsents({});
    },
  });


  const openEditModal = (caregiver: CaregiverWithConsents) => {
    setSelectedCaregiver(caregiver);
    // Initialize pending consents with current values
    const initial: Record<string, boolean> = {};
    caregiver.consents.forEach(c => {
      initial[c.id] = c.granted;
    });
    setPendingConsents(initial);
    setShowEditModal(true);
  };

  const handleToggleConsent = (consentId: string) => {
    setPendingConsents(prev => ({
      ...prev,
      [consentId]: !prev[consentId],
    }));
  };

  const handleSaveConsents = () => {
    if (!selectedCaregiver) return;

    const consents = Object.entries(pendingConsents).map(([consentType, granted]) => ({
      consentType,
      granted,
    }));

    updateConsentsMutation.mutate({
      caregiverId: selectedCaregiver.caregiverId,
      consents,
    });
  };

  const grantAllConsents = () => {
    if (!selectedCaregiver) return;
    const all: Record<string, boolean> = {};
    selectedCaregiver.consents.forEach(c => {
      all[c.id] = true;
    });
    setPendingConsents(all);
  };

  const revokeAllConsents = () => {
    if (!selectedCaregiver) return;
    const all: Record<string, boolean> = {};
    selectedCaregiver.consents.forEach(c => {
      all[c.id] = false;
    });
    setPendingConsents(all);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  return (
    <div className="p-4">
      <h1 className="text-2xl font-bold text-gray-900 mb-2">Who can see my medicines</h1>
      <p className="text-gray-600 mb-6">
        You decide what your family or carers can see. You can change this at any time.
      </p>

      {!caregivers || caregivers.length === 0 ? (
        <div className="card text-center py-8">
          <p className="text-gray-700">Nobody else can see your medicines right now.</p>
          <p className="text-gray-500 mt-2">
            If you'd like a family member to keep an eye on things, ask your doctor to add them.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {caregivers.map((caregiver) => {
            const grantedCount = caregiver.consents.filter(c => c.granted).length;
            const totalCount = caregiver.consents.length;

            return (
              <div key={caregiver.caregiverId} className="card">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-semibold text-gray-900">
                        {caregiver.fullName}
                      </h3>
                      {caregiver.isPrimary && (
                        <span className="bg-primary-100 text-primary-700 px-2 py-0.5 rounded text-xs font-medium">
                          Main contact
                        </span>
                      )}
                    </div>
                    <p className="text-gray-500 text-sm">{caregiver.email}</p>
                    {caregiver.relationship && (
                      <p className="text-gray-600 text-sm mt-1">
                        Your {caregiver.relationship}
                      </p>
                    )}
                  </div>
                  <button
                    onClick={() => openEditModal(caregiver)}
                    className="text-primary-600 hover:text-primary-700 font-medium text-sm"
                  >
                    Change
                  </button>
                </div>

                {/* Consent summary */}
                <div className="bg-gray-50 rounded-lg p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-gray-600">Can see</span>
                    <span className={classNames(
                      'text-sm font-medium',
                      grantedCount === totalCount ? 'text-green-600' :
                      grantedCount === 0 ? 'text-red-600' : 'text-yellow-600'
                    )}>
                      {grantedCount === totalCount ? 'Everything' : grantedCount === 0 ? 'Nothing' : `${grantedCount} of ${totalCount} things`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {caregiver.consents.map(consent => (
                      <span
                        key={consent.id}
                        className={classNames(
                          'text-xs px-2 py-1 rounded',
                          consent.granted
                            ? 'bg-green-100 text-green-700'
                            : 'bg-gray-200 text-gray-500'
                        )}
                      >
                        {consent.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Consents Modal */}
      <Modal
        isOpen={showEditModal}
        onClose={() => {
          setShowEditModal(false);
          setSelectedCaregiver(null);
          setPendingConsents({});
        }}
        title={`What ${selectedCaregiver?.fullName?.split(' ')[0] ?? ''} can see`}
      >
        {selectedCaregiver && (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Switch on what you're happy to share with {selectedCaregiver.fullName}.
            </p>

            {/* Quick actions */}
            <div className="flex gap-2">
              <button
                onClick={grantAllConsents}
                className="btn btn-secondary text-xs flex-1"
              >
                Share everything
              </button>
              <button
                onClick={revokeAllConsents}
                className="btn btn-secondary text-xs flex-1"
              >
                Share nothing
              </button>
            </div>

            {/* Consent toggles */}
            <div className="space-y-3">
              {selectedCaregiver.consents.map(consent => (
                <div
                  key={consent.id}
                  className={classNames(
                    'p-3 rounded-lg border-2 transition-colors',
                    pendingConsents[consent.id]
                      ? 'border-green-200 bg-green-50'
                      : 'border-gray-200 bg-gray-50'
                  )}
                >
                  <Toggle
                    enabled={pendingConsents[consent.id] || false}
                    onChange={() => handleToggleConsent(consent.id)}
                    label={consent.label}
                    description={consent.description}
                  />
                </div>
              ))}
            </div>

            {updateConsentsMutation.isError && (
              <p role="alert" className="text-red-700">{(updateConsentsMutation.error as Error).message}</p>
            )}

            {/* Save/Cancel buttons */}
            <div className="flex gap-3 pt-2">
              <button
                onClick={() => {
                  setShowEditModal(false);
                  setSelectedCaregiver(null);
                  setPendingConsents({});
                }}
                className="btn btn-secondary flex-1"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveConsents}
                disabled={updateConsentsMutation.isPending}
                className="btn btn-primary flex-1"
              >
                {updateConsentsMutation.isPending ? (
                  <LoadingSpinner size="sm" />
                ) : (
                  'Save'
                )}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
