import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Pill, CalendarDays, User, House, Bell, ChartColumn, Users } from 'lucide-react';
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
    { name: 'Today', path: '/today', icon: Pill },
    { name: 'My week', path: '/history', icon: CalendarDays },
    { name: 'Me', path: '/profile', icon: User },
  ];

  const caregiverNav = [
    { name: 'Home', path: '/caregiver', icon: House },
    { name: 'Alerts', path: '/caregiver/alerts', icon: Bell },
    { name: 'Reports', path: '/caregiver/reports', icon: ChartColumn },
  ];

  // Doctors have one section, so it lives in the header instead of a one-tab bar
  const navItems = isPatient ? patientNav : isCaregiver ? caregiverNav : [];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="h-16 bg-white border-b border-gray-200 px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-2 text-lg font-semibold text-gray-900">
            <Pill size={24} strokeWidth={1.75} className="text-primary-600" aria-hidden="true" />
            FrankMed
          </span>
          {navItems.length === 0 && (
            <Link
              to="/doctor/patients"
              className="flex items-center gap-2 px-3 min-h-touch rounded-lg text-gray-700 hover:bg-gray-100 transition-colors"
            >
              <Users size={20} strokeWidth={1.75} aria-hidden="true" />
              Patients
            </Link>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-gray-600 hidden sm:inline">{user?.fullName}</span>
          <button
            onClick={() => setConfirmSignOut(true)}
            className="text-base font-medium text-gray-800 border border-gray-300 hover:bg-gray-100 px-4 min-h-touch rounded-lg transition-colors"
          >
            Sign out
          </button>
        </div>
      </header>

      {/* Main content */}
      <main className={classNames('flex-1 overflow-auto', navItems.length > 0 && 'pb-24')}>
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
      {navItems.length > 0 && (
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
                  'flex flex-col items-center gap-1 px-4 py-2 rounded-lg transition-colors min-w-[80px]',
                  isActive
                    ? 'text-primary-700 bg-primary-50'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                )}
              >
                <item.icon size={24} strokeWidth={1.75} aria-hidden="true" />
                <span className="text-sm font-medium">{item.name}</span>
              </Link>
            );
          })}
        </div>
      </nav>
      )}
    </div>
  );
}
