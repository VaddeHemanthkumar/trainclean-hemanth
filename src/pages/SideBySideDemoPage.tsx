import {
  BellRing,
  CheckCircle2,
  Clock,
  Footprints,
  MapPin,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  TrainFront,
  UserCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IssueCategoryLabel,
  PriorityIndicator,
  StatusIndicator,
  TrainStatusCard,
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
  CategoryConfig,
  Complaint,
  ComplaintStatus,
  ComplaintUpdate,
  StaffAvailability,
  StaffProfile,
  TrainRunningStatus,
} from '../types/smartrail';

interface SideBySideDemoPageProps {
  navigate: (path: string) => void;
}

type DemoRoleView = 'SIDE_BY_SIDE' | 'PASSENGER' | 'STAFF' | 'ADMIN';

const DEMO_STAFF_ACCOUNTS = [
  { id: 'usr-staff-1', label: 'Ramesh Kumar (Onboard 12627 · S4/B2/A1)' },
  { id: 'usr-staff-2', label: 'Priya Nair (Onboard 12627 · S3/S5)' },
  { id: 'usr-staff-3', label: 'Vikram Singh (Onboard 12627 · S1/S2)' },
  { id: 'usr-staff-4', label: 'Kiran Patel (Station Team · VGLJ)' },
  { id: 'usr-staff-5', label: 'Deepak Verma (Station Team · KOTA)' },
];

export function SideBySideDemoPage({ navigate }: SideBySideDemoPageProps) {
  const { systemStatus } = useAuth();
  const [roleView, setRoleView] = useState<DemoRoleView>('SIDE_BY_SIDE');

  // Real JWT tokens obtained from /api/auth/demo-login for independent panes
  const [passengerToken, setPassengerToken] = useState<string | null>(null);
  const [staffToken, setStaffToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [selectedStaffId, setSelectedStaffId] = useState<string>('usr-staff-1');

  // Passenger Pane State
  const [categories, setCategories] = useState<CategoryConfig[]>([]);
  const [trainNumber, setTrainNumber] = useState('12627');
  const [coach, setCoach] = useState('S4');
  const [issueCategory, setIssueCategory] = useState('UNCLEAN_TOILET');
  const [description, setDescription] = useState(
    'Coach S4 rear washroom floor is wet and dustbin is overflowing.'
  );
  const [trainStatus, setTrainStatus] = useState<TrainRunningStatus | null>(null);
  const [activeRef, setActiveRef] = useState<string | null>(null);
  const [trackedComplaint, setTrackedComplaint] = useState<Complaint | null>(null);
  const [trackedUpdates, setTrackedUpdates] = useState<ComplaintUpdate[]>([]);
  const [trackedHistory, setTrackedHistory] = useState<AssignmentHistory[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Staff Pane State
  const [staffProfile, setStaffProfile] = useState<StaffProfile | null>(null);
  const [pendingOffers, setPendingOffers] = useState<
    Array<{ assignment: Assignment; complaint: Complaint }>
  >([]);
  const [staffComplaints, setStaffComplaints] = useState<Complaint[]>([]);
  const [staffBusyId, setStaffBusyId] = useState<string | null>(null);
  const [completionNote, setCompletionNote] = useState(
    'Sanitized coach toilet, mopped floor, and replaced waste liner.'
  );

  // Admin Pane State
  const [adminOverview, setAdminOverview] = useState<AdminOverview | null>(null);
  const [adminComplaints, setAdminComplaints] = useState<Complaint[]>([]);
  const [adminDemoNote, setAdminDemoNote] = useState('');
  const [adminDemoTargetId, setAdminDemoTargetId] = useState('');
  const [adminSaving, setAdminSaving] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // Bootstrap real session tokens for Passenger, Staff, Admin in demonstration mode
  useEffect(() => {
    if (systemStatus && systemStatus.mode === 'amplify') {
      return;
    }
    Promise.all([
      api.demoLogin('PASSENGER', 'usr-passenger-1'),
      api.demoLogin('STAFF', selectedStaffId),
      api.demoLogin('ADMIN', 'usr-admin-1'),
      api.getCategories(),
    ])
      .then(([p, s, a, cats]) => {
        setPassengerToken(p.token);
        setStaffToken(s.token);
        setAdminToken(a.token);
        setCategories(cats.categories);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to initialize live demonstration.');
      });
  }, [selectedStaffId, systemStatus]);

  // Fetch train status whenever trainNumber changes
  useEffect(() => {
    if (!/^\d{4,5}$/.test(trainNumber.trim())) return;
    api
      .getTrainStatus(trainNumber.trim(), today)
      .then((res) => setTrainStatus(res.trainStatus))
      .catch(() => {});
  }, [trainNumber, today]);

  // Real-time countdown ticker
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const refreshPassengerTrack = useCallback(async (ref: string) => {
    try {
      const res = await api.trackComplaint(ref);
      setTrackedComplaint(res.complaint);
      setTrackedUpdates(res.updates);
      setTrackedHistory(res.assignmentHistory);
      setTrainStatus(res.trainStatus);
    } catch {
      // Ignore transient errors during refresh
    }
  }, []);

  const refreshStaffPane = useCallback(async () => {
    if (!staffToken) return;
    try {
      const [prof, off, cmp] = await Promise.all([
        api.getStaffProfile(staffToken),
        api.getStaffOffers(staffToken),
        api.getStaffComplaints(staffToken),
      ]);
      setStaffProfile(prof.profile);
      setPendingOffers(off.pendingOffers);
      setStaffComplaints(cmp.complaints);
    } catch {
      // Ignore transient errors
    }
  }, [staffToken]);

  const refreshAdminPane = useCallback(async () => {
    if (!adminToken) return;
    try {
      const [ov, cmp] = await Promise.all([
        api.getAdminOverview(adminToken),
        api.getAdminComplaints(adminToken),
      ]);
      setAdminOverview(ov.overview);
      setAdminComplaints(cmp.complaints);
      setAdminDemoTargetId((prev) => prev || cmp.complaints[0]?.id || '');
    } catch {
      // Ignore transient errors
    }
  }, [adminToken]);

  useEffect(() => {
    refreshStaffPane();
  }, [refreshStaffPane]);

  useEffect(() => {
    refreshAdminPane();
  }, [refreshAdminPane]);

  useRealtimeSocket(
    useCallback(
      (msg) => {
        if (
          msg.type === 'complaint:created' ||
          msg.type === 'complaint:updated' ||
          msg.type === 'offer:created' ||
          msg.type === 'offer:updated' ||
          msg.type === 'notification:created'
        ) {
          if (activeRef) refreshPassengerTrack(activeRef);
          refreshStaffPane();
          refreshAdminPane();
        }
      },
      [activeRef, refreshPassengerTrack, refreshStaffPane, refreshAdminPane]
    ),
    adminToken
  );

  if (systemStatus?.mode === 'amplify') {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <ShieldCheck className="w-10 h-10 text-[#116B50] mx-auto" />
        <h1 className="text-2xl font-bold text-[#172B24]">
          Side-by-Side Demo Disabled in Production Mode
        </h1>
        <p className="text-sm text-[#4A6057]">
          Production AWS Cognito authentication is active. Please sign in individually via the
          standard Passenger, Staff, or Admin portals.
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

  const handlePassengerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.submitComplaint(
        {
          ticketType: 'RESERVED',
          ticketReference: '4521897630',
          ticketClassLabel: 'Sleeper Class (SL)',
          trainNumber,
          journeyDate: today,
          coach,
          issueCategory,
          description,
        },
        passengerToken
      );
      setActiveRef(res.complaint.complaintReference);
      setTrackedComplaint(res.complaint);
      setTrackedUpdates(res.updates);
      setTrackedHistory(res.assignmentHistory);
      setTrainStatus(res.trainStatus);
      await Promise.all([refreshStaffPane(), refreshAdminPane()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptOffer = async (assignmentId: string) => {
    if (!staffToken) return;
    setStaffBusyId(assignmentId);
    setError(null);
    try {
      await api.acceptStaffOffer(staffToken, assignmentId);
      await refreshStaffPane();
      if (activeRef) await refreshPassengerTrack(activeRef);
      await refreshAdminPane();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offer claim failed.');
    } finally {
      setStaffBusyId(null);
    }
  };

  const handleRejectOffer = async (assignmentId: string) => {
    if (!staffToken) return;
    setStaffBusyId(assignmentId);
    setError(null);
    try {
      await api.rejectStaffOffer(staffToken, assignmentId, 'Declined in live demo');
      await refreshStaffPane();
      if (activeRef) await refreshPassengerTrack(activeRef);
      await refreshAdminPane();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to decline offer.');
    } finally {
      setStaffBusyId(null);
    }
  };

  const handleStaffStep = async (complaintId: string, status: ComplaintStatus) => {
    if (!staffToken) return;
    setStaffBusyId(complaintId);
    setError(null);
    try {
      await api.updateStaffComplaintStatus(staffToken, complaintId, {
        status,
        note: status === 'COMPLETION_SUBMITTED' ? completionNote : undefined,
      });
      await refreshStaffPane();
      if (activeRef) await refreshPassengerTrack(activeRef);
      await refreshAdminPane();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update job status.');
    } finally {
      setStaffBusyId(null);
    }
  };

  const handleStaffAvailability = async (availability: StaffAvailability) => {
    if (!staffToken) return;
    try {
      const res = await api.updateStaffProfile(staffToken, { availability });
      setStaffProfile(res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update availability.');
    }
  };

  const handlePassengerConfirm = async () => {
    if (!activeRef) return;
    setError(null);
    try {
      await api.confirmResolved(activeRef);
      await refreshPassengerTrack(activeRef);
      await refreshAdminPane();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm completion.');
    }
  };

  const showPassenger =
    roleView === 'SIDE_BY_SIDE' || roleView === 'PASSENGER';
  const showStaff =
    roleView === 'SIDE_BY_SIDE' || roleView === 'STAFF';
  const showAdmin = roleView === 'ADMIN';

  const activeAssignedJobs = staffComplaints.filter(
    (c) =>
      c.assignedStaffId === selectedStaffId &&
      ['ASSIGNED', 'STAFF_PREPARING', 'STAFF_APPROACHING', 'CLEANING_IN_PROGRESS'].includes(
        c.status
      )
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Workbench Header + Role Switcher */}
      <div className="bg-white border border-[#DCE5DF] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#116B50]">
            <Sparkles className="w-4 h-4" />
            <span>LIVE REAL-TIME HYBRID DISPATCH WORKBENCH</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#172B24]">
            Side-by-Side Passenger & Cleaning Staff Demo
          </h1>
          <p className="text-xs text-[#4A6057] max-w-2xl">
            Submit a cleanliness request on the left and watch the real backend WebSocket engine
            dispatch sequential timed offers to onboard or next-station cleaning staff on the right.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-[#F7F9F7] border border-[#DCE5DF] p-1 rounded-lg">
          {(
            [
              { id: 'SIDE_BY_SIDE', label: 'Side-by-Side Demo' },
              { id: 'PASSENGER', label: 'Passenger App' },
              { id: 'STAFF', label: 'Staff App' },
              { id: 'ADMIN', label: 'Admin App' },
            ] as Array<{ id: DemoRoleView; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleView(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                roleView === tab.id
                  ? 'bg-[#116B50] text-white'
                  : 'text-[#4A6057] hover:text-[#172B24]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {/* Main Responsive Grid */}
      {!showAdmin ? (
        <div
          className={`grid gap-6 items-start ${
            roleView === 'SIDE_BY_SIDE' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1 max-w-3xl mx-auto'
          }`}
        >
          {/* PASSENGER PANE */}
          {showPassenger && (
            <section className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
              <div className="px-5 py-4 bg-[#0B3D2E] text-white flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-mono text-[#DDF3E9]">PASSENGER VIEW</div>
                  <h2 className="text-base font-bold">Request & Live Journey Tracker</h2>
                </div>
                {trackedComplaint && (
                  <button
                    type="button"
                    onClick={() => {
                      setTrackedComplaint(null);
                      setActiveRef(null);
                    }}
                    className="px-2.5 py-1 text-xs font-medium bg-white/10 hover:bg-white/20 rounded"
                  >
                    New Request
                  </button>
                )}
              </div>

              <div className="p-5 space-y-5">
                {!trackedComplaint ? (
                  <form onSubmit={handlePassengerSubmit} className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="demo-train"
                          className="block text-xs font-medium text-[#172B24] mb-1"
                        >
                          Train Number
                        </label>
                        <select
                          id="demo-train"
                          value={trainNumber}
                          onChange={(e) => setTrainNumber(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                        >
                          <option value="12627">12627 · Karnataka Express</option>
                          <option value="12951">12951 · Tejas Rajdhani</option>
                          <option value="22436">22436 · Vande Bharat</option>
                          <option value="12301">12301 · Howrah Rajdhani</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="demo-coach"
                          className="block text-xs font-medium text-[#172B24] mb-1"
                        >
                          Coach
                        </label>
                        <input
                          id="demo-coach"
                          type="text"
                          required
                          value={coach}
                          onChange={(e) => setCoach(e.target.value.toUpperCase())}
                          className="w-full px-3 py-2 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                        />
                      </div>
                    </div>

                    {trainStatus && <TrainStatusCard trainStatus={trainStatus} />}

                    <div>
                      <label
                        htmlFor="demo-cat"
                        className="block text-xs font-medium text-[#172B24] mb-1"
                      >
                        Cleanliness Issue
                      </label>
                      <select
                        id="demo-cat"
                        value={issueCategory}
                        onChange={(e) => setIssueCategory(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                      >
                        {categories.map((cat) => (
                          <option key={cat.code} value={cat.code}>
                            {cat.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor="demo-desc"
                          className="block text-xs font-medium text-[#172B24]"
                        >
                          Description
                        </label>
                        <VoiceToTextButton
                          currentValue={description}
                          onTranscript={setDescription}
                          roleContext="passenger cleanliness complaint description"
                          maxLength={1000}
                          compact
                        />
                      </div>
                      <textarea
                        id="demo-desc"
                        rows={2}
                        required
                        minLength={10}
                        maxLength={1000}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
                    >
                      <Send className="w-4 h-4" />
                      <span>
                        {submitting
                          ? 'Dispatching Hybrid Offer...'
                          : 'Book Cleaning Request Now'}
                      </span>
                    </button>
                  </form>
                ) : (
                  <div className="space-y-4">
                    <div className="bg-[#F7F9F7] border border-[#DCE5DF] rounded-xl p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-sm font-bold text-[#172B24]">
                          {trackedComplaint.complaintReference}
                        </span>
                        <StatusIndicator status={trackedComplaint.status} />
                      </div>
                      <div className="text-xs text-[#4A6057] flex flex-wrap items-center gap-3">
                        <span>
                          Train{' '}
                          <strong className="font-mono text-[#172B24]">
                            {trackedComplaint.trainNumber}
                          </strong>{' '}
                          · Coach{' '}
                          <strong className="font-mono text-[#172B24]">
                            {trackedComplaint.coach}
                          </strong>
                        </span>
                        <PriorityIndicator priority={trackedComplaint.priority} />
                      </div>
                      <div className="text-xs text-[#172B24]">
                        <IssueCategoryLabel code={trackedComplaint.issueCategory} /> —{' '}
                        {trackedComplaint.description}
                      </div>

                      {trackedComplaint.assignedStaffName ? (
                        <div className="pt-2 border-t border-[#E6ECE8] flex items-center justify-between text-xs">
                          <span className="text-[#116B50] font-semibold flex items-center gap-1.5">
                            <UserCheck className="w-3.5 h-3.5" />
                            Assigned: {trackedComplaint.assignedStaffName}
                          </span>
                          <span className="font-mono text-[#5B7068]">
                            {trackedComplaint.assignmentType?.replace(/_/g, ' ')}
                          </span>
                        </div>
                      ) : (
                        <div className="pt-2 border-t border-[#E6ECE8] text-xs text-[#8A5A00]">
                          {trackedComplaint.status === 'UNASSIGNED'
                            ? 'No onboard/station staff accepted — escalated to Admin.'
                            : 'Matching eligible onboard & next-station staff in real time...'}
                        </div>
                      )}
                    </div>

                    {trainStatus && <TrainStatusCard trainStatus={trainStatus} />}

                    {trackedComplaint.status === 'COMPLETION_SUBMITTED' && (
                      <div className="bg-[#ECF8F2] border border-[#116B50]/30 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs text-[#0B3D2E]">
                          <strong>Staff submitted completion!</strong> Confirm coach cleanliness to
                          close the request.
                        </div>
                        <button
                          type="button"
                          onClick={handlePassengerConfirm}
                          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
                        >
                          Confirm Resolved
                        </button>
                      </div>
                    )}

                    {/* Live Timeline */}
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[#172B24]">
                        Live Passenger Updates ({trackedUpdates.length})
                      </div>
                      <ol className="space-y-2 max-h-56 overflow-y-auto pr-1">
                        {trackedUpdates.map((u) => (
                          <li
                            key={u.id}
                            className="text-xs bg-[#F7F9F7] border border-[#E6ECE8] rounded-lg p-2.5 flex items-start justify-between gap-2"
                          >
                            <div>
                              <span className="font-semibold text-[#116B50]">{u.status}</span>
                              <p className="text-[#2D443B] mt-0.5">{u.message}</p>
                            </div>
                            <span className="font-mono text-[10px] text-[#647A71] whitespace-nowrap">
                              {formatDateTime(u.createdAt)}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    {trackedHistory.length > 0 && (
                      <div className="text-[11px] text-[#5B7068] border-t border-[#E6ECE8] pt-2">
                        Dispatch events: {trackedHistory.map((h) => h.eventType).join(' → ')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* STAFF PANE */}
          {showStaff && (
            <section className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
              <div className="px-5 py-4 bg-[#172B24] text-white space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono text-[#DDF3E9]">CLEANING STAFF VIEW</div>
                    <h2 className="text-base font-bold">Onboard & Station Dispatch Receiver</h2>
                  </div>
                  {staffProfile && (
                    <div className="flex items-center gap-1">
                      {(['ONLINE', 'BUSY', 'OFFLINE'] as StaffAvailability[]).map((av) => (
                        <button
                          key={av}
                          type="button"
                          onClick={() => handleStaffAvailability(av)}
                          className={`px-2 py-0.5 text-[11px] font-mono font-semibold rounded border ${
                            staffProfile.availability === av
                              ? 'bg-[#116B50] text-white border-[#116B50]'
                              : 'bg-white/10 text-white/80 border-white/20'
                          }`}
                        >
                          {av}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="demo-staff-select" className="text-xs text-[#DDF3E9]">
                    Active Staff Identity:
                  </label>
                  <select
                    id="demo-staff-select"
                    value={selectedStaffId}
                    onChange={(e) => setSelectedStaffId(e.target.value)}
                    className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs bg-[#0B3D2E] text-white border border-white/25 rounded"
                  >
                    {DEMO_STAFF_ACCOUNTS.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-5 space-y-5">
                {staffProfile && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#F7F9F7] border border-[#DCE5DF] rounded-lg px-3.5 py-2.5">
                    <div>
                      <span className="font-semibold text-[#172B24]">{staffProfile.staffType}</span>{' '}
                      ·{' '}
                      {staffProfile.staffType === 'ONBOARD'
                        ? `Trains ${staffProfile.assignedTrainNumbers.join(', ')} · Coaches ${staffProfile.assignedCoaches.join(', ')}`
                        : `Station ${staffProfile.assignedStationCode}`}
                    </div>
                    <div className="font-mono text-[#116B50] font-semibold">
                      Jobs: {staffProfile.currentActiveJobs}/{staffProfile.maximumActiveJobs}
                    </div>
                  </div>
                )}

                {/* Incoming Timed Offers */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#172B24]">
                      <BellRing className="w-4 h-4 text-[#116B50]" />
                      <span>Incoming Timed Cleaning Offers ({pendingOffers.length})</span>
                    </div>
                    <button
                      type="button"
                      onClick={refreshStaffPane}
                      className="text-xs text-[#116B50] hover:underline inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Sync</span>
                    </button>
                  </div>

                  {pendingOffers.length === 0 ? (
                    <div className="border border-dashed border-[#CBD5CF] rounded-xl p-5 text-center text-xs text-[#5B7068]">
                      No pending offer for this staff identity right now. Submit a request on the
                      left (or switch to Ramesh Kumar for Train 12627 Coach S4, or Reject an offer
                      to watch Priya Nair / Kiran Station Team receive fallback!).
                    </div>
                  ) : (
                    pendingOffers.map(({ assignment, complaint }) => {
                      const secondsLeft = Math.max(
                        0,
                        Math.ceil(
                          (new Date(assignment.offerExpiresAt).getTime() - nowMs) / 1000
                        )
                      );
                      return (
                        <div
                          key={assignment.id}
                          className="border border-[#116B50] bg-[#ECF8F2]/60 rounded-xl p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-[#172B24]">
                              {complaint.complaintReference}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[#B91C1C]">
                              <Clock className="w-3.5 h-3.5" />
                              {secondsLeft}s remaining
                            </span>
                          </div>
                          <div className="text-xs text-[#172B24] space-y-1">
                            <div>
                              <strong>Train {complaint.trainNumber}</strong> · Coach{' '}
                              <strong>{complaint.coach}</strong> ·{' '}
                              <IssueCategoryLabel code={complaint.issueCategory} />
                            </div>
                            <div className="text-[#4A6057]">{complaint.description}</div>
                            <div className="text-[11px] font-mono text-[#116B50]">
                              Match Reason: {assignment.assignmentType.replace(/_/g, ' ')}
                              {assignment.stationCode ? ` @ ${assignment.stationCode}` : ''}
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={staffBusyId === assignment.id}
                              onClick={() => handleAcceptOffer(assignment.id)}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Accept Offer</span>
                            </button>
                            <button
                              type="button"
                              disabled={staffBusyId === assignment.id}
                              onClick={() => handleRejectOffer(assignment.id)}
                              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-[#B91C1C] bg-white border border-[#FECACA] hover:bg-[#FEF2F2] rounded-lg"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Decline & Pass</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Active Assigned Jobs with Rapido-style Step Controls */}
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-[#172B24]">
                    Active Assigned Jobs ({activeAssignedJobs.length})
                  </div>
                  {activeAssignedJobs.length === 0 ? (
                    <p className="text-xs text-[#5B7068]">
                      Accept an incoming offer above to progress through Preparing → Approaching →
                      Cleaning → Completion.
                    </p>
                  ) : (
                    activeAssignedJobs.map((job) => (
                      <div
                        key={job.id}
                        className="border border-[#DCE5DF] bg-[#F7F9F7] rounded-xl p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[#172B24]">
                            {job.complaintReference} · {job.trainNumber} ({job.coach})
                          </span>
                          <StatusIndicator status={job.status} />
                        </div>

                        <div className="text-xs text-[#4A6057]">{job.description}</div>

                        {job.status === 'CLEANING_IN_PROGRESS' && (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label
                                htmlFor={`demo-staff-note-${job.id}`}
                                className="text-[11px] font-medium text-[#172B24]"
                              >
                                Completion Description / Remarks
                              </label>
                              <VoiceToTextButton
                                currentValue={completionNote}
                                onTranscript={setCompletionNote}
                                roleContext="cleaning staff completion remarks"
                                maxLength={500}
                                compact
                              />
                            </div>
                            <textarea
                              id={`demo-staff-note-${job.id}`}
                              rows={2}
                              maxLength={500}
                              value={completionNote}
                              onChange={(e) => setCompletionNote(e.target.value)}
                              placeholder="Completion remarks..."
                              className="w-full px-3 py-1.5 text-xs bg-white border border-[#CBD5CF] rounded-lg"
                            />
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2">
                          {job.status === 'ASSIGNED' && (
                            <button
                              type="button"
                              disabled={staffBusyId === job.id}
                              onClick={() => handleStaffStep(job.id, 'STAFF_PREPARING')}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
                            >
                              Mark Preparing
                            </button>
                          )}
                          {(job.status === 'ASSIGNED' || job.status === 'STAFF_PREPARING') && (
                            <button
                              type="button"
                              disabled={staffBusyId === job.id}
                              onClick={() => handleStaffStep(job.id, 'STAFF_APPROACHING')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
                            >
                              <Footprints className="w-3.5 h-3.5" />
                              <span>Approaching Coach</span>
                            </button>
                          )}
                          {job.status !== 'CLEANING_IN_PROGRESS' && (
                            <button
                              type="button"
                              disabled={staffBusyId === job.id}
                              onClick={() => handleStaffStep(job.id, 'CLEANING_IN_PROGRESS')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#116B50] bg-white border border-[#116B50]/40 hover:bg-[#DDF3E9]/50 rounded-lg"
                            >
                              <Wrench className="w-3.5 h-3.5" />
                              <span>Start Cleaning</span>
                            </button>
                          )}
                          {job.status === 'CLEANING_IN_PROGRESS' && (
                            <button
                              type="button"
                              disabled={staffBusyId === job.id}
                              onClick={() => handleStaffStep(job.id, 'COMPLETION_SUBMITTED')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Submit Completion</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
      ) : (
        /* ADMIN EMBEDDED VIEW inside Role Switcher */
        <section className="bg-white border border-[#DCE5DF] rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E6ECE8] pb-4">
            <div>
              <div className="text-[11px] font-mono text-[#116B50]">ADMINISTRATOR MONITOR</div>
              <h2 className="text-lg font-bold text-[#172B24]">
                Live Operations & Escalation Snapshot
              </h2>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
              >
                Open Full Admin Console
              </button>
              <button
                type="button"
                onClick={() => navigate('/admin/network')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#172B24] bg-white border border-[#CBD5CF] rounded-lg"
              >
                <TrainFront className="w-3.5 h-3.5 text-[#116B50]" />
                <span>Trains & Rules</span>
              </button>
            </div>
          </div>

          {adminOverview && (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              {[
                { label: 'Total Requests', value: adminOverview.totalComplaints },
                { label: 'Searching / Offered', value: adminOverview.searchingRequests },
                { label: 'Active Assigned', value: adminOverview.assignedRequests },
                { label: 'Completed', value: adminOverview.completedRequests },
                { label: 'Unassigned / Escalated', value: adminOverview.unassignedRequests },
                {
                  label: 'Online Staff',
                  value: `${adminOverview.onlineStaffCount}/${adminOverview.totalStaffCount}`,
                },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="bg-[#F7F9F7] border border-[#DCE5DF] rounded-lg p-3"
                >
                  <div className="text-[11px] text-[#5B7068]">{kpi.label}</div>
                  <div className="text-xl font-bold font-mono text-[#172B24] tabular-nums">
                    {kpi.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE5DF] bg-[#F7F9F7] text-[#4A6057]">
                  <th className="py-2.5 px-3">Reference</th>
                  <th className="py-2.5 px-3">Train · Coach</th>
                  <th className="py-2.5 px-3">Next Station</th>
                  <th className="py-2.5 px-3">Assigned Team</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6ECE8]">
                {adminComplaints.slice(0, 8).map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 px-3 font-mono font-semibold text-[#172B24]">
                      {c.complaintReference}
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      {c.trainNumber} · {c.coach}
                    </td>
                    <td className="py-2.5 px-3 text-[#4A6057]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#116B50]" />
                        {c.nextStation || 'Unavailable'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[#172B24]">
                      {c.assignedStaffName || 'Pending / Unassigned'}
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusIndicator status={c.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {adminToken && adminComplaints.length > 0 && (
            <div className="bg-[#F7F9F7] border border-[#DCE5DF] rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="demo-admin-note" className="text-xs font-semibold text-[#172B24]">
                  Quick Admin Dispatch Remark
                </label>
                <VoiceToTextButton
                  currentValue={adminDemoNote}
                  onTranscript={setAdminDemoNote}
                  roleContext="administrator dispatch note"
                  maxLength={500}
                  disabled={adminSaving}
                  compact
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  aria-label="Target complaint for admin remark"
                  value={adminDemoTargetId}
                  onChange={(e) => setAdminDemoTargetId(e.target.value)}
                  className="px-3 py-2 text-xs bg-white border border-[#CBD5CF] rounded-lg font-mono"
                >
                  {adminComplaints.slice(0, 10).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.complaintReference} ({c.trainNumber} · {c.coach})
                    </option>
                  ))}
                </select>
                <div className="sm:col-span-2 flex gap-2">
                  <input
                    id="demo-admin-note"
                    type="text"
                    maxLength={500}
                    value={adminDemoNote}
                    onChange={(e) => setAdminDemoNote(e.target.value)}
                    placeholder="Dictate or type an administrator remark..."
                    className="flex-1 px-3 py-2 text-xs bg-white border border-[#CBD5CF] rounded-lg"
                  />
                  <button
                    type="button"
                    disabled={adminSaving || !adminDemoTargetId || !adminDemoNote.trim()}
                    onClick={async () => {
                      if (!adminToken || !adminDemoTargetId || !adminDemoNote.trim()) return;
                      setAdminSaving(true);
                      setError(null);
                      try {
                        await api.updateAdminComplaint(adminToken, adminDemoTargetId, {
                          note: adminDemoNote.trim(),
                        });
                        setAdminDemoNote('');
                        await refreshAdminPane();
                      } catch (err) {
                        setError(
                          err instanceof Error ? err.message : 'Unable to save admin remark.'
                        );
                      } finally {
                        setAdminSaving(false);
                      }
                    }}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg disabled:opacity-50 whitespace-nowrap"
                  >
                    {adminSaving ? 'Saving...' : 'Post Remark'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
