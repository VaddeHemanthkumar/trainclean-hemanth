import { AlertCircle, Loader2, Shield, TrainFront, User as UserIcon, Wrench } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types/smartrail';

interface AuthPageProps {
  navigate: (path: string) => void;
}

export function AuthPage({ navigate }: AuthPageProps) {
  const { login, register, demoLogin, systemStatus } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState<UserRole | null>(null);
  const [error, setError] = useState<string | null>(null);

  const routeAfterLogin = (role: UserRole) => {
    if (role === 'ADMIN') navigate('/admin');
    else if (role === 'STAFF') navigate('/staff');
    else navigate('/history');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const signedIn =
        mode === 'login'
          ? await login(email, password)
          : await register(name, email, password);
      routeAfterLogin(signedIn.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async (role: UserRole) => {
    setError(null);
    setDemoLoading(role);
    try {
      const signedIn = await demoLogin(role);
      routeAfterLogin(signedIn.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login unavailable.');
    } finally {
      setDemoLoading(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Email & Password Auth */}
        <div className="lg:col-span-6 bg-white border border-[#DCE5DF] rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-[#172B24]">
              {mode === 'login' ? 'Sign In to SmartRail Clean' : 'Create Passenger Account'}
            </h1>
            <div className="inline-flex p-1 bg-[#EEF3EF] rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`px-3 py-1 text-xs font-medium rounded-md ${
                  mode === 'login' ? 'bg-white text-[#172B24] shadow-sm' : 'text-[#4A6057]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`px-3 py-1 text-xs font-medium rounded-md ${
                  mode === 'register' ? 'bg-white text-[#172B24] shadow-sm' : 'text-[#4A6057]'
                }`}
              >
                Register
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C] flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-sm font-medium text-[#172B24] mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#116B50]"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-sm font-medium text-[#172B24] mb-1.5"
              >
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#116B50]"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-sm font-medium text-[#172B24] mb-1.5"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full px-3.5 py-2.5 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#116B50]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg transition-colors"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{mode === 'login' ? 'Sign In' : 'Create Passenger Account'}</span>
            </button>
          </form>

          <div className="pt-4 border-t border-[#E6ECE8] text-xs text-[#5B7068] leading-relaxed">
            <span>
              Secured with password hashing and signed session tokens.
            </span>
          </div>
        </div>

        {/* Role Switcher */}
        <div className="lg:col-span-6 bg-white border border-[#DCE5DF] rounded-xl p-6 sm:p-8 space-y-5">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-[#116B50]">
              Quick Role Access
            </div>
            <h2 className="text-lg font-bold text-[#172B24]">
              Explore Role-Based Interfaces
            </h2>
            <p className="text-xs text-[#4A6057] leading-relaxed">
              Test passenger complaint history, cleaning staff workflows, or administrator
              analytics directly.
            </p>
          </div>

          <div className="space-y-3">
            {[
              {
                role: 'PASSENGER' as UserRole,
                title: 'Demo Passenger (Arjun Mehta)',
                desc: 'View submitted complaints, in-app notifications, and submit new reports.',
                icon: <UserIcon className="w-5 h-5 text-[#116B50]" />,
              },
              {
                role: 'STAFF' as UserRole,
                title: 'Demo Cleaning Staff (Ramesh Kumar)',
                desc: 'Inspect assigned coach issues, view photos, update statuses, and log resolution notes.',
                icon: <Wrench className="w-5 h-5 text-[#116B50]" />,
              },
              {
                role: 'ADMIN' as UserRole,
                title: 'Demo Administrator (Ananya Sharma)',
                desc: 'Assign cleaning teams, override priorities, manage staff & categories, and export CSV reports.',
                icon: <Shield className="w-5 h-5 text-[#116B50]" />,
              },
            ].map((item) => (
              <button
                key={item.role}
                type="button"
                disabled={demoLoading !== null || systemStatus?.awsConfigured}
                onClick={() => handleDemo(item.role)}
                className="w-full text-left p-4 rounded-xl border border-[#DCE5DF] hover:border-[#116B50] hover:bg-[#F7F9F7] transition-colors flex items-start gap-3.5 disabled:opacity-50"
              >
                <div className="w-10 h-10 rounded-lg bg-[#DDF3E9] flex items-center justify-center shrink-0">
                  {demoLoading === item.role ? (
                    <Loader2 className="w-5 h-5 text-[#116B50] animate-spin" />
                  ) : (
                    item.icon
                  )}
                </div>
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-[#172B24]">{item.title}</div>
                  <p className="text-xs text-[#4A6057] leading-relaxed">{item.desc}</p>
                </div>
              </button>
            ))}
          </div>

          <div className="pt-2 flex items-center gap-2 text-xs text-[#5B7068]">
            <TrainFront className="w-4 h-4 text-[#116B50] shrink-0" />
            <span>
              Public complaint submission and SRC reference tracking require no login.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
