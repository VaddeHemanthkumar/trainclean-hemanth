/**
 * RailCore API Adapter
 * -------------------------------------------------------------------
 * Third-party Indian Railways data provider: https://railcore.tech
 * Base URL: https://ir.railcore.tech/v1
 * Auth: X-RailCore-Key header (Free/Starter key — no HMAC signing required)
 *
 * This module runs SERVER-SIDE ONLY. The API key is read from the
 * RAILCORE_API_KEY environment variable and must never appear in any
 * VITE_* variable or be sent to the browser.
 *
 * Free tier: 500 requests/month. All calls are cached server-side
 * (see trainTrackingService.ts) to minimise credit consumption.
 * -------------------------------------------------------------------
 */

import type { RouteStop, TrainRunningStatus } from '../src/types/smartrail.ts';
import type { TrainProviderAdapter } from './trainProvider.ts';
import { buildUnavailableStatus } from './trainProvider.ts';
import { store } from './store.ts';

const RAILCORE_BASE = 'https://ir.railcore.tech/v1';

/** Shape of the live-train response data block from RailCore */
interface RailCoreLiveStation {
  sequence: number;
  station_code: string;
  station_name: string;
  stop_type: 'ORIGIN' | 'DESTINATION' | 'HALT' | 'PASSING';
  arrival_time?: string;
  departure_time?: string;
  scheduled_arrival?: string;
  scheduled_departure?: string;
  eta?: string;
  etd?: string;
  actual_arrival?: string;
  actual_departure?: string;
  delay_arrival_minutes?: number;
  delay_departure_minutes?: number;
  halt_minutes?: number;
  day?: number;
  distance_km?: number;
  is_stopping?: boolean;
  is_diverted?: boolean;
  has_arrived?: boolean;
  has_departed?: boolean;
  travelled?: boolean;
  latitude?: number;
  longitude?: number;
  last_reported_at?: string;
  timing_basis?: string;
}

interface RailCoreLiveData {
  train_number: string;
  train_name: string;
  journey_date: string;
  source_station_code: string;
  destination_station_code: string;
  status: string;
  status_text: string;
  current_station_code?: string;
  current_station_name?: string;
  previous_station_code?: string;
  previous_station_name?: string;
  next_station_code?: string;
  approaching_station_code?: string;
  approaching_station_name?: string;
  latitude?: number;
  longitude?: number;
  speed_kmph?: number;
  speed_basis?: string;
  delay_minutes?: number;
  eta_destination_at?: string;
  progress_percent?: number;
  distance_covered_km?: number;
  total_distance_km?: number;
  last_reported_at?: string;
  confidence?: string;
  cancellation?: {
    status: string;
    fully_cancelled: boolean;
    message: string;
    from_station_code?: string;
    to_station_code?: string;
  };
  official_notice?: {
    reason?: string;
    message?: string;
    is_diverted?: boolean;
  };
  next_stop?: RailCoreLiveStation;
  stations: RailCoreLiveStation[];
  freshness?: {
    state: string;
    age_seconds: number;
    retrieved_at: string;
    last_reported_at?: string;
    railcore_cache: string;
  };
}

interface RailCoreRouteStop {
  sequence: number;
  station_code: string;
  station_name: string;
  stop_type: string;
  arrival_time?: string;
  departure_time?: string;
  halt_minutes?: number;
  day?: number;
  distance_km?: number;
  is_stop?: boolean;
  latitude?: number;
  longitude?: number;
}

interface RailCoreRouteData {
  train_number: string;
  train_name: string;
  source_station_code: string;
  destination_station_code: string;
  total_duration_minutes?: number;
  distance_km?: number;
  stops: RailCoreRouteStop[];
}

/** In-memory route cache: train number → stops (never expires, routes don't change) */
const routeCache = new Map<string, RouteStop[]>();

/**
 * Convert RailCore's live station list to our internal RouteStop format.
 * Uses halt-minutes from stop data; uses scheduled times from stop fields.
 */
function liveStationsToRouteStops(stations: RailCoreLiveStation[]): RouteStop[] {
  return stations
    .sort((a, b) => a.sequence - b.sequence)
    .map((s) => {
      const arrival = s.scheduled_arrival
        ? toHHMM(s.scheduled_arrival)
        : (s.arrival_time ?? '');
      const departure = s.scheduled_departure
        ? toHHMM(s.scheduled_departure)
        : (s.departure_time ?? arrival);
      return {
        stationCode: s.station_code,
        stationName: s.station_name,
        sequence: s.sequence,
        scheduledArrival: arrival,
        scheduledDeparture: departure,
        haltMinutes: s.halt_minutes ?? 0,
        distanceKm: s.distance_km ?? 0,
        latitude: s.latitude,
        longitude: s.longitude,
        isStopping: s.is_stopping ?? s.stop_type !== 'PASSING',
      } as RouteStop & { latitude?: number; longitude?: number; isStopping?: boolean };
    });
}

function routeStopsToInternal(stops: RailCoreRouteStop[]): RouteStop[] {
  return stops
    .sort((a, b) => a.sequence - b.sequence)
    .map((s) => ({
      stationCode: s.station_code,
      stationName: s.station_name,
      sequence: s.sequence,
      scheduledArrival: s.arrival_time ?? '',
      scheduledDeparture: s.departure_time ?? s.arrival_time ?? '',
      haltMinutes: s.halt_minutes ?? 0,
      distanceKm: s.distance_km ?? 0,
      latitude: s.latitude,
      longitude: s.longitude,
      isStopping: s.is_stop ?? s.stop_type !== 'PASSING',
    } as RouteStop & { latitude?: number; longitude?: number; isStopping?: boolean }));
}

/** Extract HH:mm from an ISO-8601 datetime string */
function toHHMM(isoOrTime: string): string {
  if (!isoOrTime) return '';
  // Already HH:mm
  if (/^\d{1,2}:\d{2}$/.test(isoOrTime)) return isoOrTime;
  // ISO datetime
  const match = isoOrTime.match(/T(\d{2}:\d{2})/);
  if (match) return match[1];
  return isoOrTime;
}

function rcHeaders(): Record<string, string> {
  return {
    'X-RailCore-Key': process.env.RAILCORE_API_KEY!,
    Accept: 'application/json',
  };
}

/**
 * Fetch the full route for a train from RailCore.
 * Result is cached in memory (routes are static).
 */
export async function fetchRailCoreRoute(trainNumber: string): Promise<RouteStop[] | null> {
  if (routeCache.has(trainNumber)) return routeCache.get(trainNumber)!;

  try {
    const res = await fetch(
      `${RAILCORE_BASE}/trains/${encodeURIComponent(trainNumber)}/route`,
      { headers: rcHeaders(), signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { success: boolean; data: RailCoreRouteData };
    if (!json.success || !json.data?.stops?.length) return null;
    const stops = routeStopsToInternal(json.data.stops);
    routeCache.set(trainNumber, stops);
    return stops;
  } catch {
    return null;
  }
}

/**
 * RailCore third-party adapter — implements TrainProviderAdapter.
 * Calls the live-train endpoint and maps it to our internal TrainRunningStatus.
 */
export class RailCoreAdapter implements TrainProviderAdapter {
  public readonly name = 'RailCore (Third-Party Indian Railways API)';
  private requestTimestamps: number[] = [];

  public isConfigured(): boolean {
    return Boolean(process.env.RAILCORE_API_KEY?.trim());
  }

  private withinRateLimit(): boolean {
    // Conservative: 20 req/min to stay comfortably within Free tier
    const limit = 20;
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
        'RailCore API (Not Configured — set RAILCORE_API_KEY)'
      );
    }
    if (!this.withinRateLimit()) {
      return buildUnavailableStatus(
        trainNumber,
        journeyDate,
        'RailCore API (Rate Limit Reached — retrying shortly)'
      );
    }

    try {
      const res = await fetch(
        `${RAILCORE_BASE}/trains/${encodeURIComponent(trainNumber)}/live?date=${encodeURIComponent(journeyDate)}`,
        { headers: rcHeaders(), signal: AbortSignal.timeout(10000) }
      );

      if (res.status === 404) {
        return buildUnavailableStatus(
          trainNumber,
          journeyDate,
          `RailCore API (Train ${trainNumber} has no run on ${journeyDate})`
        );
      }
      if (res.status === 429) {
        return buildUnavailableStatus(
          trainNumber,
          journeyDate,
          'RailCore API (Rate Limited — honoring Retry-After)'
        );
      }
      if (res.status === 503) {
        return buildUnavailableStatus(
          trainNumber,
          journeyDate,
          'RailCore API (Upstream Unavailable — retrying with backoff)'
        );
      }
      if (!res.ok) {
        return buildUnavailableStatus(
          trainNumber,
          journeyDate,
          `RailCore API (HTTP ${res.status})`
        );
      }

      const json = (await res.json()) as { success: boolean; data: RailCoreLiveData };
      if (!json.success || !json.data) {
        return buildUnavailableStatus(trainNumber, journeyDate, 'RailCore API (Empty Response)');
      }

      const d = json.data;

      // Convert stations array to our RouteStop format (includes coordinates)
      const routeStops: RouteStop[] = d.stations?.length
        ? liveStationsToRouteStops(d.stations)
        : (store.getRouteByTrainNumber(trainNumber)?.stops ?? []);

      // Cache the route geometry for reuse
      if (routeStops.length && !routeCache.has(trainNumber)) {
        routeCache.set(trainNumber, routeStops);
      }

      // Determine freshness
      const ageSeconds = d.freshness?.age_seconds ?? 0;
      const isCancelled = d.cancellation?.fully_cancelled ?? false;
      const isDiverted = d.official_notice?.is_diverted ?? false;

      // Build running status text
      let runningStatus = d.status_text ?? d.status ?? 'Status unknown';
      if (isCancelled) runningStatus = 'CANCELLED — ' + (d.cancellation?.message ?? '');
      if (isDiverted) runningStatus += ' (DIVERTED)';

      // Accuracy note
      let accuracyNote = `Live data from RailCore (confidence: ${d.confidence ?? 'unknown'}, age: ${ageSeconds}s).`;
      if (ageSeconds > 300)
        accuracyNote += ' Data is over 5 minutes old — treat as cached.';
      if (d.official_notice?.message)
        accuracyNote += ` Official notice: ${d.official_notice.message}`;

      return {
        id: `trs-rc-${trainNumber}-${journeyDate}`,
        trainNumber,
        trainName: d.train_name ?? store.getTrainByNumber(trainNumber)?.trainName ?? `Train ${trainNumber}`,
        journeyDate: d.journey_date ?? journeyDate,
        routeStops,
        previousStation: d.previous_station_name
          ? `${d.previous_station_name} (${d.previous_station_code})`
          : undefined,
        reportedCurrentStation: d.current_station_name
          ? `${d.current_station_name} (${d.current_station_code})`
          : undefined,
        reportedCurrentStationCode: d.current_station_code,
        nextStation: d.next_stop?.station_name
          ? `${d.next_stop.station_name} (${d.next_stop.station_code})`
          : d.next_station_code
            ? undefined
            : undefined,
        nextStationCode: d.next_stop?.station_code ?? d.next_station_code,
        scheduledArrival: d.next_stop?.scheduled_arrival
          ? toHHMM(d.next_stop.scheduled_arrival)
          : undefined,
        expectedArrival: d.next_stop?.eta
          ? formatETA(d.next_stop.eta, d.next_stop.delay_arrival_minutes)
          : undefined,
        delayMinutes: d.delay_minutes,
        runningStatus,
        source: this.name,
        lastUpdatedAt: d.last_reported_at ?? new Date().toISOString(),
        accuracyNote,
        dataFreshness: isCancelled ? 'UNAVAILABLE' : ageSeconds < 120 ? 'LIVE' : 'CACHED',
        locationType: 'THIRD_PARTY_REPORTED',
        // Extended fields for map
        latitude: d.latitude ?? undefined,
        longitude: d.longitude ?? undefined,
        speedKmph: d.speed_basis === 'unavailable' ? undefined : d.speed_kmph,
        isCancelled,
        isDiverted,
        progressPercent: d.progress_percent,
        distanceCoveredKm: d.distance_covered_km,
        totalDistanceKm: d.total_distance_km,
        etaDestination: d.eta_destination_at,
        rcFreshnessState: d.freshness?.state,
        isDemoData: false,
      } as TrainRunningStatus & {
        latitude?: number; longitude?: number; speedKmph?: number;
        isCancelled?: boolean; isDiverted?: boolean; progressPercent?: number;
        distanceCoveredKm?: number; totalDistanceKm?: number;
        etaDestination?: string; rcFreshnessState?: string; isDemoData?: boolean;
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return buildUnavailableStatus(
        trainNumber,
        journeyDate,
        `RailCore API (Request Failed: ${msg})`
      );
    }
  }
}

function formatETA(isoTime: string, delayMinutes?: number): string {
  const hhmm = toHHMM(isoTime);
  if (!delayMinutes || delayMinutes === 0) return `${hhmm} (On Time)`;
  if (delayMinutes < 0) return `${hhmm} (${Math.abs(delayMinutes)}m early)`;
  return `${hhmm} (+${delayMinutes}m)`;
}

export const railCoreAdapter = new RailCoreAdapter();
