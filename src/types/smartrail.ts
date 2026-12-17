export type UserRole = 'PASSENGER' | 'STAFF' | 'ADMIN';
export type TicketType = 'RESERVED' | 'GENERAL';
export type PriorityLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export type ComplaintStatus =
  | 'SUBMITTED'
  | 'SEARCHING_FOR_STAFF'
  | 'OFFERED_TO_STAFF'
  | 'ASSIGNED'
  | 'STAFF_PREPARING'
  | 'STAFF_APPROACHING'
  | 'CLEANING_IN_PROGRESS'
  | 'COMPLETION_SUBMITTED'
  | 'RESOLVED'
  | 'REJECTED'
  | 'UNASSIGNED'
  | 'ESCALATED'
  | 'CANCELLED';

export type StaffAvailability = 'ONLINE' | 'OFFLINE' | 'BUSY';
export type StaffType = 'ONBOARD' | 'STATION';

export type AssignmentType =
  | 'ONBOARD_SAME_COACH'
  | 'ONBOARD_NEARBY_COACH'
  | 'ONBOARD_TRAIN'
  | 'STATION_FALLBACK'
  | 'MANUAL_ADMIN';

export type OfferStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED';

export type TrainLocationType =
  | 'OFFICIAL_REPORTED'
  | 'THIRD_PARTY_REPORTED'
  | 'ESTIMATED_ROUTE'
  | 'CONSENT_GPS'
  | 'DEMONSTRATION'
  | 'UNAVAILABLE';

export type DataFreshness = 'LIVE' | 'CACHED' | 'ESTIMATED' | 'DEMONSTRATION' | 'UNAVAILABLE';

export type TrainProviderKind = 'DEMONSTRATION' | 'NTES_OFFICIAL' | 'THIRD_PARTY';

export interface NotificationPrefs {
  inApp: boolean;
  emailArchitectureReady: boolean;
  smsArchitectureReady: boolean;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  assignedZone?: string;
  active: boolean;
  notificationPrefs: NotificationPrefs;
  createdAt: string;
}

export interface StaffProfile {
  id: string;
  userId: string;
  name: string;
  email: string;
  staffType: StaffType;
  availability: StaffAvailability;
  assignedTrainNumbers: string[];
  assignedCoaches: string[];
  assignedStationId?: string;
  assignedStationCode?: string;
  maximumActiveJobs: number;
  currentActiveJobs: number;
  locationSharingEnabled: boolean;
  consentUpdatedAt?: string;
  lastConsentNote?: string;
}

export interface Station {
  id: string;
  stationCode: string;
  stationName: string;
  latitude?: number;
  longitude?: number;
  stationTeamAvailability: boolean;
  eligibleForCleaningHalt: boolean;
}

export interface RouteStop {
  stationCode: string;
  stationName: string;
  sequence: number;
  scheduledArrival: string;
  scheduledDeparture: string;
  haltMinutes: number;
  distanceKm: number;
  // Coordinates from RailCore API or station lookup table
  latitude?: number;
  longitude?: number;
  isStopping?: boolean;
}

export interface TrainRoute {
  id: string;
  trainNumber: string;
  stops: RouteStop[];
}

export interface Train {
  id: string;
  trainNumber: string;
  trainName: string;
  routeId: string;
  providerConfiguration: TrainProviderKind;
  active: boolean;
}

export interface TrainRunningStatus {
  id: string;
  trainNumber: string;
  trainName: string;
  journeyDate: string;
  routeStops: RouteStop[];
  previousStation?: string;
  reportedCurrentStation?: string;
  reportedCurrentStationCode?: string;
  nextStation?: string;
  nextStationCode?: string;
  scheduledArrival?: string;
  expectedArrival?: string;
  delayMinutes?: number;
  runningStatus: string;
  source: string;
  lastUpdatedAt: string;
  accuracyNote: string;
  dataFreshness: DataFreshness;
  locationType: TrainLocationType;
  // Live position fields (from RailCore or consent GPS)
  latitude?: number;
  longitude?: number;
  speedKmph?: number;
  progressPercent?: number;
  distanceCoveredKm?: number;
  totalDistanceKm?: number;
  etaDestination?: string;
  isCancelled?: boolean;
  isDiverted?: boolean;
  isDemoData?: boolean;
}

export interface Assignment {
  id: string;
  complaintId: string;
  staffId: string;
  staffName: string;
  assignmentType: AssignmentType;
  stationCode?: string;
  offerStatus: OfferStatus;
  offerCreatedAt: string;
  offerExpiresAt: string;
  acceptedAt?: string;
  completedAt?: string;
  rejectionReason?: string;
}

export interface AssignmentHistory {
  id: string;
  complaintId: string;
  assignmentId?: string;
  staffId?: string;
  staffName?: string;
  eventType: string;
  timestamp: string;
  remarks?: string;
}

export interface OperationalConfig {
  offerTimeoutSeconds: number;
  maximumActiveJobsDefault: number;
  prioritizeSameCoach: boolean;
  enableStationFallback: boolean;
  autoEscalateOnNoStaff: boolean;
  activeTrainProvider: TrainProviderKind;
  demonstrationMode: boolean;
  minimumStationHaltMinutes: number;
}

export interface CategoryConfig {
  id: string;
  code: string;
  label: string;
  description: string;
  defaultPriority: PriorityLevel;
  enabled: boolean;
}

export interface ComplaintUpdate {
  id: string;
  complaintId: string;
  status: ComplaintStatus;
  message: string;
  updatedBy: string;
  updatedByRole: UserRole | 'SYSTEM';
  createdAt: string;
}

export interface Complaint {
  id: string;
  complaintReference: string;
  passengerId?: string;
  passengerName: string;
  ticketType: TicketType;
  ticketFormatValid: boolean;
  ticketClassLabel: string;
  trainNumber: string;
  trainName: string;
  journeyDate: string;
  coach: string;
  seatNumber?: string;
  currentStation?: string;
  nextStation?: string;
  nextStationCode?: string;
  expectedArrival?: string;
  trainStatusSource?: string;
  trainLocationType?: TrainLocationType;
  trainDataFreshness?: DataFreshness;
  issueCategory: string;
  description: string;
  photoKey?: string;
  completionPhotoKey?: string;
  priority: PriorityLevel;
  priorityOverridden: boolean;
  status: ComplaintStatus;
  currentAssignmentId?: string;
  assignedStaffId?: string;
  assignedStaffName?: string;
  assignmentType?: AssignmentType;
  resolutionNote?: string;
  feedbackRating?: number;
  feedbackComment?: string;
  isDemoData: boolean;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  complaintId: string;
  complaintReference: string;
  message: string;
  notificationType: 'OFFER' | 'ASSIGNMENT' | 'STATUS' | 'ESCALATION' | 'SYSTEM';
  read: boolean;
  channel: 'IN_APP';
  createdAt: string;
}

export interface SystemStatus {
  mode: 'demonstration' | 'amplify';
  awsConfigured: boolean;
  demoModeNotice: string;
  providerStatus: {
    activeProvider: TrainProviderKind;
    ntesConfigured: boolean;
    thirdPartyConfigured: boolean;
  };
  notificationChannels: {
    inApp: boolean;
    email: boolean;
    sms: boolean;
  };
}

export interface AdminOverview {
  totalComplaints: number;
  openRequests: number;
  searchingRequests: number;
  assignedRequests: number;
  completedRequests: number;
  unassignedRequests: number;
  averageAssignmentSeconds: number | null;
  averageResolutionMinutes: number | null;
  onlineStaffCount: number;
  totalStaffCount: number;
  byTrain: Array<{ train: string; count: number; resolved: number }>;
  byCoach: Array<{ coach: string; count: number }>;
  byCategory: Array<{ category: string; count: number }>;
  dailyTrend: Array<{ date: string; submitted: number; resolved: number }>;
  staffPerformance: Array<{
    staffId: string;
    name: string;
    staffType: StaffType;
    availability: StaffAvailability;
    activeJobs: number;
    maxJobs: number;
    assigned: number;
    resolved: number;
    avgMinutes: number | null;
  }>;
}

export interface TrainPreset {
  number: string;
  name: string;
  route: string;
}

export const TRAIN_PRESETS: TrainPreset[] = [
  { number: '12627', name: 'Karnataka Express', route: 'SBC → NDLS' },
  { number: '12951', name: 'Mumbai Central - New Delhi Tejas Rajdhani', route: 'MMCT → NDLS' },
  { number: '22436', name: 'Varanasi - New Delhi Vande Bharat Express', route: 'BSB → NDLS' },
  { number: '12002', name: 'New Delhi - Rani Kamalapati Shatabdi', route: 'NDLS → RKMP' },
  { number: '12301', name: 'Howrah - New Delhi Rajdhani Express', route: 'HWH → NDLS' },
  { number: '12860', name: 'Gitanjali Express', route: 'HWH → CSMT' },
];

export const COACH_PRESETS = [
  'H1',
  'A1',
  'A2',
  'B1',
  'B2',
  'B3',
  'B4',
  'S1',
  'S2',
  'S3',
  'S4',
  'D1',
  'GEN-1',
  'UR-1',
];

export const VALID_STATUS_TRANSITIONS: Record<ComplaintStatus, ComplaintStatus[]> = {
  SUBMITTED: ['SEARCHING_FOR_STAFF', 'CANCELLED'],
  SEARCHING_FOR_STAFF: ['OFFERED_TO_STAFF', 'UNASSIGNED', 'ESCALATED', 'ASSIGNED', 'CANCELLED'],
  OFFERED_TO_STAFF: [
    'ASSIGNED',
    'SEARCHING_FOR_STAFF',
    'REJECTED',
    'UNASSIGNED',
    'ESCALATED',
    'CANCELLED',
  ],
  ASSIGNED: [
    'STAFF_PREPARING',
    'STAFF_APPROACHING',
    'CLEANING_IN_PROGRESS',
    'SEARCHING_FOR_STAFF',
    'ESCALATED',
    'CANCELLED',
  ],
  STAFF_PREPARING: ['STAFF_APPROACHING', 'CLEANING_IN_PROGRESS', 'ESCALATED', 'CANCELLED'],
  STAFF_APPROACHING: ['CLEANING_IN_PROGRESS', 'ESCALATED', 'CANCELLED'],
  CLEANING_IN_PROGRESS: ['COMPLETION_SUBMITTED', 'ESCALATED'],
  COMPLETION_SUBMITTED: ['RESOLVED', 'CLEANING_IN_PROGRESS', 'ESCALATED'],
  RESOLVED: [],
  REJECTED: ['SEARCHING_FOR_STAFF', 'OFFERED_TO_STAFF', 'ASSIGNED', 'UNASSIGNED', 'ESCALATED'],
  UNASSIGNED: ['ASSIGNED', 'SEARCHING_FOR_STAFF', 'OFFERED_TO_STAFF', 'ESCALATED', 'CANCELLED'],
  ESCALATED: ['ASSIGNED', 'SEARCHING_FOR_STAFF', 'OFFERED_TO_STAFF', 'RESOLVED', 'CANCELLED'],
  CANCELLED: [],
};

export function isValidStatusTransition(from: ComplaintStatus, to: ComplaintStatus): boolean {
  return VALID_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

export function classifyComplaintPriority(
  categoryCode: string,
  description: string,
  categories?: CategoryConfig[]
): PriorityLevel {
  const normalized = description.toLowerCase();
  const urgentKeywords = [
    'overflow',
    'blocked',
    'clogged',
    'vomit',
    'blood',
    'unusable',
    'broken flush',
    'leakage',
    'sewage',
    'foul',
    'stench',
    'health',
    'rodent',
    'cockroach',
    'spill',
  ];
  if (urgentKeywords.some((kw) => normalized.includes(kw))) {
    return 'HIGH';
  }
  const matched = categories?.find((c) => c.code === categoryCode);
  if (matched) {
    return matched.defaultPriority;
  }
  if (categoryCode === 'UNCLEAN_TOILET' || categoryCode === 'OVERFLOWING_DUSTBIN') {
    return 'HIGH';
  }
  if (
    categoryCode === 'DIRTY_FLOOR' ||
    categoryCode === 'GARBAGE' ||
    categoryCode === 'UNCLEAN_SEAT_BERTH' ||
    categoryCode === 'SPILLED_FOOD_LIQUID' ||
    categoryCode === 'UNCLEAN_WASHBASIN' ||
    categoryCode === 'BAD_SMELL'
  ) {
    return 'MEDIUM';
  }
  return 'LOW';
}

export function validateTicketReferenceFormat(
  ticketType: TicketType,
  rawReference: string
): { valid: boolean; reason?: string } {
  const trimmed = rawReference.trim().toUpperCase();
  if (ticketType === 'RESERVED') {
    if (!/^\d{10}$/.test(trimmed)) {
      return {
        valid: false,
        reason: 'Reserved PNR must be exactly 10 digits (format check only).',
      };
    }
    return { valid: true };
  }
  if (trimmed.length < 5 || trimmed.length > 24 || !/^[A-Z0-9-]+$/.test(trimmed)) {
    return {
      valid: false,
      reason: 'Enter a valid UTS / RailOne / Unreserved reference (5–24 alphanumeric characters).',
    };
  }
  return { valid: true };
}

export function validateCoachIdentifier(coach: string): boolean {
  const cleaned = coach.trim().toUpperCase();
  return /^(H[1-2]|A[1-5]|B[1-9]|B1[0-5]|M[1-6]|S[1-9]|S1[0-5]|D[1-9]|E[1-4]|C[1-9]|GEN(-\d+)?|UR(-\d+)?|SLR|GS)$/.test(
    cleaned
  );
}

export function parseCoachQrPayload(payload: string): {
  trainNumber?: string;
  coach?: string;
  seatNumber?: string;
} | null {
  const trimmed = payload.trim();
  if (trimmed.toUpperCase().startsWith('SMARTRAIL:')) {
    const parts = trimmed.split(':');
    if (parts.length >= 3) {
      return {
        trainNumber: parts[1]?.replace(/\D/g, '').slice(0, 5),
        coach: parts[2]?.toUpperCase().slice(0, 8),
        seatNumber: parts[3]?.toUpperCase().slice(0, 8),
      };
    }
  }
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (typeof parsed.train === 'string' && typeof parsed.coach === 'string') {
      return {
        trainNumber: parsed.train.replace(/\D/g, '').slice(0, 5),
        coach: parsed.coach.toUpperCase().slice(0, 8),
        seatNumber: typeof parsed.seat === 'string' ? parsed.seat.toUpperCase().slice(0, 8) : undefined,
      };
    }
  } catch {
    // Ignore invalid JSON
  }
  return null;
}

export function getStatusLabel(status: ComplaintStatus): string {
  switch (status) {
    case 'SUBMITTED':
      return 'Submitted';
    case 'SEARCHING_FOR_STAFF':
      return 'Searching for Staff';
    case 'OFFERED_TO_STAFF':
      return 'Offered to Staff';
    case 'ASSIGNED':
      return 'Assigned';
    case 'STAFF_PREPARING':
      return 'Staff Preparing';
    case 'STAFF_APPROACHING':
      return 'Staff Approaching Coach';
    case 'CLEANING_IN_PROGRESS':
      return 'Cleaning in Progress';
    case 'COMPLETION_SUBMITTED':
      return 'Completion Submitted';
    case 'RESOLVED':
      return 'Resolved';
    case 'REJECTED':
      return 'Offer Rejected';
    case 'UNASSIGNED':
      return 'Unassigned';
    case 'ESCALATED':
      return 'Escalated to Admin';
    case 'CANCELLED':
      return 'Cancelled';
  }
}

export function getPriorityLabel(priority: PriorityLevel): string {
  switch (priority) {
    case 'HIGH':
      return 'High Priority';
    case 'MEDIUM':
      return 'Medium Priority';
    case 'LOW':
      return 'Low Priority';
  }
}

export function getLocationTypeLabel(locationType?: TrainLocationType): string {
  switch (locationType) {
    case 'OFFICIAL_REPORTED':
      return 'Official Reported Running Status';
    case 'THIRD_PARTY_REPORTED':
      return 'Third-Party Reported Running Status';
    case 'ESTIMATED_ROUTE':
      return 'Estimated Route Position';
    case 'CONSENT_GPS':
      return 'Consent-Based GPS Location';
    case 'DEMONSTRATION':
      return 'Demonstration Location';
    default:
      return 'Location Unavailable';
  }
}
