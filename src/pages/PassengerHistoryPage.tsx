import { Bell, Check, ClipboardList, Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  formatDateTime,
  IssueCategoryLabel,
  PriorityIndicator,
  StatusIndicator,
} from '../components/StatusVisuals';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import type { Complaint } from '../types/smartrail';

interface PassengerHistoryPageProps {
  navigate: (path: string) => void;
}

export function PassengerHistoryPage({ navigate }: PassengerHistoryPageProps) {
  const { user, token, notifications, markNotificationRead } = useAuth();
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'RESOLVED'>('ALL');

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .getMyComplaints(token)
      .then((res) => setComplaints(res.complaints))
      .catch(() => setComplaints([]))
      .finally(() => setLoading(false));
  }, [token]);

  if (!user || !token) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <ClipboardList className="w-10 h-10 text-[#116B50] mx-auto" />
        <h1 className="text-2xl font-bold text-[#172B24]">Sign in to view complaint history</h1>
        <p className="text-sm text-[#4A6057]">
          Access your submitted complaints and real-time in-app cleaning updates.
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

  const filtered = complaints.filter((c) => {
    if (statusFilter === 'OPEN') return c.status !== 'RESOLVED';
    if (statusFilter === 'RESOLVED') return c.status === 'RESOLVED';
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#172B24]">
            My Complaint History
          </h1>
          <p className="text-sm text-[#4A6057] mt-1">
            Signed in as {user.name} ({user.email})
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/report')}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
        >
          <Plus className="w-4 h-4" />
          <span>New Complaint</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Complaint History List */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="inline-flex items-center gap-1 p-1 bg-[#E6ECE8] rounded-lg">
              {(['ALL', 'OPEN', 'RESOLVED'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    statusFilter === tab
                      ? 'bg-white text-[#172B24] shadow-sm'
                      : 'text-[#4A6057] hover:text-[#172B24]'
                  }`}
                >
                  {tab === 'ALL' ? 'All Reports' : tab === 'OPEN' ? 'In Progress / Open' : 'Resolved'}
                </button>
              ))}
            </div>
            <span className="text-xs text-[#5B7068] tabular-nums">
              {filtered.length} complaint{filtered.length === 1 ? '' : 's'}
            </span>
          </div>

          {loading ? (
            <div className="bg-white border border-[#DCE5DF] rounded-xl p-8 text-sm text-[#5B7068]">
              Loading your complaints...
            </div>
          ) : filtered.length === 0 ? (
            <div className="bg-white border border-[#DCE5DF] rounded-xl p-10 text-center space-y-3">
              <p className="text-sm font-medium text-[#172B24]">
                No complaints found in this view
              </p>
              <p className="text-xs text-[#5B7068]">
                Submit a cleanliness report while signed in to see it tracked here automatically.
              </p>
              <button
                type="button"
                onClick={() => navigate('/report')}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#116B50] rounded-lg"
              >
                Report a Problem
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((c) => (
                <div
                  key={c.id}
                  className="bg-white border border-[#DCE5DF] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-[#172B24] tabular-nums">
                        {c.complaintReference}
                      </span>
                      <StatusIndicator status={c.status} />
                      <PriorityIndicator priority={c.priority} />
                    </div>
                    <div className="text-sm font-medium text-[#172B24]">
                      <IssueCategoryLabel code={c.issueCategory} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#5B7068]">
                      <span className="font-mono">Train {c.trainNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">Coach {c.coach}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatDateTime(c.createdAt)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/track/${c.complaintReference}`)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#116B50] bg-[#DDF3E9] hover:bg-[#CBEBD9] rounded-lg whitespace-nowrap shrink-0"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>View Timeline</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Notifications Panel */}
        <aside className="lg:col-span-4 bg-white border border-[#DCE5DF] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#172B24]">
              <Bell className="w-4 h-4 text-[#116B50]" />
              <span>In-App Updates</span>
            </div>
            <span className="text-xs text-[#5B7068]">
              {notifications.filter((n) => !n.read).length} unread
            </span>
          </div>

          {notifications.length === 0 ? (
            <p className="text-xs text-[#5B7068] py-4">
              Notifications appear here when complaints are submitted, assigned, or resolved.
            </p>
          ) : (
            <ul className="divide-y divide-[#E6ECE8]">
              {notifications.map((n) => (
                <li key={n.id} className="py-3 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(`/track/${n.complaintReference}`)}
                      className={`text-left text-xs leading-relaxed ${
                        n.read ? 'text-[#5B7068]' : 'text-[#172B24] font-medium'
                      }`}
                    >
                      {n.message}
                    </button>
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => markNotificationRead(n.id)}
                        title="Mark as read"
                        className="p-1 text-[#116B50] hover:bg-[#DDF3E9] rounded shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-[#7B8E86] tabular-nums">
                    {formatDateTime(n.createdAt)}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="pt-3 border-t border-[#E6ECE8] text-[11px] text-[#647A71]">
            In-app notifications are active. Email and SMS channels are architected for AWS SNS /
            SES integration when configured with authorized providers.
          </div>
        </aside>
      </div>
    </div>
  );
}
