import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Footprints,
  Loader2,
  ShieldAlert,
  Upload,
  Wrench,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import {
  EvidencePhotoFrame,
  formatDateTime,
  IssueCategoryLabel,
  PriorityIndicator,
  StatusIndicator,
} from '../components/StatusVisuals';
import { VoiceToTextButton } from '../components/VoiceToTextButton';
import { useAuth } from '../context/AuthContext';
import { useRealtimeSocket } from '../hooks/useRealtimeSocket';
import { api, resolveEvidencePhotoUrl } from '../services/api';
import type {
  AssignmentHistory,
  Complaint,
  ComplaintStatus,
  ComplaintUpdate,
} from '../types/smartrail';

interface StaffComplaintDetailPageProps {
  complaintId: string;
  navigate: (path: string) => void;
}

export function StaffComplaintDetailPage({
  complaintId,
  navigate,
}: StaffComplaintDetailPageProps) {
  const { user, token } = useAuth();
  const [complaint, setComplaint] = useState<Complaint | null>(null);
  const [updates, setUpdates] = useState<ComplaintUpdate[]>([]);
  const [history, setHistory] = useState<AssignmentHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [completionPhotoKey, setCompletionPhotoKey] = useState<string | undefined>(undefined);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [updating, setUpdating] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!token || !user || (user.role !== 'STAFF' && user.role !== 'ADMIN')) {
      setLoading(false);
      return;
    }
    try {
      const res = await api.getStaffComplaintDetail(token, complaintId);
      setComplaint(res.complaint);
      setUpdates(res.updates);
      setHistory(res.assignmentHistory);
      if (res.complaint.resolutionNote) setNote(res.complaint.resolutionNote);
      if (res.complaint.completionPhotoKey) {
        setCompletionPhotoKey(res.complaint.completionPhotoKey);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load details.');
    } finally {
      setLoading(false);
    }
  }, [token, user, complaintId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useRealtimeSocket(
    (evt) => {
      if (evt.complaintId === complaintId) loadDetail();
    },
    token
  );

  if (!user || !token || (user.role !== 'STAFF' && user.role !== 'ADMIN')) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <ShieldAlert className="w-10 h-10 text-[#116B50] mx-auto" />
        <h1 className="text-2xl font-bold text-[#172B24]">Staff Access Required</h1>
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

  const handleUploadCompletionPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploadingPhoto(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image.'));
        reader.readAsDataURL(file);
      });
      const res = await api.uploadPhoto(dataUrl, file.type);
      setCompletionPhotoKey(res.photoKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Completion photo upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleStatusChange = async (nextStatus: ComplaintStatus) => {
    if (!complaint) return;
    setError(null);
    setUpdating(true);
    try {
      const res = await api.updateStaffComplaintStatus(token, complaint.id, {
        status: nextStatus,
        note,
        completionPhotoKey,
      });
      setComplaint(res.complaint);
      setUpdates(res.updates);
      setHistory(res.assignmentHistory);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setUpdating(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-12 text-sm text-[#5B7068]">
        Loading job details...
      </div>
    );
  }

  if (!complaint) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <p className="text-sm text-[#DC4545]">{error || 'Complaint not found.'}</p>
        <button
          type="button"
          onClick={() => navigate('/staff')}
          className="px-4 py-2 text-xs font-semibold bg-[#116B50] text-white rounded-lg"
        >
          Back to Staff Desk
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <button
        type="button"
        onClick={() => navigate('/staff')}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A6057] hover:text-[#116B50]"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Staff Desk</span>
      </button>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-[#5B7068]">Request Reference</div>
          <h1 className="text-2xl font-mono font-bold text-[#172B24] tabular-nums">
            {complaint.complaintReference}
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <PriorityIndicator
            priority={complaint.priority}
            overridden={complaint.priorityOverridden}
          />
          <StatusIndicator status={complaint.status} />
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Details + Photos + Audit */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-[#DCE5DF] rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#172B24]">
              Coach & Problem Details (Ticket PII Redacted)
            </h2>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-[#5B7068]">Train</dt>
                <dd className="font-mono font-medium text-[#172B24] mt-0.5">
                  {complaint.trainNumber} · {complaint.trainName}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#5B7068]">Coach & Seat</dt>
                <dd className="font-mono font-medium text-[#172B24] mt-0.5">
                  {complaint.coach}
                  {complaint.seatNumber ? ` · Seat ${complaint.seatNumber}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#5B7068]">Current Station</dt>
                <dd className="text-[#172B24] mt-0.5">
                  {complaint.currentStation || 'Unavailable'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#5B7068]">Next Station</dt>
                <dd className="text-[#116B50] font-medium mt-0.5">
                  {complaint.nextStation || '—'}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-[#5B7068]">Issue Category</dt>
                <dd className="font-medium text-[#172B24] mt-0.5">
                  <IssueCategoryLabel code={complaint.issueCategory} />
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-[#5B7068]">Passenger Description</dt>
                <dd className="text-[#394D45] mt-1 leading-relaxed">{complaint.description}</dd>
              </div>
            </dl>

            <div className="pt-2">
              <div className="text-xs text-[#5B7068] mb-2">Passenger Evidence Photograph</div>
              <EvidencePhotoFrame
                src={resolveEvidencePhotoUrl(complaint.photoKey)}
                alt={`Evidence for ${complaint.complaintReference}`}
                className="h-56 w-full"
              />
            </div>
          </div>

          <div className="bg-white border border-[#DCE5DF] rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#172B24]">
              Status Timeline & Assignment Audit
            </h2>
            <ul className="space-y-3 divide-y divide-[#E6ECE8]">
              {updates.map((u) => (
                <li key={u.id} className="pt-3 first:pt-0 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#172B24]">
                      {u.updatedBy} ({u.updatedByRole})
                    </span>
                    <span className="font-mono text-[#5B7068] tabular-nums">
                      {formatDateTime(u.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-[#394D45]">{u.message}</p>
                </li>
              ))}
            </ul>
            {history.length > 0 && (
              <div className="pt-3 border-t border-[#E6ECE8] text-xs text-[#5B7068]">
                {history.length} assignment event{history.length === 1 ? '' : 's'} logged.
              </div>
            )}
          </div>
        </div>

        {/* Right: Step-by-Step Job Execution Controls */}
        <div className="lg:col-span-5 bg-white border border-[#DCE5DF] rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#172B24]">
              Job Execution Workflow
            </h2>
            <p className="text-xs text-[#5B7068] mt-1">
              Progress through Preparing, Approaching, Cleaning, and Completion Submission. Staff
              cannot skip directly to Resolved.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="staff-resolution-note"
                className="block text-xs font-medium text-[#172B24]"
              >
                Cleaning Remarks (Required for Completion Submission)
              </label>
              <VoiceToTextButton
                currentValue={note}
                onTranscript={setNote}
                roleContext="cleaning staff resolution remarks"
                maxLength={500}
                disabled={updating}
                compact
              />
            </div>
            <textarea
              id="staff-resolution-note"
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Unclogged toilet drain, scrubbed floor, and restocked supplies."
              className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
            />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-[#172B24]">
              Completion Photograph <span className="text-[#647A71]">(Optional)</span>
            </div>
            <label className="cursor-pointer rounded-lg border border-dashed border-[#9DB3A8] bg-[#F7F9F7] hover:bg-[#DDF3E9]/40 px-4 py-3 flex items-center gap-2.5 text-xs">
              <Upload className="w-4 h-4 text-[#116B50]" />
              <span>
                {uploadingPhoto
                  ? 'Uploading photo...'
                  : completionPhotoKey
                    ? `Uploaded (${completionPhotoKey})`
                    : 'Attach after-cleaning photo'}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleUploadCompletionPhoto}
                className="sr-only"
              />
            </label>
          </div>

          <div className="space-y-2.5 pt-2">
            {complaint.status === 'ASSIGNED' && (
              <button
                type="button"
                disabled={updating}
                onClick={() => handleStatusChange('STAFF_PREPARING')}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-[#172B24] bg-[#DDF3E9] hover:bg-[#CBEBD9] rounded-lg"
              >
                <ClipboardCheck className="w-4 h-4 text-[#116B50]" />
                <span>1. Mark Preparing</span>
              </button>
            )}

            {(complaint.status === 'ASSIGNED' || complaint.status === 'STAFF_PREPARING') && (
              <button
                type="button"
                disabled={updating}
                onClick={() => handleStatusChange('STAFF_APPROACHING')}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-[#172B24] bg-[#DDF3E9] hover:bg-[#CBEBD9] rounded-lg"
              >
                <Footprints className="w-4 h-4 text-[#116B50]" />
                <span>2. Mark Approaching Coach</span>
              </button>
            )}

            {(complaint.status === 'ASSIGNED' ||
              complaint.status === 'STAFF_PREPARING' ||
              complaint.status === 'STAFF_APPROACHING') && (
              <button
                type="button"
                disabled={updating}
                onClick={() => handleStatusChange('CLEANING_IN_PROGRESS')}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-[#116B50] hover:bg-[#0B3D2E] rounded-lg"
              >
                <Wrench className="w-4 h-4" />
                <span>3. Start Cleaning</span>
              </button>
            )}

            {complaint.status === 'CLEANING_IN_PROGRESS' && (
              <button
                type="button"
                disabled={updating || uploadingPhoto}
                onClick={() => handleStatusChange('COMPLETION_SUBMITTED')}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#116B50] hover:bg-[#0B3D2E] rounded-lg"
              >
                {updating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>4. Submit Completion</span>
              </button>
            )}

            {complaint.status === 'COMPLETION_SUBMITTED' && (
              <div className="rounded-lg bg-[#ECF8F2] border border-[#116B50]/30 p-3 text-xs text-[#0B3D2E]">
                Completion submitted. Awaiting passenger or administrator verification to finalize
                as Resolved.
              </div>
            )}

            {complaint.status === 'RESOLVED' && (
              <div className="rounded-lg bg-[#DDF3E9] p-3 text-xs font-semibold text-[#116B50]">
                Request marked Resolved.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
