/**
 * TrainTrackingService
 * -------------------------------------------------------------------
 * Server-side cache and polling service for train running status.
 *
 * - Caches provider responses per trainNumber+journeyDate to avoid
 *   hammering external APIs (critical on RailCore's 500 req/month free tier).
 * - Broadcasts train:updated WebSocket events to all connected clients.
 * - Implements exponential backoff on consecutive provider failures.
 * - Cache TTL and poll interval are configurable via OperationalConfig.
 * -------------------------------------------------------------------
 */

import type { TrainRunningStatus } from '../src/types/smartrail.ts';
import type { RealtimeBroadcastFn } from './assignmentEngine.ts';
import { getTrainRunningStatus } from './trainProvider.ts';
import { store } from './store.ts';

interface CacheEntry {
  status: TrainRunningStatus;
  fetchedAt: number;
  consecutiveFailures: number;
  backoffUntil: number;
}

/** key = `${trainNumber}::${journeyDate}` */
const cache = new Map<string, CacheEntry>();

/** Active poll timers per cache key */
const pollTimers = new Map<string, ReturnType<typeof setTimeout>>();

let broadcastFn: RealtimeBroadcastFn = () => {};

export function setTrackingBroadcast(fn: RealtimeBroadcastFn) {
  broadcastFn = fn;
}

function cacheKey(trainNumber: string, journeyDate: string): string {
  return `${trainNumber}::${journeyDate}`;
}

function backoffSeconds(failures: number): number {
  // 0 failures → immediate; 1→2s; 2→4s; 3→8s; 4→16s; 5+→32s
  if (failures === 0) return 0;
  return Math.min(32, Math.pow(2, failures));
}

/** Returns true when the cache entry is still fresh */
function isFresh(entry: CacheEntry, ttlSeconds: number): boolean {
  return Date.now() - entry.fetchedAt < ttlSeconds * 1000;
}

/**
 * Get train status — from cache when fresh, from provider otherwise.
 * Also starts background polling for the train if not already polling.
 */
export async function getOrFetchTrainStatus(
  trainNumber: string,
  journeyDate: string
): Promise<TrainRunningStatus> {
  const config = store.getOperationalConfig();
  const ttl = (config as { trainStatusCacheTtlSeconds?: number }).trainStatusCacheTtlSeconds ?? 60;
  const key = cacheKey(trainNumber, journeyDate);
  const entry = cache.get(key);

  if (entry && isFresh(entry, ttl)) {
    return entry.status;
  }

  // Backoff: if we recently failed, return stale data until backoff expires
  if (entry && Date.now() < entry.backoffUntil) {
    return entry.status;
  }

  return fetchAndCache(trainNumber, journeyDate);
}

async function fetchAndCache(
  trainNumber: string,
  journeyDate: string
): Promise<TrainRunningStatus> {
  const key = cacheKey(trainNumber, journeyDate);
  const existing = cache.get(key);

  try {
    const status = await getTrainRunningStatus(trainNumber, journeyDate);
    const failures = status.dataFreshness === 'UNAVAILABLE'
      ? (existing?.consecutiveFailures ?? 0) + 1
      : 0;

    const entry: CacheEntry = {
      status,
      fetchedAt: Date.now(),
      consecutiveFailures: failures,
      backoffUntil: failures > 0 ? Date.now() + backoffSeconds(failures) * 1000 : 0,
    };
    cache.set(key, entry);

    // Broadcast to connected clients
    if (status.dataFreshness !== 'UNAVAILABLE') {
      broadcastFn({
        type: 'train:updated' as never,
        payload: { trainStatus: status },
      });
    }

    return status;
  } catch {
    const failures = (existing?.consecutiveFailures ?? 0) + 1;
    if (existing) {
      existing.consecutiveFailures = failures;
      existing.backoffUntil = Date.now() + backoffSeconds(failures) * 1000;
    }
    return existing?.status ?? {
      id: `trs-err-${trainNumber}-${journeyDate}`,
      trainNumber,
      trainName: store.getTrainByNumber(trainNumber)?.trainName ?? `Train ${trainNumber}`,
      journeyDate,
      routeStops: store.getRouteByTrainNumber(trainNumber)?.stops ?? [],
      runningStatus: 'Error fetching train status',
      source: 'TrainTrackingService (error)',
      lastUpdatedAt: new Date().toISOString(),
      accuracyNote: 'An error occurred while fetching train status.',
      dataFreshness: 'UNAVAILABLE',
      locationType: 'UNAVAILABLE',
    };
  }
}

/**
 * Start background polling for a specific train+date.
 * Safe to call multiple times — only one timer per key.
 */
export function startPolling(trainNumber: string, journeyDate: string) {
  const key = cacheKey(trainNumber, journeyDate);
  if (pollTimers.has(key)) return; // already polling

  scheduleNextPoll(trainNumber, journeyDate);
}

function scheduleNextPoll(trainNumber: string, journeyDate: string) {
  const config = store.getOperationalConfig();
  const intervalSeconds = (config as { trainStatusPollIntervalSeconds?: number })
    .trainStatusPollIntervalSeconds ?? 60;

  const key = cacheKey(trainNumber, journeyDate);
  const timer = setTimeout(async () => {
    pollTimers.delete(key);
    await fetchAndCache(trainNumber, journeyDate);
    // Schedule next only if we still have cached interest
    if (cache.has(key)) {
      scheduleNextPoll(trainNumber, journeyDate);
    }
  }, intervalSeconds * 1000);

  pollTimers.set(key, timer);
}

/** Stop polling for a specific train (called on server shutdown) */
export function stopPolling(trainNumber: string, journeyDate: string) {
  const key = cacheKey(trainNumber, journeyDate);
  const timer = pollTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    pollTimers.delete(key);
  }
}

export function stopAllPolling() {
  for (const timer of pollTimers.values()) clearTimeout(timer);
  pollTimers.clear();
}

export function getCacheStats(): { entries: number; keys: string[] } {
  return { entries: cache.size, keys: [...cache.keys()] };
}
