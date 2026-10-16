import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/auth';
import { classNames } from '../lib/utils';
import Modal from './Modal';

interface LayoutProps {
  children: React.ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  const { user, logout } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();

  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleLogout = async () => {
    setSigningOut(true);
    await logout();
    navigate('/login');
  };

  const isPatient = user?.roles.includes('patient');
  const isCaregiver = user?.roles.includes('caregiver');

  const patientNav = [
    { name: 'Today', path: '/today', icon: '💊' },
    { name: 'My week', path: '/history', icon: '📅' },
    { name: 'Me', path: '/profile', icon: '👤' },
  ];

  const caregiverNav = [
    { name: 'Home', path: '/caregiver', icon: '🏠' },
    { name: 'Alerts', path: '/caregiver/alerts', icon: '🔔' },
    { name: 'Reports', path: '/caregiver/reports', icon: '📊' },
  ];

  const doctorNav = [
    { name: 'Patients', path: '/doctor/patients', icon: '👥' },
  ];

  const navItems = isPatient ? patientNav : isCaregiver ? caregiverNav : doctorNav;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="bg-primary-600 text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <img src="/icons/pill-192.svg" alt="" className="w-8 h-8" />
          <span className="font-bold text-lg">FrankMed</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm opacity-90 hidden sm:inline">{user?.fullName}</span>
          <button
            onClick={() => setConfirmSignOut(true)}
            className="text-base font-medium bg-white/20 hover:bg-white/30 px-4 min-h-touch rounded-xl"
          >
            Sign out
          </button>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 overflow-auto pb-20">
        {children}
      </main>

      <Modal isOpen={confirmSignOut} onClose={() => setConfirmSignOut(false)} title="Sign out?" closeOnBackdrop={false}>
        <p className="text-lg text-gray-700 mb-6">
          {isPatient
            ? "You'll need your email and password to get back in, and this device will stop showing medicine reminders."
            : "You'll need your email and password to get back in."}
        </p>
        <div className="flex flex-col gap-3">
          <button onClick={handleLogout} disabled={signingOut} className="btn btn-primary btn-lg w-full">
            {signingOut ? 'Signing out…' : 'Yes, sign out'}
          </button>
          <button onClick={() => setConfirmSignOut(false)} className="btn btn-secondary btn-lg w-full">
            Stay signed in
          </button>
        </div>
      </Modal>

      {/* Bottom navigation */}
      <nav aria-label="Main" className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 safe-bottom">
        <div className="flex justify-around py-2">
          {navItems.map((item) => {
            // '/caregiver' must not stay highlighted on '/caregiver/alerts'
            const isActive = location.pathname === item.path ||
              (location.pathname.startsWith(item.path + '/') &&
                !navItems.some((other) => other.path !== item.path && location.pathname.startsWith(other.path)));

            return (
              <Link
                key={item.path}
                to={item.path}
                aria-current={isActive ? 'page' : undefined}
                className={classNames(
                  'flex flex-col items-center px-4 py-2 rounded-lg transition-colors min-w-[80px]',
                  isActive
                    ? 'text-primary-600 bg-primary-50'
                    : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                )}
              >
                <span className="text-2xl" aria-hidden="true">{item.icon}</span>
                <span className="text-xs font-medium mt-1">{item.name}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
