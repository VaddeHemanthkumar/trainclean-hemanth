import { ArrowLeft, Download, Plus, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { VoiceToTextButton } from '../components/VoiceToTextButton';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import type { AdminOverview, CategoryConfig, PriorityLevel } from '../types/smartrail';

interface AdminAnalyticsPageProps {
  navigate: (path: string) => void;
}

export function AdminAnalyticsPage({ navigate }: AdminAnalyticsPageProps) {
  const { user, token, systemStatus } = useAuth();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [categories, setCategories] = useState<CategoryConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add Category form
  const [label, setLabel] = useState('');
  const [description, setDescription] = useState('');
  const [defaultPriority, setDefaultPriority] = useState<PriorityLevel>('MEDIUM');

  useEffect(() => {
    if (!token || user?.role !== 'ADMIN') {
      setLoading(false);
      return;
    }
    Promise.all([api.getAdminOverview(token), api.getCategories(token, true)])
      .then(([ov, cats]) => {
        setOverview(ov.overview);
        setCategories(cats.categories);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load analytics.'))
      .finally(() => setLoading(false));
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

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.createCategory(token, {
        label,
        description,
        defaultPriority,
      });
      setCategories((prev) => [...prev, res.category]);
      setLabel('');
      setDescription('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add category.');
    }
  };

  const handleToggleCategory = async (cat: CategoryConfig) => {
    try {
      const res = await api.updateCategory(token, cat.id, { enabled: !cat.enabled });
      setCategories((prev) => prev.map((c) => (c.id === cat.id ? res.category : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update category.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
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
            Analytics, Reports & Categories
          </h1>
          <p className="text-xs text-[#4A6057]">
            {systemStatus?.mode === 'demonstration'
              ? 'Charts reflect live submissions combined with labelled demonstration data.'
              : 'Computed from live DynamoDB records.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => api.downloadAdminCsv(token)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV Report</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {loading || !overview ? (
        <div className="text-sm text-[#5B7068]">Loading charts...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Daily Trend */}
            <div className="bg-white border border-[#DCE5DF] rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#172B24]">
                Daily Complaint Trend
              </h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={overview.dailyTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E6ECE8" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#4A6057' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Line
                      type="monotone"
                      dataKey="submitted"
                      name="Submitted"
                      stroke="#116B50"
                      strokeWidth={2}
                    />
                    <Line
                      type="monotone"
                      dataKey="resolved"
                      name="Resolved"
                      stroke="#F0B44C"
                      strokeWidth={2}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Coach-wise breakdown */}
            <div className="bg-white border border-[#DCE5DF] rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#172B24]">
                Complaints by Coach
              </h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview.byCoach}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E6ECE8" />
                    <XAxis dataKey="coach" tick={{ fontSize: 12, fill: '#172B24' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Complaints" fill="#116B50" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Staff Performance Table */}
          <div className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE5DF]">
              <h2 className="text-base font-semibold text-[#172B24]">
                Staff Resolution & Workload Performance
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#DCE5DF] bg-[#F7F9F7] text-xs font-semibold text-[#4A6057]">
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-4">Team Type</th>
                    <th className="py-3 px-4">Availability</th>
                    <th className="py-3 px-4 text-right">Active Load</th>
                    <th className="py-3 px-4 text-right">Assigned</th>
                    <th className="py-3 px-4 text-right">Resolved</th>
                    <th className="py-3 px-4 text-right">Avg Resolution Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6ECE8] text-sm">
                  {overview.staffPerformance.map((sp) => (
                    <tr key={sp.staffId}>
                      <td className="py-3 px-4 font-medium text-[#172B24]">{sp.name}</td>
                      <td className="py-3 px-4 text-xs font-mono text-[#4A6057]">{sp.staffType}</td>
                      <td className="py-3 px-4 text-xs font-mono text-[#116B50]">{sp.availability}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#4A6057]">
                        {sp.activeJobs}/{sp.maxJobs}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {sp.assigned}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#116B50]">
                        {sp.resolved}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#4A6057]">
                        {sp.avgMinutes !== null ? `${sp.avgMinutes} min` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Category Configuration */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <form
              onSubmit={handleAddCategory}
              className="lg:col-span-4 bg-white border border-[#DCE5DF] rounded-xl p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-[#172B24]">
                Add Complaint Category
              </h2>
              <div>
                <label htmlFor="cat-label" className="block text-xs font-medium text-[#172B24] mb-1">
                  Category Title
                </label>
                <input
                  id="cat-label"
                  type="text"
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Pest / Rodent Sighting"
                  className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="cat-desc" className="block text-xs font-medium text-[#172B24]">
                    Description
                  </label>
                  <VoiceToTextButton
                    currentValue={description}
                    onTranscript={setDescription}
                    roleContext="administrator cleanliness category description"
                    compact
                  />
                </div>
                <textarea
                  id="cat-desc"
                  rows={2}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cat-prio" className="block text-xs font-medium text-[#172B24] mb-1">
                  Default Priority Aid
                </label>
                <select
                  id="cat-prio"
                  value={defaultPriority}
                  onChange={(e) => setDefaultPriority(e.target.value as PriorityLevel)}
                  className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                >
                  <option value="HIGH">HIGH</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="LOW">LOW</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
              >
                <Plus className="w-4 h-4" />
                <span>Add Category</span>
              </button>
            </form>

            <div className="lg:col-span-8 bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#DCE5DF]">
                <h2 className="text-base font-semibold text-[#172B24]">
                  Manage Issue Categories
                </h2>
              </div>
              <div className="divide-y divide-[#E6ECE8]">
                {categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="space-y-0.5 max-w-lg">
                      <div className="text-sm font-semibold text-[#172B24]">
                        {cat.label}{' '}
                        <span className="text-xs font-mono text-[#5B7068]">
                          ({cat.defaultPriority})
                        </span>
                      </div>
                      <div className="text-xs text-[#4A6057]">{cat.description}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleCategory(cat)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
                        cat.enabled
                          ? 'text-[#116B50] bg-[#DDF3E9]/60 border-[#116B50]/30'
                          : 'text-[#647A71] bg-[#F7F9F7] border-[#CBD5CF]'
                      }`}
                    >
                      {cat.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
