import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Search,
  Star,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  EvidencePhotoFrame,
  formatDateTime,
  IssueCategoryLabel,
  PriorityIndicator,
  StatusIndicator,
  TrainStatusCard,
} from '../components/StatusVisuals';
import { VoiceToTextButton } from '../components/VoiceToTextButton';
import { useAuth } from '../context/AuthContext';
import { useRealtimeSocket } from '../hooks/useRealtimeSocket';
import { api, resolveEvidencePhotoUrl } from '../services/api';
import {
  getStatusLabel,
  type Assignment,
  type AssignmentHistory,
  type Complaint,
  type ComplaintStatus,
  type ComplaintUpdate,
  type TrainRunningStatus,
} from '../types/smartrail';

interface TrackComplaintPageProps {
  initialReference?: string;
  navigate: (path: string) => void;
}

const PROGRESS_MILESTONES: Array<{ status: ComplaintStatus; label: string }> = [
  { status: 'SUBMITTED', label: 'Request Submitted' },
  { status: 'SEARCHING_FOR_STAFF', label: 'Searching Onboard & Station Teams' },
  { status: 'OFFERED_TO_STAFF', label: 'Offer Sent to Cleaning Staff' },
  { status: 'ASSIGNED', label: 'Staff Assigned' },
  { status: 'STAFF_PREPARING', label: 'Staff Preparing' },
  { status: 'STAFF_APPROACHING', label: 'Staff Approaching Coach' },
  { status: 'CLEANING_IN_PROGRESS', label: 'Cleaning in Progress' },
  { status: 'COMPLETION_SUBMITTED', label: 'Completion Submitted' },
  { status: 'RESOLVED', label: 'Resolved & Confirmed' },
];

const MILESTONE_INDEX: Partial<Record<ComplaintStatus, number>> = {
  SUBMITTED: 0,
  SEARCHING_FOR_STAFF: 1,
  OFFERED_TO_STAFF: 2,
  ASSIGNED: 3,
  STAFF_PREPARING: 4,
  STAFF_APPROACHING: 5,
  CLEANING_IN_PROGRESS: 6,
  COMPLETION_SUBMITTED: 7,
  RESOLVED: 8,
};

export function TrackComplaintPage({
  initialReference,
  navigate,
}: TrackComplaintPageProps) {
  const { systemStatus } = useAuth();
  const [query, setQuery] = useState(initialReference || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [complaint, setComplaint] = useState<Complaint | null>(null);
  const [updates, setUpdates] = useState<ComplaintUpdate[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [history, setHistory] = useState<AssignmentHistory[]>([]);
  const [trainStatus, setTrainStatus] = useState<TrainRunningStatus | null>(null);

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const performSearch = useCallback(async (refToSearch: string) => {
    const clean = refToSearch.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.trackComplaint(clean);
      setComplaint(res.complaint);
      setUpdates(res.updates);
      setAssignments(res.assignments);
      setHistory(res.assignmentHistory);
      setTrainStatus(res.trainStatus);
    } catch (err) {
      setComplaint(null);
      setUpdates([]);
      setAssignments([]);
      setHistory([]);
      setTrainStatus(null);
      setError(err instanceof Error ? err.message : 'Unable to find complaint.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialReference) {
      setQuery(initialReference);
      performSearch(initialReference);
    }
  }, [initialReference, performSearch]);

  // Live WebSocket updates for the currently tracked complaint
  useRealtimeSocket((evt) => {
    if (!complaint) return;
    if (evt.complaintId && evt.complaintId === complaint.id) {
      performSearch(complaint.complaintReference);
    }
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim().toUpperCase();
    if (!clean) return;
    navigate(`/track/${encodeURIComponent(clean)}`);
  };

  const handleConfirmResolved = async () => {
    if (!complaint) return;
    setActionBusy(true);
    setError(null);
    try {
      await api.confirmResolved(complaint.complaintReference);
      await performSearch(complaint.complaintReference);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm resolution.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!complaint) return;
    setActionBusy(true);
    setError(null);
    try {
      await api.cancelComplaint(complaint.complaintReference);
      await performSearch(complaint.complaintReference);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel request.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!complaint) return;
    setActionBusy(true);
    setError(null);
    try {
      const res = await api.submitFeedback(complaint.complaintReference, rating, comment);
      setComplaint(res.complaint);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save feedback.');
    } finally {
      setActionBusy(false);
    }
  };

  const activeIdx = complaint ? MILESTONE_INDEX[complaint.status] ?? -1 : -1;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#172B24]">
          Live Request & Train Tracking
        </h1>
        <p className="text-sm text-[#4A6057]">
          Track live staff assignment, train running status, and next-station context using your{' '}
          <span className="font-mono text-[#172B24]">SRC-...</span> reference number.
        </p>
      </div>

      <div className="bg-white border border-[#DCE5DF] rounded-xl p-5 sm:p-6 space-y-4">
        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#647A71] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value.toUpperCase())}
              placeholder="Enter reference number (SRC-YYYYMMDD-XXXXX)"
              aria-label="Complaint reference number"
              className="w-full pl-10 pr-4 py-2.5 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#116B50] hover:bg-[#0B3D2E] rounded-lg whitespace-nowrap shrink-0"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Track Live Status</span>
          </button>
        </form>

        {systemStatus?.mode === 'demonstration' && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#4A6057]">
            <span>Sample Demo References:</span>
            {[
              { ref: 'SRC-20261216-10421', label: 'Cleaning in Progress' },
              { ref: 'SRC-20261216-10894', label: 'Resolved' },
              { ref: 'SRC-20261216-11203', label: 'Assigned' },
              { ref: 'SRC-20261216-11567', label: 'Unassigned' },
            ].map((sample) => (
              <button
                key={sample.ref}
                type="button"
                onClick={() => navigate(`/track/${sample.ref}`)}
                className="px-2.5 py-1 rounded bg-[#F7F9F7] hover:bg-[#DDF3E9] border border-[#DCE5DF] font-mono text-[#116B50]"
              >
                {sample.ref} ({sample.label})
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3.5 text-sm text-[#B91C1C] flex items-center gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {complaint && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Live Status Timeline + Audit History */}
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white border border-[#DCE5DF] rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E6ECE8]">
                <div>
                  <div className="text-xs text-[#5B7068]">Complaint Reference</div>
                  <div className="text-xl font-mono font-bold text-[#172B24] tabular-nums">
                    {complaint.complaintReference}
                  </div>
                </div>
                <StatusIndicator status={complaint.status} />
              </div>

              {(complaint.status === 'UNASSIGNED' ||
                complaint.status === 'ESCALATED' ||
                complaint.status === 'CANCELLED') && (
                <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#991B1B] flex items-start gap-2.5">
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">{getStatusLabel(complaint.status)}</div>
                    <p className="mt-1">
                      {complaint.status === 'CANCELLED'
                        ? 'This request was cancelled and is no longer active.'
                        : 'No onboard or next-station cleaning team was able to claim this request automatically. The operations administrator has been alerted for manual dispatch.'}
                    </p>
                  </div>
                </div>
              )}

              {/* 9-Milestone Progress Stepper */}
              <ol className="space-y-4">
                {PROGRESS_MILESTONES.map((stage, idx) => {
                  const completed = activeIdx >= idx;
                  const stageUpdates = updates.filter((u) => u.status === stage.status);
                  const latest = stageUpdates[stageUpdates.length - 1];
                  return (
                    <li key={stage.status} className="flex items-start gap-3.5">
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 border ${
                          completed
                            ? 'bg-[#116B50] border-[#116B50] text-white'
                            : 'bg-[#F7F9F7] border-[#CBD5CF] text-[#7B8E86]'
                        }`}
                      >
                        {completed ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`text-sm font-semibold ${
                              completed ? 'text-[#172B24]' : 'text-[#647A71]'
                            }`}
                          >
                            {stage.label}
                          </span>
                          {latest && (
                            <span className="text-[11px] font-mono text-[#5B7068] tabular-nums">
                              {formatDateTime(latest.createdAt)}
                            </span>
                          )}
                        </div>
                        {latest && (
                          <p className="text-xs text-[#394D45] mt-0.5 leading-relaxed">
                            {latest.message}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>

              {/* Passenger Confirmation / Cancel Controls */}
              <div className="pt-4 border-t border-[#E6ECE8] flex flex-wrap gap-3">
                {complaint.status === 'COMPLETION_SUBMITTED' && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={handleConfirmResolved}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#116B50] hover:bg-[#0B3D2E] rounded-lg"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Confirm Cleanliness & Mark Resolved</span>
                  </button>
                )}

                {complaint.status !== 'CLEANING_IN_PROGRESS' &&
                  complaint.status !== 'COMPLETION_SUBMITTED' &&
                  complaint.status !== 'RESOLVED' &&
                  complaint.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={handleCancel}
                      className="px-4 py-2 text-xs font-medium text-[#DC4545] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] rounded-lg"
                    >
                      Cancel Request
                    </button>
                  )}
              </div>

              {(complaint.status === 'RESOLVED' ||
                complaint.status === 'COMPLETION_SUBMITTED') &&
                !complaint.feedbackRating && (
                  <form
                    onSubmit={handleFeedbackSubmit}
                    className="pt-5 border-t border-[#E6ECE8] space-y-3"
                  >
                    <div className="text-sm font-semibold text-[#172B24]">
                      Rate Cleaning Service
                    </div>
                    <div className="flex items-center gap-2">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          className={`p-2 rounded-lg border ${
                            rating >= star
                              ? 'bg-[#FEF6E6] border-[#F0B44C] text-[#B45309]'
                              : 'bg-[#F7F9F7] border-[#DCE5DF] text-[#7B8E86]'
                          }`}
                        >
                          <Star className="w-4 h-4 fill-current" />
                        </button>
                      ))}
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label htmlFor="track-feedback-comment" className="text-xs font-medium text-[#172B24]">
                          Feedback Description <span className="text-[#647A71] font-normal">(Optional)</span>
                        </label>
                        <VoiceToTextButton
                          currentValue={comment}
                          onTranscript={setComment}
                          roleContext="passenger cleanliness feedback"
                          maxLength={400}
                          compact
                        />
                      </div>
                      <textarea
                        id="track-feedback-comment"
                        rows={2}
                        maxLength={400}
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="Optional passenger feedback..."
                        className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={actionBusy}
                      className="px-4 py-2 text-xs font-semibold text-white bg-[#116B50] rounded-lg"
                    >
                      Submit Feedback
                    </button>
                  </form>
                )}
            </div>

            {/* Assignment Audit History */}
            <div className="bg-white border border-[#DCE5DF] rounded-xl p-6 space-y-4">
              <h2 className="text-base font-semibold text-[#172B24]">
                Assignment & Offer Audit Log
              </h2>
              {history.length === 0 ? (
                <p className="text-xs text-[#5B7068]">No assignment events logged yet.</p>
              ) : (
                <ul className="space-y-3 divide-y divide-[#E6ECE8] text-xs">
                  {history.map((h) => (
                    <li key={h.id} className="pt-3 first:pt-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#172B24]">
                          {h.eventType}
                          {h.staffName ? ` · ${h.staffName}` : ''}
                        </span>
                        <span className="font-mono text-[#5B7068] tabular-nums">
                          {formatDateTime(h.timestamp)}
                        </span>
                      </div>
                      {h.remarks && <p className="text-[#4A6057]">{h.remarks}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Right: Train Tracking + Assignment Summary + Photos */}
          <div className="lg:col-span-5 space-y-6">
            {trainStatus && <TrainStatusCard trainStatus={trainStatus} />}

            <div className="bg-white border border-[#DCE5DF] rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#172B24]">
                  Request & Staff Summary
                </h2>
                <PriorityIndicator
                  priority={complaint.priority}
                  overridden={complaint.priorityOverridden}
                />
              </div>

              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-[#5B7068]">Coach & Seat</dt>
                  <dd className="font-mono font-semibold text-[#172B24] mt-0.5">
                    {complaint.coach}
                    {complaint.seatNumber ? ` · ${complaint.seatNumber}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#5B7068]">Issue</dt>
                  <dd className="font-medium text-[#172B24] mt-0.5">
                    <IssueCategoryLabel code={complaint.issueCategory} />
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-[#5B7068]">Assigned Personnel</dt>
                  <dd className="text-[#172B24] mt-0.5 flex items-center gap-1.5 font-medium">
                    <UserCheck className="w-4 h-4 text-[#116B50]" />
                    <span>
                      {complaint.assignedStaffName
                        ? `${complaint.assignedStaffName} (${complaint.assignmentType?.replace(/_/g, ' ') || 'Assigned'})`
                        : assignments.some((a) => a.offerStatus === 'PENDING')
                          ? 'Awaiting staff acceptance...'
                          : 'Not yet assigned'}
                    </span>
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-[#5B7068]">Description</dt>
                  <dd className="text-[#394D45] mt-1 leading-relaxed">{complaint.description}</dd>
                </div>
                {complaint.resolutionNote && (
                  <div className="col-span-2 pt-3 border-t border-[#E6ECE8]">
                    <dt className="text-xs font-medium text-[#116B50]">Staff Remarks</dt>
                    <dd className="text-[#172B24] mt-1">{complaint.resolutionNote}</dd>
                  </div>
                )}
              </dl>

              {complaint.photoKey && (
                <div>
                  <div className="text-xs text-[#5B7068] mb-2">Passenger Evidence Photo</div>
                  <EvidencePhotoFrame
                    src={resolveEvidencePhotoUrl(complaint.photoKey)}
                    alt="Passenger reported evidence"
                    className="h-44 w-full"
                  />
                </div>
              )}

              {complaint.completionPhotoKey && (
                <div>
                  <div className="text-xs text-[#116B50] font-medium mb-2">
                    Staff Completion Photo
                  </div>
                  <EvidencePhotoFrame
                    src={resolveEvidencePhotoUrl(complaint.completionPhotoKey)}
                    alt="Staff completion evidence"
                    className="h-44 w-full"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
