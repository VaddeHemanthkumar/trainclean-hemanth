import {
  Activity,
  BarChart3,
  Clock,
  Download,
  RefreshCw,
  ShieldAlert,
  TrainFront,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  IssueCategoryLabel,
  PriorityIndicator,
  StatusIndicator,
  formatDateTime,
} from '../components/StatusVisuals';
import { VoiceToTextButton } from '../components/VoiceToTextButton';
import { useAuth } from '../context/AuthContext';
import { useRealtimeSocket } from '../hooks/useRealtimeSocket';
import { api } from '../services/api';
import type {
  AdminOverview,
  Assignment,
  AssignmentHistory,
  Complaint,
  ComplaintStatus,
  PriorityLevel,
  User,
} from '../types/smartrail';

interface AdminDashboardPageProps {
  navigate: (path: string) => void;
}

const ADMIN_STATUS_OPTIONS: Array<{ value: ComplaintStatus; label: string }> = [
  { value: 'SUBMITTED', label: 'Submitted' },
  { value: 'SEARCHING_FOR_STAFF', label: 'Searching for Staff' },
  { value: 'OFFERED_TO_STAFF', label: 'Offered to Staff' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'STAFF_PREPARING', label: 'Staff Preparing' },
  { value: 'STAFF_APPROACHING', label: 'Staff Approaching' },
  { value: 'CLEANING_IN_PROGRESS', label: 'Cleaning in Progress' },
  { value: 'COMPLETION_SUBMITTED', label: 'Completion Submitted' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'UNASSIGNED', label: 'Unassigned' },
  { value: 'ESCALATED', label: 'Escalated' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export function AdminDashboardPage({ navigate }: AdminDashboardPageProps) {
  const { user, token, systemStatus } = useAuth();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [histories, setHistories] = useState<AssignmentHistory[]>([]);
  const [staffList, setStaffList] = useState<User[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedComplaintId, setSelectedComplaintId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [adminNote, setAdminNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadData = useCallback(async () => {
    if (!token) return;
    try {
      const [ov, cmp, st] = await Promise.all([
        api.getAdminOverview(token),
        api.getAdminComplaints(token),
        api.getAdminStaff(token),
      ]);
      setOverview(ov.overview);
      setComplaints(cmp.complaints);
      setAssignments(cmp.assignments);
      setHistories(cmp.assignmentHistory);
      setStaffList(st.users.filter((u) => u.role === 'STAFF' && u.active));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load administration data.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token && user?.role === 'ADMIN') {
      loadData();
    } else {
      setLoading(false);
    }
  }, [token, user, loadData]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useRealtimeSocket(
    useCallback(
      (msg) => {
        if (
          token &&
          user?.role === 'ADMIN' &&
          (msg.type === 'complaint:created' ||
            msg.type === 'complaint:updated' ||
            msg.type === 'offer:created' ||
            msg.type === 'offer:updated' ||
            msg.type === 'notification:created')
        ) {
          loadData();
        }
      },
      [token, user, loadData]
    ),
    token
  );

  if (!user || !token || user.role !== 'ADMIN') {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <ShieldAlert className="w-10 h-10 text-[#116B50] mx-auto" />
        <h1 className="text-2xl font-bold text-[#172B24]">Administrator Access Required</h1>
        <p className="text-sm text-[#4A6057]">
          Sign in as an Administrator to monitor hybrid assignments, manage trains & stations,
          and inspect operational analytics.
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

  const handleAssignStaff = async (complaintId: string, staffId: string) => {
    if (!staffId) return;
    setSavingId(complaintId);
    setError(null);
    try {
      await api.updateAdminComplaint(token, complaintId, { assignedStaffId: staffId });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign staff.');
    } finally {
      setSavingId(null);
    }
  };

  const handlePriorityOverride = async (complaintId: string, priority: PriorityLevel) => {
    setSavingId(complaintId);
    setError(null);
    try {
      await api.updateAdminComplaint(token, complaintId, { priority });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update priority.');
    } finally {
      setSavingId(null);
    }
  };

  const handleStatusUpdate = async (complaintId: string, status: ComplaintStatus) => {
    setSavingId(complaintId);
    setError(null);
    try {
      await api.updateAdminComplaint(token, complaintId, { status });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setSavingId(null);
    }
  };

  const handleRetriggerHybridSearch = async (complaintId: string) => {
    setSavingId(complaintId);
    setError(null);
    try {
      await api.updateAdminComplaint(token, complaintId, { retriggerSearch: true });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restart hybrid search.');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveAdminNote = async (complaintId: string) => {
    const clean = adminNote.trim();
    if (!clean) return;
    setSavingId(complaintId);
    setError(null);
    try {
      await api.updateAdminComplaint(token, complaintId, { note: clean });
      setAdminNote('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save administrator remark.');
    } finally {
      setSavingId(null);
    }
  };

  const pendingOffers = assignments.filter(
    (a) => a.offerStatus === 'PENDING' && new Date(a.offerExpiresAt).getTime() > nowMs
  );

  const filteredComplaints = complaints.filter((c) => {
    if (statusFilter === 'ALL') return true;
    if (statusFilter === 'NEEDS_ATTENTION') {
      return c.status === 'UNASSIGNED' || c.status === 'ESCALATED' || c.status === 'COMPLETION_SUBMITTED';
    }
    return c.status === statusFilter;
  });

  const selectedHistory = selectedComplaintId
    ? histories.filter((h) => h.complaintId === selectedComplaintId)
    : [];
  const selectedComplaint = selectedComplaintId
    ? complaints.find((c) => c.id === selectedComplaintId) ?? null
    : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header & Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#172B24]">Operations Control Desk</h1>
          <p className="text-xs text-[#4A6057] mt-1">
            {systemStatus?.mode === 'demonstration'
              ? 'Live hybrid dispatch monitoring with seeded demonstration records alongside real submissions.'
              : 'Live operational metrics from AWS AppSync / DynamoDB.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/admin/staff')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#172B24] bg-white border border-[#CBD5CF] hover:border-[#116B50] rounded-lg"
          >
            <Users className="w-3.5 h-3.5 text-[#116B50]" />
            <span>Staff & Teams</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/network')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#172B24] bg-white border border-[#CBD5CF] hover:border-[#116B50] rounded-lg"
          >
            <TrainFront className="w-3.5 h-3.5 text-[#116B50]" />
            <span>Trains, Stations & Rules</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/analytics')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#172B24] bg-white border border-[#CBD5CF] hover:border-[#116B50] rounded-lg"
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#116B50]" />
            <span>Analytics</span>
          </button>
          <button
            type="button"
            onClick={() => api.downloadAdminCsv(token)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      {overview && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          {[
            { label: 'Total Requests', value: overview.totalComplaints },
            { label: 'Open Queue', value: overview.openRequests },
            { label: 'Searching / Offered', value: overview.searchingRequests },
            { label: 'Active Assigned', value: overview.assignedRequests },
            { label: 'Completed / Resolved', value: overview.completedRequests },
            { label: 'Unassigned / Escalated', value: overview.unassignedRequests, alert: overview.unassignedRequests > 0 },
            {
              label: 'Avg Assign Time',
              value:
                overview.averageAssignmentSeconds !== null
                  ? `${overview.averageAssignmentSeconds}s`
                  : '—',
            },
            {
              label: 'Online Staff',
              value: `${overview.onlineStaffCount}/${overview.totalStaffCount}`,
            },
          ].map((item) => (
            <div
              key={item.label}
              className={`bg-white border rounded-xl p-3.5 space-y-1 ${
                item.alert ? 'border-[#FECACA] bg-[#FEF2F2]/40' : 'border-[#DCE5DF]'
              }`}
            >
              <div className="text-[11px] text-[#5B7068] truncate">{item.label}</div>
              <div
                className={`text-xl font-bold font-mono tabular-nums ${
                  item.alert ? 'text-[#B91C1C]' : 'text-[#172B24]'
                }`}
              >
                {item.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Live Assignment Monitoring Strip */}
      <div className="bg-white border border-[#DCE5DF] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#116B50]" />
            <h2 className="text-sm font-semibold text-[#172B24]">
              Live Assignment Engine & Active Offers ({pendingOffers.length})
            </h2>
          </div>
          <span className="text-xs text-[#5B7068]">
            Backend-enforced sequential offer dispatch with station fallback
          </span>
        </div>

        {pendingOffers.length === 0 ? (
          <p className="text-xs text-[#5B7068]">
            No active pending staff offers right now. New passenger requests trigger sequential
            offers automatically.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {pendingOffers.map((offer) => {
              const cmp = complaints.find((c) => c.id === offer.complaintId);
              const secsLeft = Math.max(
                0,
                Math.ceil((new Date(offer.offerExpiresAt).getTime() - nowMs) / 1000)
              );
              return (
                <div
                  key={offer.id}
                  className="border border-[#DCE5DF] bg-[#F7F9F7] rounded-lg p-3.5 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-[#172B24]">
                      {cmp?.complaintReference ?? offer.complaintId}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#8A5A00]">
                      <Clock className="w-3 h-3" />
                      {secsLeft}s left
                    </span>
                  </div>
                  <div className="text-[#4A6057]">
                    Offered to <strong className="text-[#172B24]">{offer.staffName}</strong> ·{' '}
                    <span className="font-mono">{offer.assignmentType.replace(/_/g, ' ')}</span>
                    {offer.stationCode ? ` @ ${offer.stationCode}` : ''}
                  </div>
                  {cmp && (
                    <div className="text-[11px] text-[#5B7068]">
                      Train {cmp.trainNumber} · Coach {cmp.coach} · Next: {cmp.nextStation || 'N/A'}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Charts Preview */}
      {overview && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-[#DCE5DF] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#172B24]">Requests by Train</h2>
              <span className="text-xs text-[#5B7068]">Total vs Completed</span>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={overview.byTrain}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E6ECE8" />
                  <XAxis dataKey="train" tick={{ fontSize: 12, fill: '#4A6057' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#4A6057' }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Total" fill="#116B50" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="resolved" name="Completed" fill="#F0B44C" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-[#DCE5DF] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#172B24]">Requests by Category</h2>
              <span className="text-xs text-[#5B7068]">Distribution</span>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={overview.byCategory} layout="vertical" margin={{ left: 30 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E6ECE8" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                  <YAxis
                    type="category"
                    dataKey="category"
                    width={140}
                    tick={{ fontSize: 11, fill: '#172B24' }}
                  />
                  <Tooltip />
                  <Bar dataKey="count" name="Requests" fill="#116B50" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Assignment & Escalation Queue Table */}
      <div className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE5DF] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#172B24]">
              Assignment Monitoring & Dispatch Controls
            </h2>
            <p className="text-xs text-[#5B7068]">
              Manually assign or reassign teams, re-run hybrid search, verify completions, or
              inspect assignment audit logs.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="admin-status-filter" className="text-xs text-[#5B7068]">
              Filter:
            </label>
            <select
              id="admin-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
            >
              <option value="ALL">All Requests ({complaints.length})</option>
              <option value="NEEDS_ATTENTION">Needs Attention / Unassigned / Verification</option>
              <option value="OFFERED_TO_STAFF">Offered to Staff</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="CLEANING_IN_PROGRESS">Cleaning in Progress</option>
              <option value="COMPLETION_SUBMITTED">Completion Submitted</option>
              <option value="UNASSIGNED">Unassigned</option>
              <option value="ESCALATED">Escalated</option>
              <option value="RESOLVED">Resolved</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DCE5DF] bg-[#F7F9F7] text-xs font-semibold text-[#4A6057]">
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Train · Coach · Next Station</th>
                <th className="py-3 px-4">Issue</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4">Assign / Reassign</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6ECE8] text-xs">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#5B7068]">
                    Loading requests...
                  </td>
                </tr>
              ) : filteredComplaints.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#5B7068]">
                    No requests match this filter.
                  </td>
                </tr>
              ) : (
                filteredComplaints.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F7F9F7]/70">
                    <td className="py-3 px-4 font-mono font-semibold text-[#172B24] tabular-nums whitespace-nowrap">
                      <div>{c.complaintReference}</div>
                      {c.isDemoData && (
                        <div className="text-[10px] font-sans font-normal text-[#647A71]">
                          Demo Record
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-[#172B24]">
                      <div className="font-mono font-medium">
                        {c.trainNumber} · {c.coach}
                      </div>
                      <div className="text-[11px] text-[#5B7068]">
                        Next: {c.nextStation || 'Unavailable'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[#172B24]">
                      <IssueCategoryLabel code={c.issueCategory} />
                      {c.assignmentType && (
                        <div className="text-[10px] font-mono text-[#5B7068] mt-0.5">
                          {c.assignmentType.replace(/_/g, ' ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-col gap-1 items-start">
                        <select
                          aria-label={`Priority for ${c.complaintReference}`}
                          disabled={savingId === c.id}
                          value={c.priority}
                          onChange={(e) =>
                            handlePriorityOverride(c.id, e.target.value as PriorityLevel)
                          }
                          className="px-2 py-1 text-xs bg-[#F7F9F7] border border-[#CBD5CF] rounded"
                        >
                          <option value="HIGH">HIGH</option>
                          <option value="MEDIUM">MEDIUM</option>
                          <option value="LOW">LOW</option>
                        </select>
                        <PriorityIndicator
                          priority={c.priority}
                          overridden={c.priorityOverridden}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        aria-label={`Assign staff for ${c.complaintReference}`}
                        disabled={savingId === c.id}
                        value={c.assignedStaffId || ''}
                        onChange={(e) => handleAssignStaff(c.id, e.target.value)}
                        className="px-2.5 py-1.5 text-xs bg-[#F7F9F7] border border-[#CBD5CF] rounded max-w-[180px]"
                      >
                        <option value="">Unassigned</option>
                        {staffList.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-col gap-1 items-start">
                        <select
                          aria-label={`Status for ${c.complaintReference}`}
                          disabled={savingId === c.id}
                          value={c.status}
                          onChange={(e) =>
                            handleStatusUpdate(c.id, e.target.value as ComplaintStatus)
                          }
                          className="px-2 py-1 text-xs bg-[#F7F9F7] border border-[#CBD5CF] rounded"
                        >
                          {ADMIN_STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <StatusIndicator status={c.status} />
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      {(c.status === 'UNASSIGNED' || c.status === 'ESCALATED') && (
                        <button
                          type="button"
                          disabled={savingId === c.id}
                          onClick={() => handleRetriggerHybridSearch(c.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#116B50] border border-[#116B50]/30 rounded hover:bg-[#DDF3E9]/50"
                          title="Re-run hybrid onboard & station dispatch search"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Retry Dispatch</span>
                        </button>
                      )}
                      {c.status === 'COMPLETION_SUBMITTED' && (
                        <button
                          type="button"
                          disabled={savingId === c.id}
                          onClick={() => handleStatusUpdate(c.id, 'RESOLVED')}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-[#116B50] rounded hover:bg-[#0C4F3B]"
                        >
                          Verify Resolved
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedComplaintId(
                            selectedComplaintId === c.id ? null : c.id
                          )
                        }
                        className="text-xs font-semibold text-[#172B24] hover:text-[#116B50] underline"
                      >
                        {selectedComplaintId === c.id ? 'Hide Audit' : 'Audit Log'}
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/staff/complaints/${c.id}`)}
                        className="text-xs font-semibold text-[#116B50] hover:underline"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Complaint Assignment Audit Panel */}
      {selectedComplaint && (
        <div className="bg-white border border-[#DCE5DF] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6ECE8] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#172B24]">
                Assignment Audit Log ·{' '}
                <span className="font-mono">{selectedComplaint.complaintReference}</span>
              </h3>
              <p className="text-xs text-[#5B7068]">
                Train {selectedComplaint.trainNumber} · Coach {selectedComplaint.coach} ·{' '}
                {selectedHistory.length} dispatch events recorded
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedComplaintId(null)}
              className="text-xs font-medium text-[#4A6057] hover:text-[#172B24]"
            >
              Close Audit
            </button>
          </div>
          {selectedHistory.length === 0 ? (
            <p className="text-xs text-[#5B7068]">No assignment history events recorded.</p>
          ) : (
            <ol className="space-y-2.5">
              {selectedHistory.map((h) => (
                <li
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-[#F1F5F3] pb-2 last:border-b-0"
                >
                  <div>
                    <span className="font-mono font-semibold text-[#116B50]">{h.eventType}</span>
                    {h.staffName && (
                      <span className="text-[#172B24] font-medium"> · {h.staffName}</span>
                    )}
                    {h.remarks && <span className="text-[#4A6057]"> — {h.remarks}</span>}
                  </div>
                  <span className="font-mono text-[11px] text-[#5B7068] tabular-nums">
                    {formatDateTime(h.timestamp)}
                  </span>
                </li>
              ))}
            </ol>
          )}

          <div className="pt-4 border-t border-[#E6ECE8] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="admin-dispatch-note" className="text-xs font-semibold text-[#172B24]">
                Administrator Remark / Escalation Description
              </label>
              <VoiceToTextButton
                currentValue={adminNote}
                onTranscript={setAdminNote}
                roleContext="administrator dispatch escalation note"
                maxLength={500}
                disabled={savingId === selectedComplaint.id}
                compact
              />
            </div>
            <textarea
              id="admin-dispatch-note"
              rows={2}
              maxLength={500}
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
              placeholder="Dictate or type operational instructions for this request..."
              className="w-full px-3 py-2 text-xs bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingId === selectedComplaint.id || !adminNote.trim()}
                onClick={() => handleSaveAdminNote(selectedComplaint.id)}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg disabled:opacity-50"
              >
                {savingId === selectedComplaint.id ? 'Saving...' : 'Save Admin Remark'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
