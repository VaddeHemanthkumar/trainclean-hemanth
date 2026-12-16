import type {
  AdminOverview,
  AppNotification,
  Assignment,
  AssignmentHistory,
  CategoryConfig,
  Complaint,
  ComplaintStatus,
  ComplaintUpdate,
  OperationalConfig,
  PriorityLevel,
  StaffAvailability,
  StaffProfile,
  Station,
  SystemStatus,
  TicketType,
  Train,
  TrainRoute,
  TrainRunningStatus,
  User,
  UserRole,
} from '../types/smartrail';
import { localHybridEngine, resolveLocalPhotoDataUrl } from './localHybridEngine';

const API_BASE_URL =
  ((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL || '')
    .trim()
    .replace(/\/+$/, '');

let backendProbePromise: Promise<boolean> | null = null;
let cachedBackendAvailable: boolean | null = API_BASE_URL ? true : null;

export async function isBackendAvailable(): Promise<boolean> {
  if (API_BASE_URL) return true;
  if (cachedBackendAvailable !== null) return cachedBackendAvailable;
  if (!backendProbePromise) {
    backendProbePromise = fetch('/api/system/status', {
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        const ct = res.headers.get('content-type') || '';
        const ok = res.ok && ct.includes('application/json');
        cachedBackendAvailable = ok;
        return ok;
      })
      .catch(() => {
        cachedBackendAvailable = false;
        return false;
      });
  }
  return backendProbePromise;
}

export function getCachedBackendMode(): 'unknown' | 'remote' | 'standalone' {
  if (API_BASE_URL) return 'remote';
  if (cachedBackendAvailable === true) return 'remote';
  if (cachedBackendAvailable === false) return 'standalone';
  return 'unknown';
}

export function resolveEvidencePhotoUrl(photoKey?: string): string | null {
  if (!photoKey) return null;
  if (photoKey === 'demo-washbasin') {
    return '/src/assets/images/evidence_unclean_washbasin_1797404920986.jpg';
  }
  if (photoKey === 'demo-dustbin') {
    return '/src/assets/images/evidence_overflowing_bin_1797404921398.jpg';
  }
  if (/^https?:\/\//i.test(photoKey) || photoKey.startsWith('data:image/')) {
    return photoKey;
  }
  if (photoKey.startsWith('local-')) {
    return resolveLocalPhotoDataUrl(photoKey);
  }
  if (/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(photoKey)) {
    return `${API_BASE_URL}/api/uploads/${photoKey}`;
  }
  return null;
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const targetUrl = /^https?:\/\//i.test(url) ? url : `${API_BASE_URL}${url}`;
  const response = await fetch(targetUrl, {
    ...options,
    headers,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof data.error === 'string' ? data.error : `Request failed (${response.status})`
    );
  }
  return data as T;
}

async function withFallback<T>(
  remoteCall: () => Promise<T>,
  standaloneCall: () => Promise<T>
): Promise<T> {
  const hasBackend = await isBackendAvailable();
  return hasBackend ? remoteCall() : standaloneCall();
}

export const api = {
  getSystemStatus: () =>
    withFallback(
      () => requestJson<SystemStatus>('/api/system/status'),
      () => localHybridEngine.getSystemStatus()
    ),

  getTrainStatus: (trainNumber: string, journeyDate: string) =>
    withFallback(
      () =>
        requestJson<{ trainStatus: TrainRunningStatus }>(
          `/api/trains/status?trainNumber=${encodeURIComponent(trainNumber)}&journeyDate=${encodeURIComponent(journeyDate)}`
        ),
      () => localHybridEngine.getTrainStatus(trainNumber, journeyDate)
    ),

  getTrains: () =>
    withFallback(
      () => requestJson<{ trains: Train[]; routes: TrainRoute[]; stations: Station[] }>('/api/trains'),
      () => localHybridEngine.getTrains()
    ),

  register: (payload: { name: string; email: string; password: string }) =>
    withFallback(
      () =>
        requestJson<{ token: string; user: User }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localHybridEngine.register(payload)
    ),

  login: (payload: { email: string; password: string }) =>
    withFallback(
      () =>
        requestJson<{ token: string; user: User }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localHybridEngine.login(payload)
    ),

  demoLogin: (role: UserRole, userId?: string) =>
    withFallback(
      () =>
        requestJson<{ token: string; user: User }>('/api/auth/demo-login', {
          method: 'POST',
          body: JSON.stringify({ role, userId }),
        }),
      () => localHybridEngine.demoLogin(role, userId)
    ),

  getMe: (token: string) =>
    withFallback(
      () => requestJson<{ user: User }>('/api/auth/me', {}, token),
      () => localHybridEngine.getMe(token)
    ),

  updateProfile: (
    token: string,
    payload: { name?: string; notificationPrefs?: { inApp: boolean } }
  ) =>
    withFallback(
      () =>
        requestJson<{ user: User }>(
          '/api/auth/profile',
          { method: 'PATCH', body: JSON.stringify(payload) },
          token
        ),
      () => localHybridEngine.updateProfile(token, payload)
    ),

  getCategories: (token?: string | null, includeAll = false) =>
    withFallback(
      () =>
        requestJson<{ categories: CategoryConfig[] }>(
          `/api/categories${includeAll ? '?all=true' : ''}`,
          {},
          token
        ),
      () => localHybridEngine.getCategories(token, includeAll)
    ),

  createCategory: (
    token: string,
    payload: { label: string; description: string; defaultPriority: PriorityLevel }
  ) =>
    withFallback(
      () =>
        requestJson<{ category: CategoryConfig }>(
          '/api/categories',
          { method: 'POST', body: JSON.stringify(payload) },
          token
        ),
      () => localHybridEngine.createCategory(token, payload)
    ),

  updateCategory: (token: string, id: string, payload: Partial<CategoryConfig>) =>
    withFallback(
      () =>
        requestJson<{ category: CategoryConfig }>(
          `/api/categories/${encodeURIComponent(id)}`,
          { method: 'PATCH', body: JSON.stringify(payload) },
          token
        ),
      () => localHybridEngine.updateCategory(token, id, payload)
    ),

  uploadPhoto: (dataUrl: string, mimeType: string) =>
    withFallback(
      () =>
        requestJson<{ photoKey: string }>('/api/uploads', {
          method: 'POST',
          body: JSON.stringify({ dataUrl, mimeType }),
        }),
      () => localHybridEngine.uploadPhoto(dataUrl, mimeType)
    ),

  transcribeAudio: async (
    payload: {
      audioBase64: string;
      mimeType: string;
      languageHint?: string;
      roleContext?: string;
    },
    token?: string | null
  ) => {
    const hasBackend = await isBackendAvailable();
    if (!hasBackend) {
      throw new Error(
        'Server AI transcription is unavailable here. Use Browser Live Mic mode.'
      );
    }
    return requestJson<{ text: string; model: string; languageHint?: string }>(
      '/api/voice/transcribe',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  submitComplaint: (
    payload: {
      ticketType: TicketType;
      ticketReference: string;
      ticketClassLabel: string;
      trainNumber: string;
      journeyDate: string;
      coach: string;
      seatNumber?: string;
      currentStation?: string;
      issueCategory: string;
      description: string;
      photoKey?: string;
      passengerName?: string;
    },
    token?: string | null
  ) =>
    withFallback(
      () =>
        requestJson<{
          complaint: Complaint;
          updates: ComplaintUpdate[];
          assignments: Assignment[];
          assignmentHistory: AssignmentHistory[];
          trainStatus: TrainRunningStatus;
          activeOffer: Assignment | null;
        }>('/api/complaints', { method: 'POST', body: JSON.stringify(payload) }, token),
      () => localHybridEngine.submitComplaint(payload, token)
    ),

  trackComplaint: (reference: string) =>
    withFallback(
      () =>
        requestJson<{
          complaint: Complaint;
          updates: ComplaintUpdate[];
          assignments: Assignment[];
          assignmentHistory: AssignmentHistory[];
          trainStatus: TrainRunningStatus;
        }>(`/api/complaints/track/${encodeURIComponent(reference.trim().toUpperCase())}`),
      () => localHybridEngine.trackComplaint(reference)
    ),

  confirmResolved: (reference: string) =>
    withFallback(
      () =>
        requestJson<{ complaint: Complaint; updates: ComplaintUpdate[] }>(
          `/api/complaints/track/${encodeURIComponent(reference)}/confirm-resolved`,
          { method: 'POST' }
        ),
      () => localHybridEngine.confirmResolved(reference)
    ),

  cancelComplaint: (reference: string) =>
    withFallback(
      () =>
        requestJson<{ complaint: Complaint; updates: ComplaintUpdate[] }>(
          `/api/complaints/track/${encodeURIComponent(reference)}/cancel`,
          { method: 'POST' }
        ),
      () => localHybridEngine.cancelComplaint(reference)
    ),

  submitFeedback: (reference: string, rating: number, comment: string) =>
    withFallback(
      () =>
        requestJson<{ complaint: Complaint }>(
          `/api/complaints/track/${encodeURIComponent(reference)}/feedback`,
          { method: 'POST', body: JSON.stringify({ rating, comment }) }
        ),
      () => localHybridEngine.submitFeedback(reference, rating, comment)
    ),

  getMyComplaints: (token: string) =>
    withFallback(
      () => requestJson<{ complaints: Complaint[] }>('/api/complaints/my', {}, token),
      () => localHybridEngine.getMyComplaints(token)
    ),

  getNotifications: (token: string) =>
    withFallback(
      () => requestJson<{ notifications: AppNotification[] }>('/api/notifications', {}, token),
      () => localHybridEngine.getNotifications(token)
    ),

  markNotificationRead: (token: string, id: string) =>
    withFallback(
      () =>
        requestJson<{ notification: AppNotification }>(
          `/api/notifications/${encodeURIComponent(id)}/read`,
          { method: 'PATCH' },
          token
        ),
      () => localHybridEngine.markNotificationRead(token, id)
    ),

  getStaffProfile: (token: string) =>
    withFallback(
      () => requestJson<{ profile: StaffProfile }>('/api/staff/profile', {}, token),
      () => localHybridEngine.getStaffProfile(token)
    ),

  updateStaffProfile: (
    token: string,
    payload: { availability?: StaffAvailability; locationSharingEnabled?: boolean }
  ) =>
    withFallback(
      () =>
        requestJson<{ profile: StaffProfile }>(
          '/api/staff/profile',
          { method: 'PATCH', body: JSON.stringify(payload) },
          token
        ),
      () => localHybridEngine.updateStaffProfile(token, payload)
    ),

  getStaffOffers: (token: string) =>
    withFallback(
      () =>
        requestJson<{
          pendingOffers: Array<{ assignment: Assignment; complaint: Complaint }>;
          rejectedOrExpired: Array<{ assignment: Assignment; complaint: Complaint | null }>;
        }>('/api/staff/offers', {}, token),
      () => localHybridEngine.getStaffOffers(token)
    ),

  acceptStaffOffer: (token: string, assignmentId: string) =>
    withFallback(
      () =>
        requestJson<{ complaint: Complaint; assignment: Assignment; updates: ComplaintUpdate[] }>(
          `/api/staff/offers/${encodeURIComponent(assignmentId)}/accept`,
          { method: 'POST' },
          token
        ),
      () => localHybridEngine.acceptStaffOffer(token, assignmentId)
    ),

  rejectStaffOffer: (token: string, assignmentId: string, reason?: string) =>
    withFallback(
      () =>
        requestJson<{ rejected: boolean; nextOffer: Assignment | null }>(
          `/api/staff/offers/${encodeURIComponent(assignmentId)}/reject`,
          { method: 'POST', body: JSON.stringify({ reason }) },
          token
        ),
      () => localHybridEngine.rejectStaffOffer(token, assignmentId, reason)
    ),

  getStaffComplaints: (token: string) =>
    withFallback(
      () => requestJson<{ complaints: Complaint[] }>('/api/staff/complaints', {}, token),
      () => localHybridEngine.getStaffComplaints(token)
    ),

  getStaffComplaintDetail: (token: string, id: string) =>
    withFallback(
      () =>
        requestJson<{
          complaint: Complaint;
          updates: ComplaintUpdate[];
          assignmentHistory: AssignmentHistory[];
        }>(`/api/staff/complaints/${encodeURIComponent(id)}`, {}, token),
      () => localHybridEngine.getStaffComplaintDetail(token, id)
    ),

  updateStaffComplaintStatus: (
    token: string,
    id: string,
    payload: { status: ComplaintStatus; note?: string; completionPhotoKey?: string }
  ) =>
    withFallback(
      () =>
        requestJson<{
          complaint: Complaint;
          updates: ComplaintUpdate[];
          assignmentHistory: AssignmentHistory[];
        }>(
          `/api/staff/complaints/${encodeURIComponent(id)}/status`,
          { method: 'PATCH', body: JSON.stringify(payload) },
          token
        ),
      () => localHybridEngine.updateStaffComplaintStatus(token, id, payload)
    ),

  getAdminOverview: (token: string) =>
    withFallback(
      () => requestJson<{ overview: AdminOverview }>('/api/admin/overview', {}, token),
      () => localHybridEngine.getAdminOverview(token)
    ),

  getAdminComplaints: (token: string) =>
    withFallback(
      () =>
        requestJson<{
          complaints: Complaint[];
          assignments: Assignment[];
          assignmentHistory: AssignmentHistory[];
        }>('/api/admin/complaints', {}, token),
      () => localHybridEngine.getAdminComplaints(token)
    ),

  updateAdminComplaint: (
    token: string,
    id: string,
    payload: {
      assignedStaffId?: string;
      priority?: PriorityLevel;
      status?: ComplaintStatus;
      note?: string;
      retriggerSearch?: boolean;
    }
  ) =>
    withFallback(
      () =>
        requestJson<{
          complaint: Complaint;
          updates: ComplaintUpdate[];
          assignmentHistory: AssignmentHistory[];
        }>(
          `/api/admin/complaints/${encodeURIComponent(id)}`,
          { method: 'PATCH', body: JSON.stringify(payload) },
          token
        ),
      () => localHybridEngine.updateAdminComplaint(token, id, payload)
    ),

  getAdminStaff: (token: string) =>
    withFallback(
      () =>
        requestJson<{ users: User[]; staffProfiles: StaffProfile[] }>('/api/admin/staff', {}, token),
      () => localHybridEngine.getAdminStaff(token)
    ),

  createAdminStaff: (
    token: string,
    payload: {
      name: string;
      email: string;
      role: 'STAFF' | 'ADMIN';
      assignedZone?: string;
      password: string;
      staffType?: 'ONBOARD' | 'STATION';
      assignedTrainNumbers?: string[];
      assignedCoaches?: string[];
      assignedStationCode?: string;
      maximumActiveJobs?: number;
    }
  ) =>
    withFallback(
      () =>
        requestJson<{ user: User; staffProfile?: StaffProfile }>(
          '/api/admin/staff',
          { method: 'POST', body: JSON.stringify(payload) },
          token
        ),
      () => localHybridEngine.createAdminStaff(token, payload)
    ),

  updateAdminStaff: (
    token: string,
    id: string,
    payload: {
      role?: UserRole;
      active?: boolean;
      assignedZone?: string;
      staffType?: 'ONBOARD' | 'STATION';
      availability?: StaffAvailability;
      assignedTrainNumbers?: string[];
      assignedCoaches?: string[];
      assignedStationCode?: string;
      maximumActiveJobs?: number;
    }
  ) =>
    withFallback(
      () =>
        requestJson<{ user: User; staffProfile?: StaffProfile }>(
          `/api/admin/staff/${encodeURIComponent(id)}`,
          { method: 'PATCH', body: JSON.stringify(payload) },
          token
        ),
      () => localHybridEngine.updateAdminStaff(token, id, payload)
    ),

  getAdminNetwork: (token: string) =>
    withFallback(
      () =>
        requestJson<{
          trains: Train[];
          routes: TrainRoute[];
          stations: Station[];
          config: OperationalConfig;
          providerStatus: SystemStatus['providerStatus'];
        }>('/api/admin/network', {}, token),
      () => localHybridEngine.getAdminNetwork(token)
    ),

  createAdminTrain: (
    token: string,
    payload: { trainNumber: string; trainName: string; stops?: unknown[] }
  ) =>
    withFallback(
      () =>
        requestJson<{ train: Train }>(
          '/api/admin/trains',
          { method: 'POST', body: JSON.stringify(payload) },
          token
        ),
      () => localHybridEngine.createAdminTrain(token, payload)
    ),

  createAdminStation: (
    token: string,
    payload: {
      stationCode: string;
      stationName: string;
      stationTeamAvailability: boolean;
      eligibleForCleaningHalt: boolean;
    }
  ) =>
    withFallback(
      () =>
        requestJson<{ station: Station }>(
          '/api/admin/stations',
          { method: 'POST', body: JSON.stringify(payload) },
          token
        ),
      () => localHybridEngine.createAdminStation(token, payload)
    ),

  updateAdminStation: (
    token: string,
    code: string,
    payload: { stationTeamAvailability?: boolean; eligibleForCleaningHalt?: boolean }
  ) =>
    withFallback(
      () =>
        requestJson<{ station: Station }>(
          `/api/admin/stations/${encodeURIComponent(code)}`,
          { method: 'PATCH', body: JSON.stringify(payload) },
          token
        ),
      () => localHybridEngine.updateAdminStation(token, code, payload)
    ),

  updateAdminConfig: (token: string, payload: Partial<OperationalConfig>) =>
    withFallback(
      () =>
        requestJson<{ config: OperationalConfig }>(
          '/api/admin/config',
          { method: 'PATCH', body: JSON.stringify(payload) },
          token
        ),
      () => localHybridEngine.updateAdminConfig(token, payload)
    ),

  downloadAdminCsv: async (token: string) => {
    const hasBackend = await isBackendAvailable();
    if (!hasBackend) {
      return localHybridEngine.downloadAdminCsv(token);
    }
    const response = await fetch(`${API_BASE_URL}/api/admin/export`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      throw new Error('Failed to export report.');
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smartrail-clean-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
