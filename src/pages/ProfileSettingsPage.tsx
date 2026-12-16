import { CheckCircle2, LogOut, Save } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

interface ProfileSettingsPageProps {
  navigate: (path: string) => void;
}

export function ProfileSettingsPage({ navigate }: ProfileSettingsPageProps) {
  const { user, token, logout, refreshUser } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [inApp, setInApp] = useState(user?.notificationPrefs.inApp ?? true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!user || !token) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-[#172B24]">Profile & Settings</h1>
        <p className="text-sm text-[#4A6057]">Sign in to manage your account and notification preferences.</p>
        <button
          type="button"
          onClick={() => navigate('/auth')}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[#116B50] rounded-lg"
        >
          Sign In
        </button>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      await api.updateProfile(token, { name, notificationPrefs: { inApp } });
      await refreshUser();
      setSavedMsg('Profile preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#172B24]">Profile & Settings</h1>
          <p className="text-sm text-[#4A6057] mt-1">
            {user.email} · Role: {user.role}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            logout();
            navigate('/');
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg hover:bg-[#FEE2E2]"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white border border-[#DCE5DF] rounded-xl p-6 space-y-5"
      >
        <h2 className="text-base font-semibold text-[#172B24]">Account Details</h2>

        {error && <div className="text-xs text-[#B91C1C]">{error}</div>}
        {savedMsg && (
          <div className="text-xs text-[#116B50] flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="prof-name" className="block text-sm font-medium text-[#172B24] mb-1.5">
              Display Name
            </label>
            <input
              id="prof-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
            />
          </div>
          <div>
            <div className="text-sm font-medium text-[#172B24] mb-1.5">Assigned Zone</div>
            <div className="px-3.5 py-2.5 text-sm bg-[#F7F9F7] border border-[#DCE5DF] rounded-lg text-[#4A6057]">
              {user.assignedZone || 'General Network'}
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-[#E6ECE8] space-y-3">
          <h3 className="text-sm font-semibold text-[#172B24]">Notification Channels</h3>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={inApp}
              onChange={(e) => setInApp(e.target.checked)}
              className="mt-1 rounded border-[#CBD5CF] text-[#116B50]"
            />
            <div>
              <div className="text-sm font-medium text-[#172B24]">In-App Complaint Updates</div>
              <div className="text-xs text-[#5B7068]">
                Active now — notifies on submission, team assignment, cleaning start, and resolution.
              </div>
            </div>
          </label>

          <div className="rounded-lg bg-[#F7F9F7] border border-[#DCE5DF] p-3.5 text-xs text-[#5B7068]">
            In-app notifications stay synced automatically while your session is active.
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save Preferences'}</span>
        </button>
      </form>
    </div>
  );
}
