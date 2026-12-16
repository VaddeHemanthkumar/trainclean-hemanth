import {
  BellRing,
  Check,
  Clock,
  Eye,
  Filter,
  MapPin,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  formatDateTime,
  IssueCategoryLabel,
  PriorityIndicator,
  StatusIndicator,
} from '../components/StatusVisuals';
import { useAuth } from '../context/AuthContext';
import { useRealtimeSocket } from '../hooks/useRealtimeSocket';
import { api } from '../services/api';
import type {
  Assignment,
  Complaint,
  StaffAvailability,
  StaffProfile,
} from '../types/smartrail';

interface StaffDashboardPageProps {
  navigate: (path: string) => void;
}

export function StaffDashboardPage({ navigate }: StaffDashboardPageProps) {
  const { user, token } = useAuth();
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  const [pendingOffers, setPendingOffers] = useState<
    Array<{ assignment: Assignment; complaint: Complaint }>
  >([]);
  const [rejectedOrExpired, setRejectedOrExpired] = useState<
    Array<{ assignment: Assignment; complaint: Complaint | null }>
  >([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyOfferId, setBusyOfferId] = useState<string | null>(null);

  // Filters
  const [trainFilter, setTrainFilter] = useState('');
  const [coachFilter, setCoachFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const loadAll = useCallback(async () => {
    if (!token || !user || (user.role !== 'STAFF' && user.role !== 'ADMIN')) {
      setLoading(false);
      return;
    }
    try {
      const [profRes, offersRes, cmpRes] = await Promise.all([
        api.getStaffProfile(token),
        api.getStaffOffers(token),
        api.getStaffComplaints(token),
      ]);
      setProfile(profRes.profile);
      setPendingOffers(offersRes.pendingOffers);
      setRejectedOrExpired(offersRes.rejectedOrExpired);
      setComplaints(cmpRes.complaints);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load staff operations.');
    } finally {
      setLoading(false);
    }
  }, [token, user]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // 1-second UI tick purely to render remaining server-provided offerExpiresAt countdown
  useEffect(() => {
    if (pendingOffers.length === 0) return;
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [pendingOffers.length]);

  useRealtimeSocket(
    (evt) => {
      if (
        evt.type === 'offer:created' ||
        evt.type === 'offer:updated' ||
        evt.type === 'complaint:updated'
      ) {
        loadAll();
      }
    },
    token
  );

  if (!user || !token || (user.role !== 'STAFF' && user.role !== 'ADMIN')) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <ShieldAlert className="w-10 h-10 text-[#116B50] mx-auto" />
        <h1 className="text-2xl font-bold text-[#172B24]">Staff Access Required</h1>
        <p className="text-sm text-[#4A6057]">
          Sign in with a Cleaning Staff or Administrator account to accept offers and manage
          cleaning jobs.
        </p>
        <button
          type="button"
          onClick={() => navigate('/auth')}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[#116B50] rounded-lg"
        >
          Go to Sign In
        </button>
      </div>
    );
  }

  const handleAvailability = async (availability: StaffAvailability) => {
    setError(null);
    try {
      const res = await api.updateStaffProfile(token, { availability });
      setProfile(res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update availability.');
    }
  };

  const handleToggleLocationConsent = async () => {
    if (!profile) return;
    setError(null);
    try {
      const res = await api.updateStaffProfile(token, {
        locationSharingEnabled: !profile.locationSharingEnabled,
      });
      setProfile(res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update consent preference.');
    }
  };

  const handleAccept = async (assignmentId: string) => {
    setBusyOfferId(assignmentId);
    setError(null);
    try {
      const res = await api.acceptStaffOffer(token, assignmentId);
      await loadAll();
      navigate(`/staff/complaints/${res.complaint.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to accept offer.');
      await loadAll();
    } finally {
      setBusyOfferId(null);
    }
  };

  const handleReject = async (assignmentId: string) => {
    setBusyOfferId(assignmentId);
    setError(null);
    try {
      await api.rejectStaffOffer(token, assignmentId, 'Declined from Staff Desk');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reject offer.');
    } finally {
      setBusyOfferId(null);
    }
  };

  const activeJobs = complaints.filter(
    (c) =>
      c.assignedStaffId === user.id &&
      c.status !== 'RESOLVED' &&
      c.status !== 'COMPLETION_SUBMITTED' &&
      c.status !== 'CANCELLED'
  );
  const completedJobs = complaints.filter(
    (c) =>
      c.assignedStaffId === user.id &&
      (c.status === 'COMPLETION_SUBMITTED' || c.status === 'RESOLVED')
  );

  const filtered = complaints.filter((c) => {
    if (trainFilter && !c.trainNumber.includes(trainFilter.trim())) return false;
    if (coachFilter && !c.coach.toUpperCase().includes(coachFilter.trim().toUpperCase())) return false;
    if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Staff Header + Availability + Location Consent */}
      <div className="bg-white border border-[#DCE5DF] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#172B24]">Cleaning Staff Operations Desk</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#4A6057]">
            <span className="font-semibold text-[#172B24]">{user.name}</span>
            <span aria-hidden="true">·</span>
            <span>{profile?.staffType === 'STATION' ? 'Station Cleaning Team' : 'Onboard Staff'}</span>
            {profile?.assignedTrainNumbers.length ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">
                  Trains: {profile.assignedTrainNumbers.join(', ')}
                </span>
              </>
            ) : null}
            {profile?.assignedCoaches.length ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">Coaches: {profile.assignedCoaches.join(', ')}</span>
              </>
            ) : null}
            {profile?.assignedStationCode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">Station: {profile.assignedStationCode}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Online / Busy / Offline switcher */}
          <div className="inline-flex p-1 bg-[#EEF3EF] rounded-lg">
            {(['ONLINE', 'BUSY', 'OFFLINE'] as StaffAvailability[]).map((state) => (
              <button
                key={state}
                type="button"
                onClick={() => handleAvailability(state)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  profile?.availability === state
                    ? state === 'ONLINE'
                      ? 'bg-[#116B50] text-white'
                      : 'bg-white text-[#172B24] shadow-sm'
                    : 'text-[#4A6057]'
                }`}
              >
                {state}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleToggleLocationConsent}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border ${
              profile?.locationSharingEnabled
                ? 'text-[#116B50] bg-[#DDF3E9]/70 border-[#116B50]/30'
                : 'text-[#4A6057] bg-[#F7F9F7] border-[#CBD5CF]'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>
              {profile?.locationSharingEnabled
                ? 'Location Sharing On (Stop)'
                : 'Share Location (Consent)'}
            </span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {[
          { label: 'Incoming Offers', value: pendingOffers.length, tone: 'text-[#116B50]' },
          { label: 'Active Assignments', value: activeJobs.length, tone: 'text-[#172B24]' },
          { label: 'Completed Jobs', value: completedJobs.length, tone: 'text-[#116B50]' },
          { label: 'Rejected / Expired', value: rejectedOrExpired.length, tone: 'text-[#925800]' },
          {
            label: 'Workload Cap',
            value: profile ? `${profile.currentActiveJobs}/${profile.maximumActiveJobs}` : '—',
            tone: 'text-[#172B24]',
          },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-[#DCE5DF] rounded-xl p-4 space-y-1">
            <div className="text-xs text-[#5B7068]">{kpi.label}</div>
            <div className={`text-2xl font-bold font-mono tabular-nums ${kpi.tone}`}>
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {/* Incoming Offer Cards (Rapido-style dispatch offers) */}
      {pendingOffers.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#172B24]">
            <BellRing className="w-4 h-4 text-[#116B50]" />
            <span>Incoming Cleaning Offers ({pendingOffers.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pendingOffers.map(({ assignment, complaint }) => {
              const remainingSec = Math.max(
                0,
                Math.ceil((new Date(assignment.offerExpiresAt).getTime() - nowMs) / 1000)
              );
              return (
                <div
                  key={assignment.id}
                  className="bg-white border-2 border-[#116B50] rounded-xl p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-mono text-xs font-semibold text-[#116B50]">
                        {complaint.complaintReference} · {assignment.assignmentType.replace(/_/g, ' ')}
                      </div>
                      <h3 className="text-base font-bold text-[#172B24] mt-0.5">
                        Train {complaint.trainNumber} · Coach {complaint.coach}
                      </h3>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#FEF6E6] border border-[#F0B44C] text-xs font-mono font-bold text-[#8A5A00] tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{remainingSec}s</span>
                    </span>
                  </div>

                  <div className="text-xs text-[#394D45] space-y-1">
                    <div className="font-semibold text-[#172B24]">
                      <IssueCategoryLabel code={complaint.issueCategory} />
                    </div>
                    <p>{complaint.description}</p>
                    <div className="text-[#5B7068] pt-1">
                      Station context: {complaint.currentStation || 'Unavailable'} → Next:{' '}
                      {complaint.nextStation || '—'}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      disabled={busyOfferId === assignment.id || remainingSec === 0}
                      onClick={() => handleAccept(assignment.id)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#116B50] hover:bg-[#0B3D2E] rounded-lg disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" />
                      <span>Accept Job</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyOfferId === assignment.id}
                      onClick={() => handleReject(assignment.id)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#DC4545] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-lg"
                    >
                      <X className="w-4 h-4" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter + Assigned Table */}
      <div className="bg-white border border-[#DCE5DF] rounded-xl p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#172B24] mb-3">
          <Filter className="w-3.5 h-3.5 text-[#116B50]" />
          <span>Filter Assignments</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={trainFilter}
            onChange={(e) => setTrainFilter(e.target.value)}
            placeholder="Train No. (e.g. 12627)"
            className="px-3 py-2 text-xs font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
          />
          <input
            type="text"
            value={coachFilter}
            onChange={(e) => setCoachFilter(e.target.value)}
            placeholder="Coach (e.g. S4)"
            className="px-3 py-2 text-xs font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
          >
            <option value="ALL">All Statuses</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="STAFF_PREPARING">Staff Preparing</option>
            <option value="STAFF_APPROACHING">Staff Approaching</option>
            <option value="CLEANING_IN_PROGRESS">Cleaning in Progress</option>
            <option value="COMPLETION_SUBMITTED">Completion Submitted</option>
            <option value="RESOLVED">Resolved</option>
          </select>
        </div>
      </div>

      <div className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DCE5DF] bg-[#F7F9F7] text-xs font-semibold text-[#4A6057]">
                <th className="py-3 px-4">Request ID</th>
                <th className="py-3 px-4">Train / Coach</th>
                <th className="py-3 px-4">Issue</th>
                <th className="py-3 px-4">Next Station</th>
                <th className="py-3 px-4">Submitted</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6ECE8] text-sm">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 px-4 text-center text-xs text-[#5B7068]">
                    Loading assignments...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-xs text-[#5B7068]">
                    No assignments match the current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F7F9F7]/70">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-[#172B24] tabular-nums whitespace-nowrap">
                      {c.complaintReference}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#172B24] whitespace-nowrap">
                      {c.trainNumber} · {c.coach}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#172B24]">
                      <IssueCategoryLabel code={c.issueCategory} />
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4A6057]">
                      {c.nextStation || '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#5B7068] tabular-nums whitespace-nowrap">
                      {formatDateTime(c.createdAt)}
                    </td>
                    <td className="py-3 px-4">
                      <PriorityIndicator priority={c.priority} />
                    </td>
                    <td className="py-3 px-4">
                      <StatusIndicator status={c.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => navigate(`/staff/complaints/${c.id}`)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#116B50] bg-[#DDF3E9] hover:bg-[#CBEBD9] rounded-lg whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Execute</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
