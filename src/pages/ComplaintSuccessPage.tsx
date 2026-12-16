import { Check, CheckCircle2, Copy, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  formatDateTime,
  IssueCategoryLabel,
  PriorityIndicator,
  StatusIndicator,
} from '../components/StatusVisuals';
import { api } from '../services/api';
import type { Complaint } from '../types/smartrail';

interface ComplaintSuccessPageProps {
  reference: string;
  navigate: (path: string) => void;
}

export function ComplaintSuccessPage({
  reference,
  navigate,
}: ComplaintSuccessPageProps) {
  const [complaint, setComplaint] = useState<Complaint | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api
      .trackComplaint(reference)
      .then((res) => setComplaint(res.complaint))
      .catch(() => {
        // Fallback displays reference directly
      });
  }, [reference]);

  const copyReference = async () => {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="bg-white border border-[#DCE5DF] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-[#DDF3E9] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6 text-[#116B50]" />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-[#172B24]">
              Complaint Submitted Successfully
            </h1>
            <p className="text-sm text-[#4A6057]">
              Save your unique complaint reference number below to track progress at any time.
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-[#F7F9F7] border border-[#DCE5DF] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-[#5B7068]">
              Complaint Reference Number
            </div>
            <div className="text-2xl font-mono font-bold text-[#116B50] tracking-tight mt-1 tabular-nums">
              {reference}
            </div>
          </div>
          <button
            type="button"
            onClick={copyReference}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#172B24] bg-white border border-[#CBD5CF] hover:border-[#116B50] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-4 h-4 text-[#116B50]" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied' : 'Copy Reference'}</span>
          </button>
        </div>

        {complaint && (
          <dl className="grid grid-cols-2 gap-4 text-sm pt-2 border-t border-[#E6ECE8]">
            <div>
              <dt className="text-xs text-[#5B7068]">Train & Coach</dt>
              <dd className="font-mono font-medium text-[#172B24] mt-0.5">
                {complaint.trainNumber} · Coach {complaint.coach}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5B7068]">Issue Category</dt>
              <dd className="font-medium text-[#172B24] mt-0.5">
                <IssueCategoryLabel code={complaint.issueCategory} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5B7068]">Current Status</dt>
              <dd className="mt-1">
                <StatusIndicator status={complaint.status} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5B7068]">Workflow Priority</dt>
              <dd className="mt-1">
                <PriorityIndicator priority={complaint.priority} />
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-[#5B7068]">Submitted Timestamp</dt>
              <dd className="text-xs font-mono text-[#4A6057] mt-0.5 tabular-nums">
                {formatDateTime(complaint.createdAt)}
              </dd>
            </div>
          </dl>
        )}

        <div className="pt-4 border-t border-[#E6ECE8] flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => navigate(`/track/${encodeURIComponent(reference)}`)}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg transition-colors"
          >
            <Search className="w-4 h-4" />
            <span>Track Complaint</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/report')}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#172B24] bg-[#F7F9F7] hover:bg-[#E6ECE8] border border-[#CBD5CF] rounded-lg transition-colors"
          >
            <span>Report Another Issue</span>
          </button>
        </div>
      </div>
    </div>
  );
}
