import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  Plus,
  Settings,
  ShieldAlert,
  TrainFront,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import type {
  OperationalConfig,
  Station,
  SystemStatus,
  Train,
  TrainProviderKind,
  TrainRoute,
} from '../types/smartrail';

interface AdminNetworkPageProps {
  navigate: (path: string) => void;
}

export function AdminNetworkPage({ navigate }: AdminNetworkPageProps) {
  const { user, token } = useAuth();
  const [trains, setTrains] = useState<Train[]>([]);
  const [routes, setRoutes] = useState<TrainRoute[]>([]);
  const [stations, setStations] = useState<Station[]>([]);
  const [config, setConfig] = useState<OperationalConfig | null>(null);
  const [providerStatus, setProviderStatus] = useState<SystemStatus['providerStatus'] | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add Station form
  const [stationCode, setStationCode] = useState('');
  const [stationName, setStationName] = useState('');
  const [stationTeamAvailable, setStationTeamAvailable] = useState(true);
  const [eligibleHalt, setEligibleHalt] = useState(true);

  // Add Train form
  const [trainNumber, setTrainNumber] = useState('');
  const [trainName, setTrainName] = useState('');

  const loadNetwork = async () => {
    if (!token) return;
    try {
      const res = await api.getAdminNetwork(token);
      setTrains(res.trains);
      setRoutes(res.routes);
      setStations(res.stations);
      setConfig(res.config);
      setProviderStatus(res.providerStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load railway network configuration.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token && user?.role === 'ADMIN') {
      loadNetwork();
    } else {
      setLoading(false);
    }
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

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSavingConfig(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.updateAdminConfig(token, config);
      setConfig(res.config);
      setNotice('Operational assignment & train provider configuration saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save operational configuration.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleToggleStation = async (
    st: Station,
    field: 'stationTeamAvailability' | 'eligibleForCleaningHalt'
  ) => {
    setError(null);
    try {
      const res = await api.updateAdminStation(token, st.stationCode, {
        [field]: !st[field],
      });
      setStations((prev) =>
        prev.map((item) => (item.stationCode === st.stationCode ? res.station : item))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update station.');
    }
  };

  const handleCreateStation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.createAdminStation(token, {
        stationCode,
        stationName,
        stationTeamAvailability: stationTeamAvailable,
        eligibleForCleaningHalt: eligibleHalt,
      });
      setStations((prev) => [...prev.filter((s) => s.stationCode !== res.station.stationCode), res.station]);
      setStationCode('');
      setStationName('');
      setNotice(`Station ${res.station.stationCode} saved.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save station.');
    }
  };

  const handleCreateTrain = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.createAdminTrain(token, {
        trainNumber,
        trainName,
      });
      setTrains((prev) => [...prev.filter((t) => t.trainNumber !== res.train.trainNumber), res.train]);
      setTrainNumber('');
      setTrainName('');
      setNotice(`Train ${res.train.trainNumber} registered.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save train.');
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
          Trains, Stations & Hybrid Assignment Rules
        </h1>
        <p className="text-sm text-[#4A6057]">
          Manage train routes, station-based cleaning halt eligibility, sequential offer timeouts,
          and external train-tracking adapter configuration.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-[#116B50]/30 bg-[#DDF3E9]/60 p-3 text-sm text-[#0B3D2E] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#116B50]" />
          <span>{notice}</span>
        </div>
      )}

      {loading || !config ? (
        <div className="text-sm text-[#5B7068]">Loading railway network configuration...</div>
      ) : (
        <>
          {/* Operational Rules & Train Data Provider Configuration */}
          <form
            onSubmit={handleSaveConfig}
            className="bg-white border border-[#DCE5DF] rounded-xl p-6 space-y-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6ECE8] pb-4">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-[#116B50]" />
                <h2 className="text-base font-semibold text-[#172B24]">
                  Operational Rules & Train Provider Adapter
                </h2>
              </div>
              {providerStatus && (
                <span className="text-xs font-mono text-[#4A6057]">
                  NTES Env: {providerStatus.ntesConfigured ? 'Configured' : 'Not Configured'} ·
                  Third-Party Env:{' '}
                  {providerStatus.thirdPartyConfigured ? 'Configured' : 'Not Configured'}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div>
                <label
                  htmlFor="cfg-timeout"
                  className="block text-xs font-medium text-[#172B24] mb-1"
                >
                  Offer Timeout Window (seconds)
                </label>
                <input
                  id="cfg-timeout"
                  type="number"
                  min={5}
                  max={300}
                  value={config.offerTimeoutSeconds}
                  onChange={(e) =>
                    setConfig({ ...config, offerTimeoutSeconds: Number(e.target.value) || 30 })
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
              </div>

              <div>
                <label
                  htmlFor="cfg-maxjobs"
                  className="block text-xs font-medium text-[#172B24] mb-1"
                >
                  Default Max Active Jobs / Staff
                </label>
                <input
                  id="cfg-maxjobs"
                  type="number"
                  min={1}
                  max={10}
                  value={config.maximumActiveJobsDefault}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      maximumActiveJobsDefault: Number(e.target.value) || 3,
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
              </div>

              <div>
                <label
                  htmlFor="cfg-provider"
                  className="block text-xs font-medium text-[#172B24] mb-1"
                >
                  Active Train Status Provider
                </label>
                <select
                  id="cfg-provider"
                  value={config.activeTrainProvider}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      activeTrainProvider: e.target.value as TrainProviderKind,
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                >
                  <option value="DEMONSTRATION">Demonstration Provider</option>
                  <option value="NTES_OFFICIAL">Official NTES Adapter (requires credentials)</option>
                  <option value="THIRD_PARTY">Approved Third-Party Rail API</option>
                </select>
              </div>

              <div className="space-y-2.5 pt-1 text-xs">
                <label className="flex items-center gap-2 cursor-pointer text-[#172B24]">
                  <input
                    type="checkbox"
                    checked={config.prioritizeSameCoach}
                    onChange={(e) =>
                      setConfig({ ...config, prioritizeSameCoach: e.target.checked })
                    }
                    className="accent-[#116B50]"
                  />
                  <span>Prioritize same-coach onboard staff</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-[#172B24]">
                  <input
                    type="checkbox"
                    checked={config.enableStationFallback}
                    onChange={(e) =>
                      setConfig({ ...config, enableStationFallback: e.target.checked })
                    }
                    className="accent-[#116B50]"
                  />
                  <span>Enable next-station fallback teams</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-[#172B24]">
                  <input
                    type="checkbox"
                    checked={config.autoEscalateOnNoStaff}
                    onChange={(e) =>
                      setConfig({ ...config, autoEscalateOnNoStaff: e.target.checked })
                    }
                    className="accent-[#116B50]"
                  />
                  <span>Escalate to Admin when unassigned</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingConfig}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
              >
                {savingConfig ? 'Saving...' : 'Save Operational Configuration'}
              </button>
            </div>
          </form>

          {/* Stations & Cleaning Halt Availability */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <form
              onSubmit={handleCreateStation}
              className="lg:col-span-4 bg-white border border-[#DCE5DF] rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#116B50]" />
                <h2 className="text-base font-semibold text-[#172B24]">Register Station Node</h2>
              </div>
              <div>
                <label htmlFor="stn-code" className="block text-xs font-medium text-[#172B24] mb-1">
                  Station Code
                </label>
                <input
                  id="stn-code"
                  type="text"
                  required
                  value={stationCode}
                  onChange={(e) => setStationCode(e.target.value.toUpperCase())}
                  placeholder="e.g. AGC"
                  className="w-full px-3 py-2 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="stn-name" className="block text-xs font-medium text-[#172B24] mb-1">
                  Station Name
                </label>
                <input
                  id="stn-name"
                  type="text"
                  required
                  value={stationName}
                  onChange={(e) => setStationName(e.target.value)}
                  placeholder="e.g. Agra Cantt"
                  className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-[#172B24] cursor-pointer">
                <input
                  type="checkbox"
                  checked={stationTeamAvailable}
                  onChange={(e) => setStationTeamAvailable(e.target.checked)}
                  className="accent-[#116B50]"
                />
                <span>Station cleaning team available</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-[#172B24] cursor-pointer">
                <input
                  type="checkbox"
                  checked={eligibleHalt}
                  onChange={(e) => setEligibleHalt(e.target.checked)}
                  className="accent-[#116B50]"
                />
                <span>Eligible for cleaning halt fallback</span>
              </label>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
              >
                <Plus className="w-4 h-4" />
                <span>Save Station</span>
              </button>
            </form>

            <div className="lg:col-span-8 bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#DCE5DF]">
                <h2 className="text-base font-semibold text-[#172B24]">
                  Stations & Cleaning Halt Eligibility
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE5DF] bg-[#F7F9F7] text-xs font-semibold text-[#4A6057]">
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4">Station Name</th>
                      <th className="py-3 px-4">Station Team</th>
                      <th className="py-3 px-4">Cleaning Halt Eligible</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6ECE8] text-xs">
                    {stations.map((st) => (
                      <tr key={st.stationCode}>
                        <td className="py-3 px-4 font-mono font-bold text-[#172B24]">
                          {st.stationCode}
                        </td>
                        <td className="py-3 px-4 text-[#172B24]">{st.stationName}</td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => handleToggleStation(st, 'stationTeamAvailability')}
                            className={`px-2.5 py-1 rounded border font-medium ${
                              st.stationTeamAvailability
                                ? 'text-[#116B50] bg-[#DDF3E9]/60 border-[#116B50]/30'
                                : 'text-[#647A71] bg-[#F7F9F7] border-[#CBD5CF]'
                            }`}
                          >
                            {st.stationTeamAvailability ? 'Team Active' : 'No Team'}
                          </button>
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => handleToggleStation(st, 'eligibleForCleaningHalt')}
                            className={`px-2.5 py-1 rounded border font-medium ${
                              st.eligibleForCleaningHalt
                                ? 'text-[#116B50] bg-[#DDF3E9]/60 border-[#116B50]/30'
                                : 'text-[#647A71] bg-[#F7F9F7] border-[#CBD5CF]'
                            }`}
                          >
                            {st.eligibleForCleaningHalt ? 'Eligible Halt' : 'Skip Halt'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Registered Trains & Routes */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <form
              onSubmit={handleCreateTrain}
              className="lg:col-span-4 bg-white border border-[#DCE5DF] rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center gap-2">
                <TrainFront className="w-4 h-4 text-[#116B50]" />
                <h2 className="text-base font-semibold text-[#172B24]">Register Train</h2>
              </div>
              <div>
                <label htmlFor="trn-num" className="block text-xs font-medium text-[#172B24] mb-1">
                  Train Number (4–5 digits)
                </label>
                <input
                  id="trn-num"
                  type="text"
                  required
                  value={trainNumber}
                  onChange={(e) => setTrainNumber(e.target.value.replace(/\D/g, '').slice(0, 5))}
                  placeholder="e.g. 12002"
                  className="w-full px-3 py-2 text-sm font-mono bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="trn-name" className="block text-xs font-medium text-[#172B24] mb-1">
                  Train Name
                </label>
                <input
                  id="trn-name"
                  type="text"
                  required
                  value={trainName}
                  onChange={(e) => setTrainName(e.target.value)}
                  placeholder="e.g. Bhopal Shatabdi Express"
                  className="w-full px-3 py-2 text-sm bg-[#F7F9F7] border border-[#CBD5CF] rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#116B50] hover:bg-[#0C4F3B] rounded-lg"
              >
                <Plus className="w-4 h-4" />
                <span>Add Train</span>
              </button>
            </form>

            <div className="lg:col-span-8 bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#DCE5DF]">
                <h2 className="text-base font-semibold text-[#172B24]">
                  Configured Trains & Scheduled Route Corridors
                </h2>
              </div>
              <div className="divide-y divide-[#E6ECE8]">
                {trains.map((t) => {
                  const route = routes.find((r) => r.trainNumber === t.trainNumber);
                  return (
                    <div key={t.id} className="p-4 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-bold text-[#172B24]">
                          <span className="font-mono text-[#116B50]">{t.trainNumber}</span> ·{' '}
                          {t.trainName}
                        </div>
                        <span className="text-[11px] font-mono text-[#5B7068]">
                          Provider: {t.providerConfiguration}
                        </span>
                      </div>
                      {route && route.stops.length > 0 ? (
                        <div className="text-xs text-[#4A6057] font-mono">
                          {route.stops
                            .map((s) => `${s.stationCode} (${s.haltMinutes}m)`)
                            .join(' → ')}
                        </div>
                      ) : (
                        <div className="text-xs text-[#647A71]">
                          No route stops configured (returns explicit Location Unavailable until
                          external provider supplies route).
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
