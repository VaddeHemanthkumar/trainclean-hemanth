import type {
  OperationalConfig,
  RouteStop,
  TrainRunningStatus,
} from '../src/types/smartrail.ts';
import { store } from './store.ts';

export interface TrainProviderConfigStatus {
  activeProvider: OperationalConfig['activeTrainProvider'];
  ntesConfigured: boolean;
  thirdPartyConfigured: boolean;
}

export interface TrainProviderAdapter {
  readonly name: string;
  isConfigured(): boolean;
  fetchRunningStatus(trainNumber: string, journeyDate: string): Promise<TrainRunningStatus>;
}

/**
 * Official NTES (National Train Enquiry System) Adapter Boundary.
 * Requires authorized NTES API endpoint and server-side credentials.
 * Never scrapes or bypasses authentication.
 */
class OfficialNtesAdapter implements TrainProviderAdapter {
  public readonly name = 'Official NTES Integration';

  public isConfigured(): boolean {
    return Boolean(process.env.NTES_API_URL && process.env.NTES_API_KEY);
  }

  public async fetchRunningStatus(
    trainNumber: string,
    journeyDate: string
  ): Promise<TrainRunningStatus> {
    if (!this.isConfigured()) {
      return buildUnavailableStatus(
        trainNumber,
        journeyDate,
        'Official NTES Integration (Not Configured — set NTES_API_URL and NTES_API_KEY)'
      );
    }

    // Server-side authenticated request boundary for authorized NTES endpoint
    const baseUrl = process.env.NTES_API_URL!.replace(/\/$/, '');
    try {
      const response = await fetch(
        `${baseUrl}/trains/${encodeURIComponent(trainNumber)}/status?date=${encodeURIComponent(journeyDate)}`,
        {
          headers: {
            Authorization: `Bearer ${process.env.NTES_API_KEY}`,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (!response.ok) {
        return buildUnavailableStatus(
          trainNumber,
          journeyDate,
          `Official NTES Integration (HTTP ${response.status})`
        );
      }
      const data = (await response.json()) as Partial<TrainRunningStatus>;
      const routeStops = store.getRouteByTrainNumber(trainNumber)?.stops ?? data.routeStops ?? [];
      const next = computeNextStationFromRoute(
        routeStops,
        data.reportedCurrentStationCode
      );
      return {
        id: `trs-${trainNumber}-${journeyDate}`,
        trainNumber,
        trainName:
          data.trainName ||
          store.getTrainByNumber(trainNumber)?.trainName ||
          `Train ${trainNumber}`,
        journeyDate,
        routeStops,
        previousStation: data.previousStation || next.previousStation,
        reportedCurrentStation: data.reportedCurrentStation,
        reportedCurrentStationCode: data.reportedCurrentStationCode,
        nextStation: data.nextStation || next.nextStation,
        nextStationCode: data.nextStationCode || next.nextStationCode,
        scheduledArrival: data.scheduledArrival || next.scheduledArrival,
        expectedArrival: data.expectedArrival,
        delayMinutes: data.delayMinutes,
        runningStatus: data.runningStatus || 'Reported by NTES',
        source: this.name,
        lastUpdatedAt: data.lastUpdatedAt || new Date().toISOString(),
        accuracyNote: 'Based on official reported railway running status.',
        dataFreshness: 'LIVE',
        locationType: 'OFFICIAL_REPORTED',
      };
    } catch {
      return buildUnavailableStatus(
        trainNumber,
        journeyDate,
        'Official NTES Integration (Provider Unreachable)'
      );
    }
  }
}

/**
 * Approved Third-Party Railway Running Status Adapter Boundary.
 * Rate-limited and server-authenticated; never exposes API keys to the client.
 */
class ApprovedThirdPartyAdapter implements TrainProviderAdapter {
  public readonly name = 'Approved Third-Party Railway Provider';
  private requestTimestamps: number[] = [];

  public isConfigured(): boolean {
    return Boolean(process.env.RAILWAY_PROVIDER_URL && process.env.RAILWAY_PROVIDER_API_KEY);
  }

  private withinRateLimit(): boolean {
    const limit = Number(process.env.RAILWAY_PROVIDER_RATE_LIMIT_PER_MIN || 60);
    const cutoff = Date.now() - 60_000;
    this.requestTimestamps = this.requestTimestamps.filter((ts) => ts >= cutoff);
    if (this.requestTimestamps.length >= limit) return false;
    this.requestTimestamps.push(Date.now());
    return true;
  }

  public async fetchRunningStatus(
    trainNumber: string,
    journeyDate: string
  ): Promise<TrainRunningStatus> {
    if (!this.isConfigured()) {
      return buildUnavailableStatus(
        trainNumber,
        journeyDate,
        'Approved Third-Party Provider (Not Configured — set RAILWAY_PROVIDER_URL and RAILWAY_PROVIDER_API_KEY)'
      );
    }
    if (!this.withinRateLimit()) {
      return buildUnavailableStatus(
        trainNumber,
        journeyDate,
        'Approved Third-Party Provider (Rate Limit Reached)'
      );
    }

    const baseUrl = process.env.RAILWAY_PROVIDER_URL!.replace(/\/$/, '');
    try {
      const response = await fetch(
        `${baseUrl}/running-status?train=${encodeURIComponent(trainNumber)}&date=${encodeURIComponent(journeyDate)}`,
        {
          headers: {
            'X-API-Key': process.env.RAILWAY_PROVIDER_API_KEY!,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (!response.ok) {
        return buildUnavailableStatus(
          trainNumber,
          journeyDate,
          `Approved Third-Party Provider (HTTP ${response.status})`
        );
      }
      const data = (await response.json()) as Partial<TrainRunningStatus>;
      const routeStops = store.getRouteByTrainNumber(trainNumber)?.stops ?? data.routeStops ?? [];
      const next = computeNextStationFromRoute(
        routeStops,
        data.reportedCurrentStationCode
      );
      return {
        id: `trs-${trainNumber}-${journeyDate}`,
        trainNumber,
        trainName:
          data.trainName ||
          store.getTrainByNumber(trainNumber)?.trainName ||
          `Train ${trainNumber}`,
        journeyDate,
        routeStops,
        previousStation: data.previousStation || next.previousStation,
        reportedCurrentStation: data.reportedCurrentStation,
        reportedCurrentStationCode: data.reportedCurrentStationCode,
        nextStation: data.nextStation || next.nextStation,
        nextStationCode: data.nextStationCode || next.nextStationCode,
        scheduledArrival: data.scheduledArrival || next.scheduledArrival,
        expectedArrival: data.expectedArrival,
        delayMinutes: data.delayMinutes,
        runningStatus: data.runningStatus || 'Third-party reported running status',
        source: this.name,
        lastUpdatedAt: data.lastUpdatedAt || new Date().toISOString(),
        accuracyNote: 'Based on third-party reported running status.',
        dataFreshness: 'LIVE',
        locationType: 'THIRD_PARTY_REPORTED',
      };
    } catch {
      return buildUnavailableStatus(
        trainNumber,
        journeyDate,
        'Approved Third-Party Provider (Unreachable)'
      );
    }
  }
}

/**
 * Demonstration Mode Provider.
 * Clearly labelled as demonstration data; derives next station directly from configured
 * route sequences in store.ts and returns UNAVAILABLE when a train has no configured route.
 */
class DemonstrationTrainProvider implements TrainProviderAdapter {
  public readonly name = 'SmartRail Demonstration Provider (Simulated Route Data)';

  public isConfigured(): boolean {
    return true;
  }

  public async fetchRunningStatus(
    trainNumber: string,
    journeyDate: string
  ): Promise<TrainRunningStatus> {
    const cleanTrain = trainNumber.trim();
    const train = store.getTrainByNumber(cleanTrain);
    const route = store.getRouteByTrainNumber(cleanTrain);

    if (!train || !route || route.stops.length === 0) {
      return buildUnavailableStatus(
        cleanTrain,
        journeyDate,
        'SmartRail Demonstration Provider (No route configured for this train)'
      );
    }

    // Demonstration reported current stop per configured demo train
    const demoPositionByTrain: Record<string, { currentCode: string; delayMinutes: number }> = {
      '12627': { currentCode: 'BPL', delayMinutes: 15 },
      '12951': { currentCode: 'BRC', delayMinutes: 12 },
      '22436': { currentCode: 'PRYJ', delayMinutes: 0 },
      '12301': { currentCode: 'GAYA', delayMinutes: 5 },
    };

    const demoPos = demoPositionByTrain[cleanTrain] ?? {
      currentCode: route.stops[0].stationCode,
      delayMinutes: 0,
    };

    const next = computeNextStationFromRoute(
      route.stops,
      demoPos.currentCode,
      demoPos.delayMinutes
    );

    const currentStop = route.stops.find((s) => s.stationCode === demoPos.currentCode);

    return {
      id: `trs-demo-${cleanTrain}-${journeyDate}`,
      trainNumber: cleanTrain,
      trainName: train.trainName,
      journeyDate,
      routeStops: route.stops,
      previousStation: next.previousStation,
      reportedCurrentStation: currentStop
        ? `${currentStop.stationName} (${currentStop.stationCode})`
        : undefined,
      reportedCurrentStationCode: currentStop?.stationCode,
      nextStation: next.nextStation,
      nextStationCode: next.nextStationCode,
      scheduledArrival: next.scheduledArrival,
      expectedArrival: next.expectedArrival,
      delayMinutes: demoPos.delayMinutes,
      runningStatus:
        demoPos.delayMinutes > 0
          ? `Demonstration: Running ${demoPos.delayMinutes} min late near ${currentStop?.stationCode ?? ''}`
          : `Demonstration: Running on time near ${currentStop?.stationCode ?? ''}`,
      source: this.name,
      lastUpdatedAt: new Date().toISOString(),
      accuracyNote:
        'Demonstration data derived from configured train route. Not live railway GPS or NTES telemetry.',
      dataFreshness: 'DEMONSTRATION',
      locationType: 'DEMONSTRATION',
    };
  }
}

export function buildUnavailableStatus(
  trainNumber: string,
  journeyDate: string,
  source: string
): TrainRunningStatus {
  const train = store.getTrainByNumber(trainNumber);
  const route = store.getRouteByTrainNumber(trainNumber);
  return {
    id: `trs-unavail-${trainNumber}-${journeyDate}`,
    trainNumber,
    trainName: train?.trainName || `Train ${trainNumber}`,
    journeyDate,
    routeStops: route?.stops ?? [],
    runningStatus: 'Train running status unavailable',
    source,
    lastUpdatedAt: new Date().toISOString(),
    accuracyNote:
      'Live train location is unavailable. Complaints can still be submitted and handled manually.',
    dataFreshness: 'UNAVAILABLE',
    locationType: 'UNAVAILABLE',
  };
}

/**
 * Next-Station Calculation Engine.
 * Determines previous, current, and next scheduled stops strictly from route sequence.
 */
export function computeNextStationFromRoute(
  stops: RouteStop[],
  currentStationCode?: string,
  delayMinutes = 0
): {
  previousStation?: string;
  nextStation?: string;
  nextStationCode?: string;
  scheduledArrival?: string;
  expectedArrival?: string;
  upcomingStopCodes: string[];
} {
  if (!stops || stops.length === 0 || !currentStationCode) {
    return { upcomingStopCodes: [] };
  }
  const ordered = [...stops].sort((a, b) => a.sequence - b.sequence);
  const idx = ordered.findIndex(
    (s) => s.stationCode.toUpperCase() === currentStationCode.trim().toUpperCase()
  );
  if (idx === -1) {
    return { upcomingStopCodes: ordered.map((s) => s.stationCode) };
  }
  const prevStop = idx > 0 ? ordered[idx - 1] : undefined;
  const nextStop = idx + 1 < ordered.length ? ordered[idx + 1] : undefined;
  const upcomingStopCodes = ordered.slice(idx + 1).map((s) => s.stationCode);

  let expectedArrival: string | undefined;
  if (nextStop) {
    expectedArrival = addMinutesToClock(nextStop.scheduledArrival, delayMinutes);
  }

  return {
    previousStation: prevStop ? `${prevStop.stationName} (${prevStop.stationCode})` : undefined,
    nextStation: nextStop ? `${nextStop.stationName} (${nextStop.stationCode})` : undefined,
    nextStationCode: nextStop?.stationCode,
    scheduledArrival: nextStop?.scheduledArrival,
    expectedArrival:
      expectedArrival && delayMinutes > 0
        ? `${expectedArrival} (+${delayMinutes}m)`
        : expectedArrival
          ? `${expectedArrival} (On Time)`
          : undefined,
    upcomingStopCodes,
  };
}

function addMinutesToClock(hhmm: string, deltaMinutes: number): string {
  const match = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return hhmm;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  const total = (hours * 60 + mins + deltaMinutes + 1440) % 1440;
  const newH = String(Math.floor(total / 60)).padStart(2, '0');
  const newM = String(total % 60).padStart(2, '0');
  return `${newH}:${newM}`;
}

import { railCoreAdapter } from './railCoreAdapter.ts';

const ntesAdapter = new OfficialNtesAdapter();
const thirdPartyAdapter = new ApprovedThirdPartyAdapter();
const demoAdapter = new DemonstrationTrainProvider();

export function getProviderConfigStatus(): TrainProviderConfigStatus {
  const config = store.getOperationalConfig();
  return {
    activeProvider: config.activeTrainProvider,
    ntesConfigured: ntesAdapter.isConfigured(),
    thirdPartyConfigured: thirdPartyAdapter.isConfigured(),
  };
}

export async function getTrainRunningStatus(
  trainNumber: string,
  journeyDate: string
): Promise<TrainRunningStatus> {
  const config = store.getOperationalConfig();

  if (config.activeTrainProvider === 'NTES_OFFICIAL') {
    if (ntesAdapter.isConfigured()) {
      return ntesAdapter.fetchRunningStatus(trainNumber, journeyDate);
    }
    if (!config.demonstrationMode) {
      return ntesAdapter.fetchRunningStatus(trainNumber, journeyDate);
    }
  }

  if (config.activeTrainProvider === 'THIRD_PARTY') {
    // Prefer RailCore when its key is configured
    if (railCoreAdapter.isConfigured()) {
      return railCoreAdapter.fetchRunningStatus(trainNumber, journeyDate);
    }
    if (thirdPartyAdapter.isConfigured()) {
      return thirdPartyAdapter.fetchRunningStatus(trainNumber, journeyDate);
    }
    if (!config.demonstrationMode) {
      return buildUnavailableStatus(
        trainNumber,
        journeyDate,
        'Third-Party Provider (Not Configured — set RAILCORE_API_KEY)'
      );
    }
  }

  // Auto-detect: if RailCore key is present, use it regardless of provider setting
  if (railCoreAdapter.isConfigured()) {
    return railCoreAdapter.fetchRunningStatus(trainNumber, journeyDate);
  }

  if (!config.demonstrationMode) {
    return buildUnavailableStatus(
      trainNumber,
      journeyDate,
      'No authorized live railway provider configured'
    );
  }

  return demoAdapter.fetchRunningStatus(trainNumber, journeyDate);
}
