import { ArrowLeft, Plus, ShieldAlert, UserCheck, UserX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDateTime } from '../components/StatusVisuals';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import type {
  StaffAvailability,
  StaffProfile,
  StaffType,
  Station,
  User,
  UserRole,
} from '../types/smartrail';

interface AdminStaffPageProps {
  navigate: (path: string) => void;
}

export function AdminStaffPage({ navigate }: AdminStaffPageProps) {
  const { user, token } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [profiles, setProfiles] = useState<StaffProfile[]>([]);
  const [stations, setStations] = useState<Station[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Create Staff form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'STAFF' | 'ADMIN'>('STAFF');
  const [staffType, setStaffType] = useState<StaffType>('ONBOARD');
  const [assignedTrainsText, setAssignedTrainsText] = useState('12627');
  const [assignedCoachesText, setAssignedCoachesText] = useState('S4, S5');
  const [assignedStationCode, setAssignedStationCode] = useState('VGLJ');
  const [maximumActiveJobs, setMaximumActiveJobs] = useState(3);
  const [assignedZone, setAssignedZone] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);

  // Edit profile draft
  const [editStaffType, setEditStaffType] = useState<StaffType>('ONBOARD');
  const [editAvailability, setEditAvailability] = useState<StaffAvailability>('ONLINE');
  const [editTrains, setEditTrains] = useState('');
  const [editCoaches, setEditCoaches] = useState('');
  const [editStationCode, setEditStationCode] = useState('');
  const [editMaxJobs, setEditMaxJobs] = useState(3);

  const loadAll = async () => {
    if (!token) return;
    try {
      const [staffRes, trainsRes] = await Promise.all([
        api.getAdminStaff(token),
        api.getTrains(),
      ]);
      setUsers(staffRes.users);
      setProfiles(staffRes.staffProfiles);
      setStations(trainsRes.stations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load staff roster.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token || user?.role !== 'ADMIN') {
      setLoading(false);
      return;
    }
    loadAll();
  }, [token, user]);

  if (!user || !token || user.role !== 'ADMIN') {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <ShieldAlert className="w-10 h-10 text-[#116B50] mx-auto" />
        <h1 className="text-2xl font-bold text-[#172B24]">Administrator Access Required</h1>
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

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const assignedTrainNumbers =
        staffType === 'ONBOARD'
          ? assignedTrainsText
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
      const assignedCoaches =
        staffType === 'ONBOARD'
          ? assignedCoachesText
              .split(',')
              .map((s) => s.trim().toUpperCase())
              .filter(Boolean)
          : [];
      await api.createAdminStaff(token, {
        name,
        email,
        role,
        assignedZone:
          assignedZone ||
          (role === 'STAFF'
            ? staffType === 'ONBOARD'
              ? `Onboard · Trains ${assignedTrainNumbers.join(', ')}`
              : `Station Team · ${assignedStationCode}`
            : 'Operations Control'),
        password,
        staffType,
        assignedTrainNumbers,
        assignedCoaches,
        assignedStationCode: staffType === 'STATION' ? assignedStationCode : undefined,
        maximumActiveJobs,
      });
      await loadAll();
      setName('');
      setEmail('');
      setAssignedZone('');
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setCreating(false);
    }
  };

  const toggleActive = async (target: User) => {
    setError(null);
    try {
      const res = await api.updateAdminStaff(token, target.id, { active: !target.active });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? res.user : u)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const changeRole = async (target: User, newRole: UserRole) => {
    setError(null);
    try {
      const res = await api.updateAdminStaff(token, target.id, { role: newRole });
      setUsers((prev) => prev.map((u) => (u.id === target.id ? res.user : u)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change role.');
    }
  };

  const startEditProfile = (u: User, sp?: StaffProfile) => {
    setEditingId(u.id);
    setEditStaffType(sp?.staffType ?? 'ONBOARD');
    setEditAvailability(sp?.availability ?? 'ONLINE');
    setEditTrains((sp?.assignedTrainNumbers ?? []).join(', '));
    setEditCoaches((sp?.assignedCoaches ?? []).join(', '));
    setEditStationCode(sp?.assignedStationCode ?? '');
    setEditMaxJobs(sp?.maximumActiveJobs ?? 3);
  };

  const saveEditProfile = async (userId: string) => {
    setError(null);
    try {
      await api.updateAdminStaff(token, userId, {
        staffType: editStaffType,
        availability: editAvailability,
        assignedTrainNumbers:
          editStaffType === 'ONBOARD'
            ? editTrains
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : [],
        assignedCoaches:
          editStaffType === 'ONBOARD'
            ? editCoaches
                .split(',')
                .map((s) => s.trim().toUpperCase())
                .filter(Boolean)
            : [],
        assignedStationCode: editStaffType === 'STATION' ? editStationCode : '',
        maximumActiveJobs: editMaxJobs,
      });
      setEditingId(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update staff assignment profile.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => navigate('/admin')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A6057] hover:text-[#116B50]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Admin Console</span>
        </button>
        <h1 className="text-2xl font-bold text-[#172B24]">
          Cleaning Staff, Onboard Teams & Station Roster
        </h1>
        <p className="text-sm text-[#4A6057]">
          Configure onboard train/coach assignments, station fallback teams, maximum concurrent
          job caps, and availability.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Add Staff Form */}
        <form
          onSubmit={handleCreateStaff}
          className="lg:col-span-4 bg-white border border-[#DCE5DF] rounded-xl p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-[#172B24]">Add Staff or Admin Account</h2>
          <div>
            <label htmlFor="st-name" className="block text-xs font-medium text-[#172B24] mb-1">
              Full Name
            </label>
            <input
              id="st-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Suresh Yadav"
              className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="st-email" className="block text-xs font-medium text-[#172B24] mb-1">
              Work Email
            </label>
            <input
              id="st-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="suresh.staff@smartrail.demo"
              className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="st-role" className="block text-xs font-medium text-[#172B24] mb-1">
                Role
              </label>
              <select
                id="st-role"
                value={role}
                onChange={(e) => setRole(e.target.value as 'STAFF' | 'ADMIN')}
                className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
              >
                <option value="STAFF">Cleaning Staff</option>
                <option value="ADMIN">Administrator</option>
              </select>
            </div>
            {role === 'STAFF' && (
              <div>
                <label htmlFor="st-type" className="block text-xs font-medium text-[#172B24] mb-1">
                  Team Type
                </label>
                <select
                  id="st-type"
                  value={staffType}
                  onChange={(e) => setStaffType(e.target.value as StaffType)}
                  className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                >
                  <option value="ONBOARD">Onboard Team</option>
                  <option value="STATION">Station Team</option>
                </select>
              </div>
            )}
          </div>

          {role === 'STAFF' && staffType === 'ONBOARD' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="st-trains" className="block text-xs font-medium text-[#172B24] mb-1">
                  Trains (comma-sep)
                </label>
                <input
                  id="st-trains"
                  type="text"
                  value={assignedTrainsText}
                  onChange={(e) => setAssignedTrainsText(e.target.value)}
                  placeholder="12627, 12951"
                  className="w-full px-3 py-2 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="st-coaches" className="block text-xs font-medium text-[#172B24] mb-1">
                  Coaches (comma-sep)
                </label>
                <input
                  id="st-coaches"
                  type="text"
                  value={assignedCoachesText}
                  onChange={(e) => setAssignedCoachesText(e.target.value)}
                  placeholder="S4, S5, B2"
                  className="w-full px-3 py-2 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
              </div>
            </div>
          )}

          {role === 'STAFF' && staffType === 'STATION' && (
            <div>
              <label htmlFor="st-station" className="block text-xs font-medium text-[#172B24] mb-1">
                Assigned Station
              </label>
              <select
                id="st-station"
                value={assignedStationCode}
                onChange={(e) => setAssignedStationCode(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
              >
                {stations.map((st) => (
                  <option key={st.stationCode} value={st.stationCode}>
                    {st.stationCode} — {st.stationName}
                  </option>
                ))}
              </select>
            </div>
          )}

          {role === 'STAFF' && (
            <div>
              <label htmlFor="st-max" className="block text-xs font-medium text-[#172B24] mb-1">
                Max Active Jobs
              </label>
              <input
                id="st-max"
                type="number"
                min={1}
                max={10}
                value={maximumActiveJobs}
                onChange={(e) => setMaximumActiveJobs(Number(e.target.value) || 3)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
              />
            </div>
          )}

          <div>
            <label htmlFor="st-zone" className="block text-xs font-medium text-[#172B24] mb-1">
              Display Corridor / Note (Optional)
            </label>
            <input
              id="st-zone"
              type="text"
              value={assignedZone}
              onChange={(e) => setAssignedZone(e.target.value)}
              placeholder="e.g. Western Line"
              className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="st-pass" className="block text-xs font-medium text-[#172B24] mb-1">
              Initial Password (min 8 chars)
            </label>
            <input
              id="st-pass"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={creating}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
          >
            <Plus className="w-4 h-4" />
            <span>{creating ? 'Creating...' : 'Create Account'}</span>
          </button>
        </form>

        {/* Directory Table */}
        <div className="lg:col-span-8 bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DCE5DF] bg-[#F7F9F7] text-xs font-semibold text-[#4A6057]">
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Role & Type</th>
                  <th className="py-3 px-4">Dispatch Coverage</th>
                  <th className="py-3 px-4">Load / Status</th>
                  <th className="py-3 px-4 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6ECE8] text-xs">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#5B7068]">
                      Loading roster...
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const sp = profiles.find((p) => p.userId === u.id);
                    const isEditing = editingId === u.id;
                    return (
                      <tr key={u.id} className="align-top">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#172B24]">{u.name}</div>
                          <div className="text-[#5B7068] font-mono">{u.email}</div>
                          <div className="text-[11px] text-[#647A71] mt-0.5">
                            Joined {formatDateTime(u.createdAt)}
                          </div>
                        </td>
                        <td className="py-3 px-4 space-y-1.5">
                          <select
                            aria-label={`Role for ${u.name}`}
                            value={u.role}
                            disabled={u.id === user.id}
                            onChange={(e) => changeRole(u, e.target.value as UserRole)}
                            className="px-2 py-1 text-xs bg-[#F7F9F7] border border-[#CBD5CF] rounded"
                          >
                            <option value="PASSENGER">PASSENGER</option>
                            <option value="STAFF">STAFF</option>
                            <option value="ADMIN">ADMIN</option>
                          </select>
                          {sp && (
                            <div className="font-mono text-[11px] text-[#116B50]">
                              {sp.staffType} TEAM
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-[#4A6057]">
                          {isEditing ? (
                            <div className="space-y-2 min-w-[200px]">
                              <div className="flex gap-2">
                                <select
                                  value={editStaffType}
                                  onChange={(e) => setEditStaffType(e.target.value as StaffType)}
                                  className="px-2 py-1 text-xs bg-[#F7F9F7] border border-[#CBD5CF] rounded"
                                >
                                  <option value="ONBOARD">ONBOARD</option>
                                  <option value="STATION">STATION</option>
                                </select>
                                <select
                                  value={editAvailability}
                                  onChange={(e) =>
                                    setEditAvailability(e.target.value as StaffAvailability)
                                  }
                                  className="px-2 py-1 text-xs bg-[#F7F9F7] border border-[#CBD5CF] rounded"
                                >
                                  <option value="ONLINE">ONLINE</option>
                                  <option value="BUSY">BUSY</option>
                                  <option value="OFFLINE">OFFLINE</option>
                                </select>
                              </div>
                              {editStaffType === 'ONBOARD' ? (
                                <div className="space-y-1.5">
                                  <input
                                    type="text"
                                    value={editTrains}
                                    onChange={(e) => setEditTrains(e.target.value)}
                                    placeholder="Trains: 12627, 12951"
                                    className="w-full px-2 py-1 text-xs font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded"
                                  />
                                  <input
                                    type="text"
                                    value={editCoaches}
                                    onChange={(e) => setEditCoaches(e.target.value)}
                                    placeholder="Coaches: S4, B2"
                                    className="w-full px-2 py-1 text-xs font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded"
                                  />
                                </div>
                              ) : (
                                <input
                                  type="text"
                                  value={editStationCode}
                                  onChange={(e) => setEditStationCode(e.target.value.toUpperCase())}
                                  placeholder="Station Code e.g. VGLJ"
                                  className="w-full px-2 py-1 text-xs font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded"
                                />
                              )}
                              <div className="flex items-center gap-2">
                                <span className="text-[11px]">Max Jobs:</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={10}
                                  value={editMaxJobs}
                                  onChange={(e) => setEditMaxJobs(Number(e.target.value) || 3)}
                                  className="w-16 px-2 py-1 text-xs font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded"
                                />
                              </div>
                            </div>
                          ) : sp ? (
                            <div className="space-y-0.5">
                              {sp.staffType === 'ONBOARD' ? (
                                <>
                                  <div>
                                    Trains:{' '}
                                    <span className="font-mono text-[#172B24]">
                                      {sp.assignedTrainNumbers.join(', ') || 'None'}
                                    </span>
                                  </div>
                                  <div>
                                    Coaches:{' '}
                                    <span className="font-mono text-[#172B24]">
                                      {sp.assignedCoaches.join(', ') || 'Any'}
                                    </span>
                                  </div>
                                </>
                              ) : (
                                <div>
                                  Station:{' '}
                                  <span className="font-mono font-semibold text-[#172B24]">
                                    {sp.assignedStationCode || 'Unset'}
                                  </span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <span>{u.assignedZone || '—'}</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums">
                          {sp ? (
                            <div className="space-y-1">
                              <div className="text-[#172B24] font-semibold">
                                {sp.currentActiveJobs}/{sp.maximumActiveJobs} jobs
                              </div>
                              <div
                                className={`text-[11px] font-semibold ${
                                  sp.availability === 'ONLINE'
                                    ? 'text-[#116B50]'
                                    : sp.availability === 'BUSY'
                                      ? 'text-[#8A5A00]'
                                      : 'text-[#647A71]'
                                }`}
                              >
                                {sp.availability}
                              </div>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 px-4 text-right space-y-1.5 whitespace-nowrap">
                          {u.role === 'STAFF' && (
                            <div>
                              {isEditing ? (
                                <div className="flex justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => saveEditProfile(u.id)}
                                    className="px-2.5 py-1 text-xs font-semibold text-white bg-[#116B50] rounded"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingId(null)}
                                    className="px-2 py-1 text-xs text-[#4A6057] border border-[#CBD5CF] rounded"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => startEditProfile(u, sp)}
                                  className="px-2.5 py-1 text-xs font-medium text-[#116B50] border border-[#116B50]/30 rounded hover:bg-[#DDF3E9]/40"
                                >
                                  Edit Dispatch
                                </button>
                              )}
                            </div>
                          )}
                          <div>
                            <button
                              type="button"
                              disabled={u.id === user.id}
                              onClick={() => toggleActive(u)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium border ${
                                u.active
                                  ? 'text-[#116B50] bg-[#DDF3E9]/60 border-[#116B50]/30'
                                  : 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]'
                              } disabled:opacity-50`}
                            >
                              {u.active ? (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" />
                                  <span>Active</span>
                                </>
                              ) : (
                                <>
                                  <UserX className="w-3.5 h-3.5" />
                                  <span>Disabled</span>
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
