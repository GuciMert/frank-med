import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/auth';
import LoadingSpinner from '../components/LoadingSpinner';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const { login, isLoading, user } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  const sessionExpired = new URLSearchParams(location.search).get('expired') === '1';

  useEffect(() => {
    if (sessionExpired) setError('You were signed out to keep your information safe. Please sign in again.');
  }, [sessionExpired]);

  if (user) {
    return <Navigate to={from || '/'} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    try {
      await login(email, password);
      navigate(from || '/', { replace: true });
    } catch (err: any) {
      setError(
        err?.status === 401
          ? "That email and password don't match. Check for typos and try again."
          : err?.message || "Sign-in didn't work. Please try again."
      );
    }
  };

  const fillDemo = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('password123');
    setError('');
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-primary-600 to-primary-800 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo and title */}
        <div className="text-center mb-8">
          <img src="/icons/pill-192.svg" alt="" className="w-20 h-20 mx-auto mb-4" />
          <h1 className="text-3xl font-bold text-white">FrankMed</h1>
          <p className="text-primary-100 mt-2 text-lg">Your medicines, one day at a time</p>
        </div>

        {/* Login form */}
        <div className="bg-white rounded-3xl shadow-xl p-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-6 text-center">
            Welcome back
          </h2>

          {error && (
            <div role="alert" className="bg-red-50 text-red-700 px-4 py-3 rounded-xl mb-4 text-center">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="email" className="block text-gray-700 font-medium mb-2">
                Email
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input input-lg"
                placeholder="you@example.com"
                required
                autoComplete="email"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-gray-700 font-medium mb-2">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input input-lg pr-20"
                  required
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-primary-700 font-medium px-2 py-1"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="btn btn-primary btn-lg w-full mt-6"
            >
              {isLoading ? (
                <LoadingSpinner size="sm" className="mx-auto" />
              ) : (
                'Sign in'
              )}
            </button>
          </form>

          {/* Demo accounts: only while developing. In a real deployment this
              would advertise working logins to anyone who opens the page. */}
          {import.meta.env.DEV && (
          <div className="mt-8 pt-6 border-t border-gray-200">
            <p className="text-sm text-gray-500 text-center mb-3">
              Trying it out? Tap an account to fill it in.
            </p>
            <div className="grid grid-cols-3 gap-2 text-sm">
              {[
                { label: 'Frank', role: 'Patient', email: 'frank@example.com' },
                { label: 'Marco', role: 'Family', email: 'marco@example.com' },
                { label: 'Dr. Bianchi', role: 'Doctor', email: 'doctor@example.com' },
              ].map((demo) => (
                <button
                  key={demo.email}
                  type="button"
                  onClick={() => fillDemo(demo.email)}
                  className="rounded-xl border-2 border-gray-200 hover:border-primary-400 px-2 py-2 text-center"
                >
                  <span className="block font-semibold text-gray-900">{demo.label}</span>
                  <span className="block text-gray-500 text-xs">{demo.role}</span>
                </button>
              ))}
            </div>
          </div>
          )}
        </div>
      </div>
    </div>
  );
}
