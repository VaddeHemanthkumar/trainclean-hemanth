import {
  classifyComplaintPriority,
  getStatusLabel,
  isValidStatusTransition,
  validateCoachIdentifier,
  validateTicketReferenceFormat,
  type AdminOverview,
  type AppNotification,
  type Assignment,
  type AssignmentHistory,
  type AssignmentType,
  type CategoryConfig,
  type Complaint,
  type ComplaintStatus,
  type ComplaintUpdate,
  type OperationalConfig,
  type PriorityLevel,
  type StaffAvailability,
  type StaffProfile,
  type Station,
  type SystemStatus,
  type TicketType,
  type Train,
  type TrainRoute,
  type TrainRunningStatus,
  type User,
  type UserRole,
} from '../types/smartrail';

export interface LocalRealtimeEvent {
  type:
    | 'connected'
    | 'complaint:created'
    | 'complaint:updated'
    | 'offer:created'
    | 'offer:updated'
    | 'notification:created';
  complaintId?: string;
  staffId?: string;
  userId?: string;
  payload?: unknown;
  timestamp: string;
}

type Listener = (evt: LocalRealtimeEvent) => void;

const STORAGE_KEY = 'smartrail_clean_standalone_db_v2';
const PHOTO_STORAGE_KEY = 'smartrail_clean_standalone_photos_v1';
const CHANNEL_NAME = 'smartrail-clean-realtime-v2';

const listeners = new Set<Listener>();
let broadcastChannel: BroadcastChannel | null = null;
const memoryPhotos = new Map<string, string>();
const activeTimers = new Map<string, ReturnType<typeof setTimeout>>();
const claimMutex = new Set<string>();

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!broadcastChannel) {
    broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    broadcastChannel.onmessage = (msg) => {
      const evt = msg.data as LocalRealtimeEvent;
      if (evt && evt.type) {
        for (const fn of listeners) fn(evt);
      }
    };
  }
  return broadcastChannel;
}

export function subscribeLocalRealtime(fn: Listener): () => void {
  getBroadcastChannel();
  listeners.add(fn);
  fn({ type: 'connected', timestamp: new Date().toISOString() });
  return () => {
    listeners.delete(fn);
  };
}

function emitRealtime(event: Omit<LocalRealtimeEvent, 'timestamp'>) {
  const full: LocalRealtimeEvent = { ...event, timestamp: new Date().toISOString() };
  for (const fn of listeners) {
    fn(full);
  }
  try {
    getBroadcastChannel()?.postMessage(full);
  } catch {
    // Ignore BroadcastChannel serialization issues
  }
}

interface StoredLocalUser extends User {
  password: string;
}

interface StandaloneDb {
  schemaVersion: number;
  users: StoredLocalUser[];
  staffProfiles: StaffProfile[];
  trains: Train[];
  stations: Station[];
  routes: TrainRoute[];
  categories: CategoryConfig[];
  complaints: Complaint[];
  assignments: Assignment[];
  assignmentHistories: AssignmentHistory[];
  updates: ComplaintUpdate[];
  notifications: AppNotification[];
  operationalConfig: OperationalConfig;
}

function uid(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function createSeedState(): StandaloneDb {
  const now = Date.now();
  const isoAgo = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const dayStr = (daysAgo: number) =>
    new Date(now - daysAgo * 86_400_000).toISOString().slice(0, 10);

  const stations: Station[] = [
    { id: 'stn-sbc', stationCode: 'SBC', stationName: 'KSR Bengaluru City Jn', latitude: 12.9784, longitude: 77.5714, stationTeamAvailability: true, eligibleForCleaningHalt: true },
    { id: 'stn-bpl', stationCode: 'BPL', stationName: 'Bhopal Jn', latitude: 23.2689, longitude: 77.4134, stationTeamAvailability: true, eligibleForCleaningHalt: true },
    { id: 'stn-vglj', stationCode: 'VGLJ', stationName: 'Virangana Lakshmibai Jhansi Jn', latitude: 25.4392, longitude: 78.5567, stationTeamAvailability: true, eligibleForCleaningHalt: true },
    { id: 'stn-agc', stationCode: 'AGC', stationName: 'Agra Cantt', latitude: 27.1578, longitude: 77.9899, stationTeamAvailability: true, eligibleForCleaningHalt: true },
    { id: 'stn-ndls', stationCode: 'NDLS', stationName: 'New Delhi', latitude: 28.6429, longitude: 77.2191, stationTeamAvailability: true, eligibleForCleaningHalt: true },
    { id: 'stn-brc', stationCode: 'BRC', stationName: 'Vadodara Jn', latitude: 22.3106, longitude: 73.1812, stationTeamAvailability: true, eligibleForCleaningHalt: true },
    { id: 'stn-kota', stationCode: 'KOTA', stationName: 'Kota Jn', latitude: 25.2233, longitude: 75.8814, stationTeamAvailability: true, eligibleForCleaningHalt: true },
    { id: 'stn-cnb', stationCode: 'CNB', stationName: 'Kanpur Central', latitude: 26.4538, longitude: 80.3511, stationTeamAvailability: true, eligibleForCleaningHalt: true },
    { id: 'stn-pryj', stationCode: 'PRYJ', stationName: 'Prayagraj Jn', latitude: 25.4448, longitude: 81.8303, stationTeamAvailability: true, eligibleForCleaningHalt: true },
    { id: 'stn-gaya', stationCode: 'GAYA', stationName: 'Gaya Jn', latitude: 24.8054, longitude: 84.9994, stationTeamAvailability: false, eligibleForCleaningHalt: false },
    { id: 'stn-ddu', stationCode: 'DDU', stationName: 'Pt. Deen Dayal Upadhyaya Jn', latitude: 25.2804, longitude: 83.1205, stationTeamAvailability: true, eligibleForCleaningHalt: true },
  ];

  const routes: TrainRoute[] = [
    {
      id: 'rte-12627',
      trainNumber: '12627',
      stops: [
        { stationCode: 'SBC', stationName: 'KSR Bengaluru City Jn', sequence: 1, scheduledArrival: '19:20', scheduledDeparture: '19:20', haltMinutes: 0, distanceKm: 0 },
        { stationCode: 'BPL', stationName: 'Bhopal Jn', sequence: 2, scheduledArrival: '21:15', scheduledDeparture: '21:25', haltMinutes: 10, distanceKm: 1698 },
        { stationCode: 'VGLJ', stationName: 'Virangana Lakshmibai Jhansi Jn', sequence: 3, scheduledArrival: '01:05', scheduledDeparture: '01:13', haltMinutes: 8, distanceKm: 1990 },
        { stationCode: 'AGC', stationName: 'Agra Cantt', sequence: 4, scheduledArrival: '04:02', scheduledDeparture: '04:07', haltMinutes: 5, distanceKm: 2206 },
        { stationCode: 'NDLS', stationName: 'New Delhi', sequence: 5, scheduledArrival: '09:00', scheduledDeparture: '09:00', haltMinutes: 0, distanceKm: 2401 },
      ],
    },
    {
      id: 'rte-12951',
      trainNumber: '12951',
      stops: [
        { stationCode: 'MMCT', stationName: 'Mumbai Central', sequence: 1, scheduledArrival: '17:00', scheduledDeparture: '17:00', haltMinutes: 0, distanceKm: 0 },
        { stationCode: 'BRC', stationName: 'Vadodara Jn', sequence: 2, scheduledArrival: '21:05', scheduledDeparture: '21:15', haltMinutes: 10, distanceKm: 392 },
        { stationCode: 'KOTA', stationName: 'Kota Jn', sequence: 3, scheduledArrival: '03:15', scheduledDeparture: '03:25', haltMinutes: 10, distanceKm: 920 },
        { stationCode: 'NDLS', stationName: 'New Delhi', sequence: 4, scheduledArrival: '08:32', scheduledDeparture: '08:32', haltMinutes: 0, distanceKm: 1386 },
      ],
    },
    {
      id: 'rte-22436',
      trainNumber: '22436',
      stops: [
        { stationCode: 'BSB', stationName: 'Varanasi Jn', sequence: 1, scheduledArrival: '15:00', scheduledDeparture: '15:00', haltMinutes: 0, distanceKm: 0 },
        { stationCode: 'PRYJ', stationName: 'Prayagraj Jn', sequence: 2, scheduledArrival: '16:30', scheduledDeparture: '16:35', haltMinutes: 5, distanceKm: 124 },
        { stationCode: 'CNB', stationName: 'Kanpur Central', sequence: 3, scheduledArrival: '18:30', scheduledDeparture: '18:35', haltMinutes: 5, distanceKm: 318 },
        { stationCode: 'NDLS', stationName: 'New Delhi', sequence: 4, scheduledArrival: '23:00', scheduledDeparture: '23:00', haltMinutes: 0, distanceKm: 759 },
      ],
    },
    {
      id: 'rte-12301',
      trainNumber: '12301',
      stops: [
        { stationCode: 'HWH', stationName: 'Howrah Jn', sequence: 1, scheduledArrival: '16:50', scheduledDeparture: '16:50', haltMinutes: 0, distanceKm: 0 },
        { stationCode: 'GAYA', stationName: 'Gaya Jn', sequence: 2, scheduledArrival: '22:35', scheduledDeparture: '22:38', haltMinutes: 3, distanceKm: 458 },
        { stationCode: 'DDU', stationName: 'Pt. Deen Dayal Upadhyaya Jn', sequence: 3, scheduledArrival: '00:45', scheduledDeparture: '00:55', haltMinutes: 10, distanceKm: 661 },
        { stationCode: 'CNB', stationName: 'Kanpur Central', sequence: 4, scheduledArrival: '04:45', scheduledDeparture: '04:50', haltMinutes: 5, distanceKm: 1008 },
        { stationCode: 'NDLS', stationName: 'New Delhi', sequence: 5, scheduledArrival: '10:05', scheduledDeparture: '10:05', haltMinutes: 0, distanceKm: 1451 },
      ],
    },
  ];

  const trains: Train[] = [
    { id: 'trn-12627', trainNumber: '12627', trainName: 'Karnataka Express', routeId: 'rte-12627', providerConfiguration: 'DEMONSTRATION', active: true },
    { id: 'trn-12951', trainNumber: '12951', trainName: 'Mumbai Central - New Delhi Tejas Rajdhani', routeId: 'rte-12951', providerConfiguration: 'DEMONSTRATION', active: true },
    { id: 'trn-22436', trainNumber: '22436', trainName: 'Varanasi - New Delhi Vande Bharat Express', routeId: 'rte-22436', providerConfiguration: 'DEMONSTRATION', active: true },
    { id: 'trn-12301', trainNumber: '12301', trainName: 'Howrah - New Delhi Rajdhani Express', routeId: 'rte-12301', providerConfiguration: 'DEMONSTRATION', active: true },
  ];

  const categories: CategoryConfig[] = [
    { id: 'cat-toilet', code: 'UNCLEAN_TOILET', label: 'Unclean Toilet', description: 'Soiled toilet floor, blocked commode, broken flush, or water unavailability.', defaultPriority: 'HIGH', enabled: true },
    { id: 'cat-floor', code: 'DIRTY_FLOOR', label: 'Dirty Coach Floor', description: 'Mud, footprints, wet vestibule, or soiled walkway flooring inside coach.', defaultPriority: 'MEDIUM', enabled: true },
    { id: 'cat-garbage', code: 'GARBAGE', label: 'Garbage Inside Coach', description: 'Accumulated wrappers, meal trays, bottles, or litter near doorways or aisles.', defaultPriority: 'MEDIUM', enabled: true },
    { id: 'cat-seat', code: 'UNCLEAN_SEAT_BERTH', label: 'Unclean Seat or Berth', description: 'Stained seat cover, crumbs, or soiled berth surface requiring sanitization.', defaultPriority: 'MEDIUM', enabled: true },
    { id: 'cat-bin', code: 'OVERFLOWING_DUSTBIN', label: 'Overflowing Dustbin', description: 'Vestibule or compartment waste bin full and spilling onto the walkway.', defaultPriority: 'HIGH', enabled: true },
    { id: 'cat-spill', code: 'SPILLED_FOOD_LIQUID', label: 'Spilled Food or Liquid', description: 'Tea, coffee, curry, or beverage spill creating slip or hygiene hazards.', defaultPriority: 'HIGH', enabled: true },
    { id: 'cat-washbasin', code: 'UNCLEAN_WASHBASIN', label: 'Unclean Washbasin', description: 'Clogged sink drain, soap residue on counter, or wet floor near basin.', defaultPriority: 'MEDIUM', enabled: true },
    { id: 'cat-other', code: 'OTHER_CLEANLINESS', label: 'Other Cleanliness Issue', description: 'Bad odour, window stain, or general hygiene observation.', defaultPriority: 'LOW', enabled: true },
  ];

  const demoPass = 'SmartRailDemo#2026';
  const users: StoredLocalUser[] = [
    { id: 'usr-passenger-1', name: 'Arjun Mehta', email: 'passenger@smartrail.demo', role: 'PASSENGER', active: true, notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false }, createdAt: isoAgo(12000), password: demoPass },
    { id: 'usr-staff-1', name: 'Ramesh Kumar', email: 'staff@smartrail.demo', role: 'STAFF', assignedZone: 'Onboard Team · Trains 12627, 12951, 22436', active: true, notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false }, createdAt: isoAgo(24000), password: demoPass },
    { id: 'usr-staff-2', name: 'Priya Nair', email: 'priya.staff@smartrail.demo', role: 'STAFF', assignedZone: 'Onboard Backup · Trains 12627, 12951', active: true, notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false }, createdAt: isoAgo(22000), password: demoPass },
    { id: 'usr-staff-3', name: 'Vikram Singh', email: 'vikram.staff@smartrail.demo', role: 'STAFF', assignedZone: 'Onboard Team · Trains 12627, 12301', active: true, notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false }, createdAt: isoAgo(21000), password: demoPass },
    { id: 'usr-staff-4', name: 'Kiran Patel', email: 'kiran.station@smartrail.demo', role: 'STAFF', assignedZone: 'Station Cleaning Team · Jhansi (VGLJ)', active: true, notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false }, createdAt: isoAgo(20000), password: demoPass },
    { id: 'usr-staff-5', name: 'Deepak Verma', email: 'deepak.station@smartrail.demo', role: 'STAFF', assignedZone: 'Station Cleaning Team · Kota (KOTA) & DDU', active: true, notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false }, createdAt: isoAgo(19500), password: demoPass },
    { id: 'usr-admin-1', name: 'Ananya Sharma', email: 'admin@smartrail.demo', role: 'ADMIN', assignedZone: 'National Operations Control', active: true, notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false }, createdAt: isoAgo(30000), password: demoPass },
  ];

  const staffProfiles: StaffProfile[] = [
    { id: 'stf-1', userId: 'usr-staff-1', name: 'Ramesh Kumar', email: 'staff@smartrail.demo', staffType: 'ONBOARD', availability: 'ONLINE', assignedTrainNumbers: ['12627', '12951', '22436'], assignedCoaches: ['S4', 'B2', 'A1'], maximumActiveJobs: 3, currentActiveJobs: 1, locationSharingEnabled: false },
    { id: 'stf-2', userId: 'usr-staff-2', name: 'Priya Nair', email: 'priya.staff@smartrail.demo', staffType: 'ONBOARD', availability: 'ONLINE', assignedTrainNumbers: ['12627', '12951'], assignedCoaches: ['S3', 'S5', 'B1', 'B3'], maximumActiveJobs: 3, currentActiveJobs: 1, locationSharingEnabled: false },
    { id: 'stf-3', userId: 'usr-staff-3', name: 'Vikram Singh', email: 'vikram.staff@smartrail.demo', staffType: 'ONBOARD', availability: 'ONLINE', assignedTrainNumbers: ['12627', '12301'], assignedCoaches: ['S1', 'S2', 'B3'], maximumActiveJobs: 3, currentActiveJobs: 0, locationSharingEnabled: false },
    { id: 'stf-4', userId: 'usr-staff-4', name: 'Kiran Patel', email: 'kiran.station@smartrail.demo', staffType: 'STATION', availability: 'ONLINE', assignedTrainNumbers: [], assignedCoaches: [], assignedStationId: 'stn-vglj', assignedStationCode: 'VGLJ', maximumActiveJobs: 4, currentActiveJobs: 0, locationSharingEnabled: false },
    { id: 'stf-5', userId: 'usr-staff-5', name: 'Deepak Verma', email: 'deepak.station@smartrail.demo', staffType: 'STATION', availability: 'ONLINE', assignedTrainNumbers: [], assignedCoaches: [], assignedStationId: 'stn-kota', assignedStationCode: 'KOTA', maximumActiveJobs: 4, currentActiveJobs: 0, locationSharingEnabled: false },
  ];

  const complaints: Complaint[] = [
    {
      id: 'cmp-demo-101',
      complaintReference: 'SRC-20261216-10421',
      passengerId: 'usr-passenger-1',
      passengerName: 'Arjun Mehta',
      ticketType: 'RESERVED',
      ticketFormatValid: true,
      ticketClassLabel: '3AC (Three Tier AC)',
      trainNumber: '12951',
      trainName: 'Mumbai Central - New Delhi Tejas Rajdhani',
      journeyDate: dayStr(0),
      coach: 'B2',
      seatNumber: '42',
      currentStation: 'Vadodara Jn (BRC)',
      nextStation: 'Kota Jn (KOTA)',
      nextStationCode: 'KOTA',
      expectedArrival: '03:27 (+12m)',
      trainStatusSource: 'SmartRail Demonstration Provider',
      trainLocationType: 'DEMONSTRATION',
      trainDataFreshness: 'DEMONSTRATION',
      issueCategory: 'UNCLEAN_WASHBASIN',
      description: 'Washbasin near B2 doorway has soap residue and water pooling around the mat.',
      photoKey: 'demo-washbasin',
      priority: 'MEDIUM',
      priorityOverridden: false,
      status: 'CLEANING_IN_PROGRESS',
      currentAssignmentId: 'asg-demo-101',
      assignedStaffId: 'usr-staff-1',
      assignedStaffName: 'Ramesh Kumar',
      assignmentType: 'ONBOARD_SAME_COACH',
      isDemoData: true,
      createdAt: isoAgo(95),
      updatedAt: isoAgo(22),
    },
    {
      id: 'cmp-demo-102',
      complaintReference: 'SRC-20261216-10894',
      passengerId: 'usr-passenger-1',
      passengerName: 'Arjun Mehta',
      ticketType: 'RESERVED',
      ticketFormatValid: true,
      ticketClassLabel: '2AC (Two Tier AC)',
      trainNumber: '22436',
      trainName: 'Varanasi - New Delhi Vande Bharat Express',
      journeyDate: dayStr(1),
      coach: 'A1',
      seatNumber: '18',
      currentStation: 'Prayagraj Jn (PRYJ)',
      nextStation: 'Kanpur Central (CNB)',
      nextStationCode: 'CNB',
      expectedArrival: '18:30 (On Time)',
      trainStatusSource: 'SmartRail Demonstration Provider',
      trainLocationType: 'DEMONSTRATION',
      trainDataFreshness: 'DEMONSTRATION',
      issueCategory: 'OVERFLOWING_DUSTBIN',
      description: 'Vestibule dustbin near coach A1 entrance is overflowing onto the floor.',
      photoKey: 'demo-dustbin',
      priority: 'HIGH',
      priorityOverridden: false,
      status: 'RESOLVED',
      currentAssignmentId: 'asg-demo-102',
      assignedStaffId: 'usr-staff-1',
      assignedStaffName: 'Ramesh Kumar',
      assignmentType: 'ONBOARD_SAME_COACH',
      resolutionNote: 'Dustbin cleared, liner replaced, and doorway floor sanitized prior to Kanpur halt.',
      feedbackRating: 5,
      feedbackComment: 'Resolved within 25 minutes. Thank you to the onboard team.',
      isDemoData: true,
      createdAt: isoAgo(1620),
      updatedAt: isoAgo(1590),
      resolvedAt: isoAgo(1590),
    },
    {
      id: 'cmp-demo-103',
      complaintReference: 'SRC-20261216-11203',
      passengerName: 'Meera Krishnan',
      ticketType: 'RESERVED',
      ticketFormatValid: true,
      ticketClassLabel: 'Sleeper Class (SL)',
      trainNumber: '12627',
      trainName: 'Karnataka Express',
      journeyDate: dayStr(0),
      coach: 'S3',
      seatNumber: '27',
      currentStation: 'Bhopal Jn (BPL)',
      nextStation: 'Virangana Lakshmibai Jhansi Jn (VGLJ)',
      nextStationCode: 'VGLJ',
      expectedArrival: '01:20 (+15m)',
      trainStatusSource: 'SmartRail Demonstration Provider',
      trainLocationType: 'DEMONSTRATION',
      trainDataFreshness: 'DEMONSTRATION',
      issueCategory: 'UNCLEAN_TOILET',
      description: 'Western toilet at rear end of S3 has blocked drainage and water overflow.',
      priority: 'HIGH',
      priorityOverridden: false,
      status: 'ASSIGNED',
      currentAssignmentId: 'asg-demo-103',
      assignedStaffId: 'usr-staff-2',
      assignedStaffName: 'Priya Nair',
      assignmentType: 'ONBOARD_SAME_COACH',
      isDemoData: true,
      createdAt: isoAgo(58),
      updatedAt: isoAgo(34),
    },
    {
      id: 'cmp-demo-104',
      complaintReference: 'SRC-20261216-11567',
      passengerName: 'Sanjay Gupta',
      ticketType: 'GENERAL',
      ticketFormatValid: true,
      ticketClassLabel: 'General / Unreserved',
      trainNumber: '12301',
      trainName: 'Howrah - New Delhi Rajdhani Express',
      journeyDate: dayStr(0),
      coach: 'GEN-1',
      currentStation: 'Gaya Jn (GAYA)',
      nextStation: 'Pt. Deen Dayal Upadhyaya Jn (DDU)',
      nextStationCode: 'DDU',
      expectedArrival: '00:50 (+5m)',
      trainStatusSource: 'SmartRail Demonstration Provider',
      trainLocationType: 'DEMONSTRATION',
      trainDataFreshness: 'DEMONSTRATION',
      issueCategory: 'DIRTY_FLOOR',
      description: 'Tea spill and snack wrappers near the entry corridor require mopping.',
      priority: 'MEDIUM',
      priorityOverridden: false,
      status: 'UNASSIGNED',
      isDemoData: true,
      createdAt: isoAgo(18),
      updatedAt: isoAgo(18),
    },
  ];

  const assignments: Assignment[] = [
    { id: 'asg-demo-101', complaintId: 'cmp-demo-101', staffId: 'usr-staff-1', staffName: 'Ramesh Kumar', assignmentType: 'ONBOARD_SAME_COACH', offerStatus: 'ACCEPTED', offerCreatedAt: isoAgo(94), offerExpiresAt: isoAgo(93), acceptedAt: isoAgo(94) },
    { id: 'asg-demo-102', complaintId: 'cmp-demo-102', staffId: 'usr-staff-1', staffName: 'Ramesh Kumar', assignmentType: 'ONBOARD_SAME_COACH', offerStatus: 'ACCEPTED', offerCreatedAt: isoAgo(1619), offerExpiresAt: isoAgo(1618), acceptedAt: isoAgo(1619), completedAt: isoAgo(1590) },
    { id: 'asg-demo-103', complaintId: 'cmp-demo-103', staffId: 'usr-staff-2', staffName: 'Priya Nair', assignmentType: 'ONBOARD_SAME_COACH', offerStatus: 'ACCEPTED', offerCreatedAt: isoAgo(57), offerExpiresAt: isoAgo(56), acceptedAt: isoAgo(34) },
  ];

  const assignmentHistories: AssignmentHistory[] = [
    { id: 'hist-101-1', complaintId: 'cmp-demo-101', assignmentId: 'asg-demo-101', staffId: 'usr-staff-1', staffName: 'Ramesh Kumar', eventType: 'OFFER_ACCEPTED', timestamp: isoAgo(94), remarks: 'Matched as onboard staff assigned to Train 12951 Coach B2.' },
    { id: 'hist-103-1', complaintId: 'cmp-demo-103', assignmentId: 'asg-demo-103', staffId: 'usr-staff-2', staffName: 'Priya Nair', eventType: 'OFFER_ACCEPTED', timestamp: isoAgo(34), remarks: 'Matched as onboard staff assigned to Train 12627 Coach S3.' },
  ];

  const updates: ComplaintUpdate[] = [
    { id: 'upd-101-1', complaintId: 'cmp-demo-101', status: 'SUBMITTED', message: 'Request submitted for Train 12951, Coach B2.', updatedBy: 'Arjun Mehta', updatedByRole: 'PASSENGER', createdAt: isoAgo(95) },
    { id: 'upd-101-2', complaintId: 'cmp-demo-101', status: 'ASSIGNED', message: 'Assigned to onboard cleaning staff Ramesh Kumar.', updatedBy: 'Assignment Engine', updatedByRole: 'SYSTEM', createdAt: isoAgo(94) },
    { id: 'upd-101-3', complaintId: 'cmp-demo-101', status: 'CLEANING_IN_PROGRESS', message: 'Ramesh Kumar started cleaning Coach B2 washbasin.', updatedBy: 'Ramesh Kumar', updatedByRole: 'STAFF', createdAt: isoAgo(22) },
    { id: 'upd-102-1', complaintId: 'cmp-demo-102', status: 'SUBMITTED', message: 'Complaint submitted for overflowing dustbin in Coach A1.', updatedBy: 'Arjun Mehta', updatedByRole: 'PASSENGER', createdAt: isoAgo(1620) },
    { id: 'upd-102-2', complaintId: 'cmp-demo-102', status: 'RESOLVED', message: 'Dustbin cleared, liner replaced, and doorway floor sanitized prior to Kanpur halt.', updatedBy: 'Ramesh Kumar', updatedByRole: 'STAFF', createdAt: isoAgo(1590) },
    { id: 'upd-103-1', complaintId: 'cmp-demo-103', status: 'ASSIGNED', message: 'Assigned to onboard staff Priya Nair (Coach S3).', updatedBy: 'Assignment Engine', updatedByRole: 'SYSTEM', createdAt: isoAgo(34) },
  ];

  const notifications: AppNotification[] = [
    { id: 'ntf-101', userId: 'usr-passenger-1', complaintId: 'cmp-demo-101', complaintReference: 'SRC-20261216-10421', message: 'Cleaning in progress for Coach B2 (Train 12951) by Ramesh Kumar.', notificationType: 'STATUS', read: false, channel: 'IN_APP', createdAt: isoAgo(22) },
  ];

  return {
    schemaVersion: 2,
    users,
    staffProfiles,
    trains,
    stations,
    routes,
    categories,
    complaints,
    assignments,
    assignmentHistories,
    updates,
    notifications,
    operationalConfig: {
      offerTimeoutSeconds: 30,
      maximumActiveJobsDefault: 3,
      prioritizeSameCoach: true,
      enableStationFallback: true,
      autoEscalateOnNoStaff: true,
      activeTrainProvider: 'DEMONSTRATION',
      demonstrationMode: true,
      minimumStationHaltMinutes: 5,
    },
  };
}

let inMemoryDb: StandaloneDb | null = null;

function loadDb(): StandaloneDb {
  if (typeof window === 'undefined') {
    if (!inMemoryDb) inMemoryDb = createSeedState();
    return inMemoryDb;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StandaloneDb>;
      if (parsed && parsed.schemaVersion === 2 && Array.isArray(parsed.users)) {
        inMemoryDb = parsed as StandaloneDb;
        return inMemoryDb;
      }
    }
  } catch {
    // Fallback to fresh seed state
  }
  const seeded = createSeedState();
  saveDb(seeded);
  return seeded;
}

function saveDb(db: StandaloneDb) {
  inMemoryDb = db;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // Ignore storage quota errors
    }
  }
}

function sanitizeUser(u: StoredLocalUser): User {
  const { password: _omit, ...safe } = u;
  return safe;
}

function signLocalToken(user: User): string {
  return `local:${user.id}:${user.role}`;
}

function requireUser(db: StandaloneDb, token?: string | null, roles?: UserRole[]): User {
  if (!token || !token.startsWith('local:')) {
    throw new Error('Authentication required.');
  }
  const [, userId] = token.split(':');
  const found = db.users.find((u) => u.id === userId && u.active);
  if (!found) {
    throw new Error('Session expired or invalid.');
  }
  if (roles && !roles.includes(found.role)) {
    throw new Error('Access denied for your account role.');
  }
  return sanitizeUser(found);
}

const DEMO_SNAPSHOT_BY_TRAIN: Record<
  string,
  { reportedCode: string; delayMinutes: number; statusLabel: string }
> = {
  '12627': { reportedCode: 'BPL', delayMinutes: 15, statusLabel: 'Running 15 min late · Departed Bhopal Jn' },
  '12951': { reportedCode: 'BRC', delayMinutes: 12, statusLabel: 'Running 12 min late · Departed Vadodara Jn' },
  '22436': { reportedCode: 'PRYJ', delayMinutes: 0, statusLabel: 'On Time · Departed Prayagraj Jn' },
  '12301': { reportedCode: 'GAYA', delayMinutes: 5, statusLabel: 'Running 5 min late · Departed Gaya Jn' },
};

function addMinutesToTime(hhmm: string, deltaMinutes: number): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const total = (((h * 60 + m + deltaMinutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function computeNextStation(
  stops: TrainRoute['stops'],
  currentCode?: string
): { nextStop: TrainRoute['stops'][number] | null; upcomingCodes: string[] } {
  if (!stops || stops.length === 0) return { nextStop: null, upcomingCodes: [] };
  const sorted = [...stops].sort((a, b) => a.sequence - b.sequence);
  if (!currentCode) return { nextStop: sorted[0], upcomingCodes: sorted.map((s) => s.stationCode) };
  const idx = sorted.findIndex((s) => s.stationCode.toUpperCase() === currentCode.toUpperCase());
  if (idx === -1) return { nextStop: sorted[0], upcomingCodes: sorted.map((s) => s.stationCode) };
  if (idx + 1 >= sorted.length) return { nextStop: null, upcomingCodes: [] };
  return { nextStop: sorted[idx + 1], upcomingCodes: sorted.slice(idx + 1).map((s) => s.stationCode) };
}

function getLocalTrainStatus(db: StandaloneDb, trainNumber: string, journeyDate: string): TrainRunningStatus {
  const cleanTrain = trainNumber.trim();
  const train = db.trains.find((t) => t.trainNumber === cleanTrain);
  const route = db.routes.find((r) => r.trainNumber === cleanTrain);
  const nowIso = new Date().toISOString();

  if (!train || !route || route.stops.length === 0) {
    return {
      id: `ts-${cleanTrain}-${journeyDate}`,
      trainNumber: cleanTrain,
      trainName: train?.trainName ?? `Train ${cleanTrain}`,
      journeyDate,
      routeStops: route?.stops ?? [],
      runningStatus: 'Train running status unavailable',
      source: 'No Configured Route / Provider',
      lastUpdatedAt: nowIso,
      accuracyNote: 'No live provider data or route schedule is configured for this train.',
      dataFreshness: 'UNAVAILABLE',
      locationType: 'UNAVAILABLE',
    };
  }

  const snap = DEMO_SNAPSHOT_BY_TRAIN[cleanTrain] ?? {
    reportedCode: route.stops[0].stationCode,
    delayMinutes: 0,
    statusLabel: `Scheduled · Departed ${route.stops[0].stationName}`,
  };
  const currentStop = route.stops.find((s) => s.stationCode === snap.reportedCode) ?? route.stops[0];
  const { nextStop } = computeNextStation(route.stops, currentStop.stationCode);
  const expected = nextStop
    ? snap.delayMinutes > 0
      ? `${addMinutesToTime(nextStop.scheduledArrival, snap.delayMinutes)} (+${snap.delayMinutes}m)`
      : `${nextStop.scheduledArrival} (On Time)`
    : undefined;

  return {
    id: `ts-${cleanTrain}-${journeyDate}`,
    trainNumber: cleanTrain,
    trainName: train.trainName,
    journeyDate,
    routeStops: route.stops,
    reportedCurrentStation: `${currentStop.stationName} (${currentStop.stationCode})`,
    reportedCurrentStationCode: currentStop.stationCode,
    nextStation: nextStop ? `${nextStop.stationName} (${nextStop.stationCode})` : undefined,
    nextStationCode: nextStop?.stationCode,
    scheduledArrival: nextStop?.scheduledArrival,
    expectedArrival: expected,
    delayMinutes: snap.delayMinutes,
    runningStatus: snap.statusLabel,
    source: 'SmartRail Demonstration Provider (Client Dispatch Engine)',
    lastUpdatedAt: nowIso,
    accuracyNote: 'Demonstration mode: simulated route status (not live Indian Railways telemetry).',
    dataFreshness: 'DEMONSTRATION',
    locationType: 'DEMONSTRATION',
  };
}

function parseCoachCode(coach: string): { prefix: string; num: number | null } {
  const match = coach.trim().toUpperCase().match(/^([A-Z]+)-?(\d+)$/);
  if (!match) return { prefix: coach.trim().toUpperCase(), num: null };
  return { prefix: match[1], num: Number(match[2]) };
}

function nearbyCoachDistance(targetCoach: string, candidateCoaches: string[]): number | null {
  const target = parseCoachCode(targetCoach);
  if (target.num === null) return null;
  let minDistance: number | null = null;
  for (const c of candidateCoaches) {
    const cand = parseCoachCode(c);
    if (cand.prefix === target.prefix && cand.num !== null) {
      const dist = Math.abs(cand.num - target.num);
      if (dist <= 2 && (minDistance === null || dist < minDistance)) minDistance = dist;
    }
  }
  return minDistance;
}

function findCandidates(
  db: StandaloneDb,
  complaint: Complaint,
  trainStatus?: TrainRunningStatus
): Array<{ profile: StaffProfile; assignmentType: AssignmentType; stationCode?: string; rankScore: number }> {
  const config = db.operationalConfig;
  const triedIds = new Set(
    db.assignments
      .filter((a) => a.complaintId === complaint.id && (a.offerStatus === 'REJECTED' || a.offerStatus === 'EXPIRED'))
      .map((a) => a.staffId)
  );
  const eligible = db.staffProfiles.filter((sp) => {
    const u = db.users.find((usr) => usr.id === sp.userId);
    return Boolean(u && u.active && sp.availability === 'ONLINE' && sp.currentActiveJobs < sp.maximumActiveJobs && !triedIds.has(sp.userId));
  });

  const candidates: Array<{ profile: StaffProfile; assignmentType: AssignmentType; stationCode?: string; rankScore: number }> = [];
  const seen = new Set<string>();
  const onboard = eligible.filter((sp) => sp.staffType === 'ONBOARD' && sp.assignedTrainNumbers.includes(complaint.trainNumber));

  if (config.prioritizeSameCoach) {
    for (const sp of onboard) {
      if (sp.assignedCoaches.some((c) => c.toUpperCase() === complaint.coach.toUpperCase())) {
        candidates.push({ profile: sp, assignmentType: 'ONBOARD_SAME_COACH', rankScore: 100 - sp.currentActiveJobs * 5 });
        seen.add(sp.userId);
      }
    }
  }

  for (const sp of onboard) {
    if (seen.has(sp.userId)) continue;
    const dist = nearbyCoachDistance(complaint.coach, sp.assignedCoaches);
    if (dist !== null) {
      candidates.push({ profile: sp, assignmentType: 'ONBOARD_NEARBY_COACH', rankScore: 80 - dist * 5 - sp.currentActiveJobs * 3 });
      seen.add(sp.userId);
    }
  }

  for (const sp of onboard) {
    if (seen.has(sp.userId)) continue;
    candidates.push({ profile: sp, assignmentType: 'ONBOARD_TRAIN', rankScore: 50 - sp.currentActiveJobs * 5 });
    seen.add(sp.userId);
  }

  if (config.enableStationFallback && trainStatus && trainStatus.routeStops.length > 0) {
    const { upcomingCodes } = computeNextStation(trainStatus.routeStops, trainStatus.reportedCurrentStationCode);
    for (let i = 0; i < upcomingCodes.length; i++) {
      const stopCode = upcomingCodes[i];
      const stopInfo = trainStatus.routeStops.find((s) => s.stationCode === stopCode);
      const station = db.stations.find((s) => s.stationCode.toUpperCase() === stopCode.toUpperCase());
      if (!station || !station.stationTeamAvailability || !station.eligibleForCleaningHalt) continue;
      const isTerminal = i === upcomingCodes.length - 1;
      if (!isTerminal && stopInfo && stopInfo.haltMinutes < config.minimumStationHaltMinutes) continue;

      for (const sp of eligible) {
        if (seen.has(sp.userId)) continue;
        if (sp.staffType === 'STATION' && sp.assignedStationCode?.toUpperCase() === stopCode.toUpperCase()) {
          candidates.push({ profile: sp, assignmentType: 'STATION_FALLBACK', stationCode: stopCode, rankScore: 30 - i * 5 - sp.currentActiveJobs * 3 });
          seen.add(sp.userId);
        }
      }
    }
  }

  return candidates.sort((a, b) => b.rankScore - a.rankScore);
}

function clearTimer(complaintId: string) {
  const existing = activeTimers.get(complaintId);
  if (existing) {
    clearTimeout(existing);
    activeTimers.delete(complaintId);
  }
}

function handleNoStaff(db: StandaloneDb, complaint: Complaint): null {
  const nowIso = new Date().toISOString();
  complaint.status = 'UNASSIGNED';
  complaint.currentAssignmentId = undefined;
  complaint.updatedAt = nowIso;

  db.updates.push({
    id: uid('upd'),
    complaintId: complaint.id,
    status: 'UNASSIGNED',
    message: 'No onboard or next-station cleaning staff accepted. Marked Unassigned and escalated to operations administrator for manual dispatch.',
    updatedBy: 'Hybrid Assignment Engine',
    updatedByRole: 'SYSTEM',
    createdAt: nowIso,
  });

  if (complaint.passengerId) {
    db.notifications.unshift({
      id: uid('ntf'),
      userId: complaint.passengerId,
      complaintId: complaint.id,
      complaintReference: complaint.complaintReference,
      message: `${complaint.complaintReference}: No cleaning staff is currently available. Routed to operations administrator.`,
      notificationType: 'ESCALATION',
      read: false,
      channel: 'IN_APP',
      createdAt: nowIso,
    });
  }

  db.assignmentHistories.push({
    id: uid('hist'),
    complaintId: complaint.id,
    eventType: db.operationalConfig.autoEscalateOnNoStaff ? 'UNASSIGNED_AND_ESCALATED' : 'NO_STAFF_AVAILABLE',
    timestamp: nowIso,
    remarks: 'All onboard and eligible station teams exhausted or unavailable. Admin notified.',
  });

  for (const admin of db.users.filter((u) => u.role === 'ADMIN' && u.active)) {
    const adminNotif: AppNotification = {
      id: uid('ntf'),
      userId: admin.id,
      complaintId: complaint.id,
      complaintReference: complaint.complaintReference,
      message: `Unassigned alert: ${complaint.complaintReference} (Train ${complaint.trainNumber}, Coach ${complaint.coach}) needs manual assignment.`,
      notificationType: 'ESCALATION',
      read: false,
      channel: 'IN_APP',
      createdAt: nowIso,
    };
    db.notifications.unshift(adminNotif);
    emitRealtime({ type: 'notification:created', userId: admin.id, payload: { notification: adminNotif } });
  }

  saveDb(db);
  emitRealtime({ type: 'complaint:updated', complaintId: complaint.id, payload: { complaint } });
  return null;
}

function offerNextCandidate(complaintId: string, trainStatus?: TrainRunningStatus): Assignment | null {
  clearTimer(complaintId);
  const db = loadDb();
  const complaint = db.complaints.find((c) => c.id === complaintId);
  if (!complaint) return null;
  if (['ASSIGNED', 'RESOLVED', 'CANCELLED'].includes(complaint.status)) return null;

  const candidates = findCandidates(db, complaint, trainStatus);
  if (candidates.length === 0) {
    return handleNoStaff(db, complaint);
  }

  const chosen = candidates[0];
  const timeoutMs = Math.max(5, db.operationalConfig.offerTimeoutSeconds) * 1000;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + timeoutMs).toISOString();

  const assignment: Assignment = {
    id: uid('asg'),
    complaintId: complaint.id,
    staffId: chosen.profile.userId,
    staffName: chosen.profile.name,
    assignmentType: chosen.assignmentType,
    stationCode: chosen.stationCode,
    offerStatus: 'PENDING',
    offerCreatedAt: nowIso,
    offerExpiresAt: expiresIso,
  };

  db.assignments.unshift(assignment);
  complaint.status = 'OFFERED_TO_STAFF';
  complaint.currentAssignmentId = assignment.id;
  complaint.updatedAt = nowIso;

  db.updates.push({
    id: uid('upd'),
    complaintId: complaint.id,
    status: 'OFFERED_TO_STAFF',
    message: `Cleaning offer sent to ${chosen.profile.name} (${chosen.assignmentType.replace(/_/g, ' ')}).`,
    updatedBy: 'Hybrid Assignment Engine',
    updatedByRole: 'SYSTEM',
    createdAt: nowIso,
  });

  db.assignmentHistories.push({
    id: uid('hist'),
    complaintId: complaint.id,
    assignmentId: assignment.id,
    staffId: chosen.profile.userId,
    staffName: chosen.profile.name,
    eventType: 'OFFER_SENT',
    timestamp: nowIso,
    remarks: `Offer sent (${chosen.assignmentType}${chosen.stationCode ? ` @ ${chosen.stationCode}` : ''}), expires in ${db.operationalConfig.offerTimeoutSeconds}s.`,
  });

  const staffNotif: AppNotification = {
    id: uid('ntf'),
    userId: chosen.profile.userId,
    complaintId: complaint.id,
    complaintReference: complaint.complaintReference,
    message: `New cleaning request ${complaint.complaintReference} for Train ${complaint.trainNumber} Coach ${complaint.coach}.`,
    notificationType: 'OFFER',
    read: false,
    channel: 'IN_APP',
    createdAt: nowIso,
  };
  db.notifications.unshift(staffNotif);
  saveDb(db);

  emitRealtime({ type: 'offer:created', complaintId: complaint.id, staffId: chosen.profile.userId, payload: { assignment, complaint } });
  emitRealtime({ type: 'complaint:updated', complaintId: complaint.id, payload: { complaint } });
  emitRealtime({ type: 'notification:created', userId: chosen.profile.userId, payload: { notification: staffNotif } });

  const timer = setTimeout(() => {
    activeTimers.delete(complaint.id);
    const freshDb = loadDb();
    const freshAsg = freshDb.assignments.find((a) => a.id === assignment.id);
    const freshCmp = freshDb.complaints.find((c) => c.id === complaint.id);
    if (!freshAsg || !freshCmp || freshAsg.offerStatus !== 'PENDING' || freshCmp.status !== 'OFFERED_TO_STAFF') return;

    const expiredAt = new Date().toISOString();
    freshAsg.offerStatus = 'EXPIRED';
    freshAsg.rejectionReason = 'Timed out before acceptance';
    freshDb.assignmentHistories.push({
      id: uid('hist'),
      complaintId: complaint.id,
      assignmentId: freshAsg.id,
      staffId: freshAsg.staffId,
      staffName: freshAsg.staffName,
      eventType: 'OFFER_EXPIRED',
      timestamp: expiredAt,
      remarks: `${freshAsg.staffName} did not respond within timeout window. Advancing to next eligible staff.`,
    });
    saveDb(freshDb);
    emitRealtime({ type: 'offer:updated', complaintId: complaint.id, staffId: freshAsg.staffId, payload: { assignmentId: freshAsg.id, offerStatus: 'EXPIRED' } });
    offerNextCandidate(complaint.id, trainStatus);
  }, timeoutMs);

  activeTimers.set(complaint.id, timer);
  return assignment;
}

export function resolveLocalPhotoDataUrl(photoKey: string): string | null {
  if (memoryPhotos.has(photoKey)) return memoryPhotos.get(photoKey) ?? null;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PHOTO_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[photoKey] ?? null;
  } catch {
    return null;
  }
}

export const localHybridEngine = {
  getSystemStatus: async (): Promise<SystemStatus> => ({
    mode: 'demonstration',
    awsConfigured: false,
    demoModeNotice: 'Live hybrid dispatch engine active.',
    providerStatus: {
      activeProvider: loadDb().operationalConfig.activeTrainProvider,
      ntesConfigured: false,
      thirdPartyConfigured: false,
    },
    notificationChannels: { inApp: true, email: false, sms: false },
  }),

  getTrainStatus: async (trainNumber: string, journeyDate: string) => {
    if (!/^\d{4,5}$/.test(trainNumber.trim())) throw new Error('Enter a valid 4 or 5-digit train number.');
    return { trainStatus: getLocalTrainStatus(loadDb(), trainNumber, journeyDate) };
  },

  getTrains: async () => {
    const db = loadDb();
    return { trains: db.trains, routes: db.routes, stations: db.stations };
  },

  register: async (payload: { name: string; email: string; password: string }) => {
    const db = loadDb();
    if (payload.name.trim().length < 2) throw new Error('Please enter your full name (2–80 characters).');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email.trim())) throw new Error('Please enter a valid email address.');
    if (payload.password.length < 8) throw new Error('Password must be at least 8 characters.');
    if (db.users.some((u) => u.email.toLowerCase() === payload.email.trim().toLowerCase())) {
      throw new Error('An account with this email already exists.');
    }
    const created: StoredLocalUser = {
      id: uid('usr'),
      name: payload.name.trim(),
      email: payload.email.trim().toLowerCase(),
      role: 'PASSENGER',
      active: true,
      notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false },
      createdAt: new Date().toISOString(),
      password: payload.password,
    };
    db.users.push(created);
    saveDb(db);
    const user = sanitizeUser(created);
    return { token: signLocalToken(user), user };
  },

  login: async (payload: { email: string; password: string }) => {
    const db = loadDb();
    const found = db.users.find((u) => u.email.toLowerCase() === payload.email.trim().toLowerCase() && u.active);
    if (!found || found.password !== payload.password) {
      throw new Error('Invalid email or password.');
    }
    const user = sanitizeUser(found);
    return { token: signLocalToken(user), user };
  },

  demoLogin: async (role: UserRole, userId?: string) => {
    const db = loadDb();
    const found = userId
      ? db.users.find((u) => u.id === userId && u.active)
      : db.users.find((u) => u.role === role && u.active);
    if (!found) throw new Error('Selected demonstration account not found.');
    const user = sanitizeUser(found);
    return { token: signLocalToken(user), user };
  },

  getMe: async (token: string) => ({ user: requireUser(loadDb(), token) }),

  updateProfile: async (token: string, payload: { name?: string; notificationPrefs?: { inApp: boolean } }) => {
    const db = loadDb();
    const user = requireUser(db, token);
    const idx = db.users.findIndex((u) => u.id === user.id);
    if (payload.name && payload.name.trim().length >= 2) {
      db.users[idx].name = payload.name.trim();
    }
    if (payload.notificationPrefs) {
      db.users[idx].notificationPrefs = {
        inApp: Boolean(payload.notificationPrefs.inApp),
        emailArchitectureReady: false,
        smsArchitectureReady: false,
      };
    }
    saveDb(db);
    return { user: sanitizeUser(db.users[idx]) };
  },

  getCategories: async (token?: string | null, includeAll = false) => {
    const db = loadDb();
    let isAdmin = false;
    if (token) {
      try {
        isAdmin = requireUser(db, token).role === 'ADMIN';
      } catch {
        isAdmin = false;
      }
    }
    return { categories: includeAll && isAdmin ? db.categories : db.categories.filter((c) => c.enabled) };
  },

  createCategory: async (token: string, payload: { label: string; description: string; defaultPriority: PriorityLevel }) => {
    const db = loadDb();
    requireUser(db, token, ['ADMIN']);
    const cat: CategoryConfig = {
      id: uid('cat'),
      code: payload.label.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, ''),
      label: payload.label.trim(),
      description: payload.description.trim(),
      defaultPriority: payload.defaultPriority,
      enabled: true,
    };
    db.categories.push(cat);
    saveDb(db);
    return { category: cat };
  },

  updateCategory: async (token: string, id: string, payload: Partial<CategoryConfig>) => {
    const db = loadDb();
    requireUser(db, token, ['ADMIN']);
    const idx = db.categories.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Category not found.');
    db.categories[idx] = { ...db.categories[idx], ...payload };
    saveDb(db);
    return { category: db.categories[idx] };
  },

  uploadPhoto: async (dataUrl: string, mimeType: string) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
      throw new Error('Only JPEG, PNG, and WebP images are supported.');
    }
    if (!dataUrl.startsWith(`data:${mimeType};base64,`)) {
      throw new Error('Malformed image encoding.');
    }
    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    const photoKey = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
    memoryPhotos.set(photoKey, dataUrl);
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(PHOTO_STORAGE_KEY);
        const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
        map[photoKey] = dataUrl;
        window.localStorage.setItem(PHOTO_STORAGE_KEY, JSON.stringify(map));
      } catch {
        // Keep in memory if localStorage quota is full
      }
    }
    return { photoKey };
  },

  submitComplaint: async (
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
  ) => {
    const db = loadDb();
    let authUser: User | null = null;
    if (token) {
      try {
        authUser = requireUser(db, token);
      } catch {
        authUser = null;
      }
    }

    const ticketCheck = validateTicketReferenceFormat(payload.ticketType, payload.ticketReference);
    if (!ticketCheck.valid) throw new Error(ticketCheck.reason || 'Invalid ticket reference.');
    const cleanTrain = payload.trainNumber.trim();
    if (!/^\d{4,5}$/.test(cleanTrain)) throw new Error('Enter a valid 4 or 5-digit train number.');
    const cleanCoach = payload.coach.trim().toUpperCase();
    if (!validateCoachIdentifier(cleanCoach)) throw new Error('Enter a valid coach identifier (e.g., S4, B2, A1).');
    if (payload.description.trim().length < 10) throw new Error('Description must be at least 10 characters.');

    const trainStatus = getLocalTrainStatus(db, cleanTrain, payload.journeyDate);
    const now = new Date().toISOString();
    const todayCompact = now.slice(0, 10).replace(/-/g, '');
    const rand = Math.floor(10000 + Math.random() * 89999);
    const reference = `SRC-${todayCompact}-${rand}`;
    const complaintId = uid('cmp');
    const reporterName = authUser?.name || payload.passengerName?.trim() || 'Passenger';
    const priority = classifyComplaintPriority(payload.issueCategory, payload.description, db.categories);

    const complaint: Complaint = {
      id: complaintId,
      complaintReference: reference,
      passengerId: authUser?.id,
      passengerName: reporterName,
      ticketType: payload.ticketType,
      ticketFormatValid: true,
      ticketClassLabel: payload.ticketClassLabel || 'Reserved Class',
      trainNumber: cleanTrain,
      trainName: trainStatus.trainName,
      journeyDate: payload.journeyDate,
      coach: cleanCoach,
      seatNumber: payload.seatNumber?.trim() || undefined,
      currentStation: trainStatus.reportedCurrentStation || payload.currentStation?.trim() || undefined,
      nextStation: trainStatus.nextStation,
      nextStationCode: trainStatus.nextStationCode,
      expectedArrival: trainStatus.expectedArrival,
      trainStatusSource: trainStatus.source,
      trainLocationType: trainStatus.locationType,
      trainDataFreshness: trainStatus.dataFreshness,
      issueCategory: payload.issueCategory,
      description: payload.description.trim(),
      photoKey: payload.photoKey,
      priority,
      priorityOverridden: false,
      status: 'SEARCHING_FOR_STAFF',
      isDemoData: false,
      createdAt: now,
      updatedAt: now,
    };

    db.complaints.unshift(complaint);
    db.updates.push(
      {
        id: uid('upd'),
        complaintId,
        status: 'SUBMITTED',
        message: `Complaint submitted for Train ${cleanTrain}, Coach ${cleanCoach}.${trainStatus.nextStation ? ` Next scheduled station: ${trainStatus.nextStation}.` : ''}`,
        updatedBy: reporterName,
        updatedByRole: authUser?.role ?? 'PASSENGER',
        createdAt: now,
      },
      {
        id: uid('upd'),
        complaintId,
        status: 'SEARCHING_FOR_STAFF',
        message: 'Searching onboard coach staff and next eligible station cleaning teams.',
        updatedBy: 'Hybrid Assignment Engine',
        updatedByRole: 'SYSTEM',
        createdAt: now,
      }
    );

    db.assignmentHistories.push({
      id: uid('hist'),
      complaintId,
      eventType: 'SEARCH_STARTED',
      timestamp: now,
      remarks: `Searching onboard staff for Train ${cleanTrain} Coach ${cleanCoach}${trainStatus.nextStation ? ` (Next station: ${trainStatus.nextStation})` : ''}.`,
    });

    if (authUser) {
      db.notifications.unshift({
        id: uid('ntf'),
        userId: authUser.id,
        complaintId,
        complaintReference: reference,
        message: `Request ${reference} submitted for Train ${cleanTrain} (${cleanCoach}). Searching for cleaning staff.`,
        notificationType: 'STATUS',
        read: false,
        channel: 'IN_APP',
        createdAt: now,
      });
    }
    saveDb(db);

    const activeOffer = offerNextCandidate(complaintId, trainStatus);
    const latestDb = loadDb();
    const latestComplaint = latestDb.complaints.find((c) => c.id === complaintId)!;

    return {
      complaint: latestComplaint,
      updates: latestDb.updates.filter((u) => u.complaintId === complaintId),
      assignments: latestDb.assignments.filter((a) => a.complaintId === complaintId),
      assignmentHistory: latestDb.assignmentHistories.filter((h) => h.complaintId === complaintId),
      trainStatus,
      activeOffer,
    };
  },

  trackComplaint: async (reference: string) => {
    const db = loadDb();
    const norm = reference.trim().toUpperCase();
    const complaint = db.complaints.find((c) => c.complaintReference.toUpperCase() === norm);
    if (!complaint) throw new Error(`No complaint found for reference ${norm}.`);
    const { passengerId: _pid, ...pub } = complaint;
    return {
      complaint: { ...pub, passengerName: 'Verified Reporter' } as Complaint,
      updates: db.updates.filter((u) => u.complaintId === complaint.id),
      assignments: db.assignments.filter((a) => a.complaintId === complaint.id),
      assignmentHistory: db.assignmentHistories.filter((h) => h.complaintId === complaint.id),
      trainStatus: getLocalTrainStatus(db, complaint.trainNumber, complaint.journeyDate),
    };
  },

  confirmResolved: async (reference: string) => {
    const db = loadDb();
    const complaint = db.complaints.find((c) => c.complaintReference.toUpperCase() === reference.trim().toUpperCase());
    if (!complaint) throw new Error('Complaint not found.');
    if (complaint.status !== 'COMPLETION_SUBMITTED') {
      throw new Error('Complaint can only be marked Resolved after cleaning completion has been submitted.');
    }
    const now = new Date().toISOString();
    complaint.status = 'RESOLVED';
    complaint.resolvedAt = now;
    complaint.updatedAt = now;
    db.updates.push({
      id: uid('upd'),
      complaintId: complaint.id,
      status: 'RESOLVED',
      message: 'Passenger confirmed cleanliness completion. Case resolved.',
      updatedBy: 'Passenger',
      updatedByRole: 'PASSENGER',
      createdAt: now,
    });
    db.assignmentHistories.push({
      id: uid('hist'),
      complaintId: complaint.id,
      assignmentId: complaint.currentAssignmentId,
      staffId: complaint.assignedStaffId,
      staffName: complaint.assignedStaffName,
      eventType: 'RESOLVED_CONFIRMED',
      timestamp: now,
      remarks: 'Confirmed resolved by passenger.',
    });
    saveDb(db);
    emitRealtime({ type: 'complaint:updated', complaintId: complaint.id, payload: { complaint } });
    return { complaint, updates: db.updates.filter((u) => u.complaintId === complaint.id) };
  },

  cancelComplaint: async (reference: string) => {
    const db = loadDb();
    const complaint = db.complaints.find((c) => c.complaintReference.toUpperCase() === reference.trim().toUpperCase());
    if (!complaint) throw new Error('Complaint not found.');
    if (!isValidStatusTransition(complaint.status, 'CANCELLED')) {
      throw new Error(`Cannot cancel complaint in status ${complaint.status}.`);
    }
    clearTimer(complaint.id);
    if (complaint.assignedStaffId) {
      const sp = db.staffProfiles.find((s) => s.userId === complaint.assignedStaffId);
      if (sp && sp.currentActiveJobs > 0) sp.currentActiveJobs -= 1;
    }
    const now = new Date().toISOString();
    complaint.status = 'CANCELLED';
    complaint.updatedAt = now;
    db.updates.push({
      id: uid('upd'),
      complaintId: complaint.id,
      status: 'CANCELLED',
      message: 'Request cancelled by passenger.',
      updatedBy: 'Passenger',
      updatedByRole: 'PASSENGER',
      createdAt: now,
    });
    saveDb(db);
    emitRealtime({ type: 'complaint:updated', complaintId: complaint.id, payload: { complaint } });
    return { complaint, updates: db.updates.filter((u) => u.complaintId === complaint.id) };
  },

  submitFeedback: async (reference: string, rating: number, comment: string) => {
    const db = loadDb();
    const complaint = db.complaints.find((c) => c.complaintReference.toUpperCase() === reference.trim().toUpperCase());
    if (!complaint) throw new Error('Complaint not found.');
    complaint.feedbackRating = rating;
    complaint.feedbackComment = comment.trim().slice(0, 400);
    complaint.updatedAt = new Date().toISOString();
    saveDb(db);
    return { complaint };
  },

  getMyComplaints: async (token: string) => {
    const db = loadDb();
    const user = requireUser(db, token);
    return { complaints: db.complaints.filter((c) => c.passengerId === user.id) };
  },

  getNotifications: async (token: string) => {
    const db = loadDb();
    const user = requireUser(db, token);
    return { notifications: db.notifications.filter((n) => n.userId === user.id) };
  },

  markNotificationRead: async (token: string, id: string) => {
    const db = loadDb();
    const user = requireUser(db, token);
    const n = db.notifications.find((item) => item.id === id && item.userId === user.id);
    if (!n) throw new Error('Notification not found.');
    n.read = true;
    saveDb(db);
    return { notification: n };
  },

  getStaffProfile: async (token: string) => {
    const db = loadDb();
    const user = requireUser(db, token, ['STAFF', 'ADMIN']);
    let profile = db.staffProfiles.find((s) => s.userId === user.id);
    if (!profile) {
      profile = {
        id: uid('stf'),
        userId: user.id,
        name: user.name,
        email: user.email,
        staffType: 'ONBOARD',
        availability: 'ONLINE',
        assignedTrainNumbers: [],
        assignedCoaches: [],
        maximumActiveJobs: 3,
        currentActiveJobs: 0,
        locationSharingEnabled: false,
      };
      db.staffProfiles.push(profile);
      saveDb(db);
    }
    return { profile };
  },

  updateStaffProfile: async (token: string, payload: { availability?: StaffAvailability; locationSharingEnabled?: boolean }) => {
    const db = loadDb();
    const user = requireUser(db, token, ['STAFF', 'ADMIN']);
    const sp = db.staffProfiles.find((s) => s.userId === user.id);
    if (!sp) throw new Error('Staff profile not found.');
    if (payload.availability) sp.availability = payload.availability;
    if (typeof payload.locationSharingEnabled === 'boolean') {
      sp.locationSharingEnabled = payload.locationSharingEnabled;
      sp.consentUpdatedAt = new Date().toISOString();
    }
    saveDb(db);
    return { profile: sp };
  },

  getStaffOffers: async (token: string) => {
    const db = loadDb();
    const user = requireUser(db, token, ['STAFF', 'ADMIN']);
    const mine = user.role === 'ADMIN' ? db.assignments : db.assignments.filter((a) => a.staffId === user.id);
    const now = Date.now();
    return {
      pendingOffers: mine
        .filter((a) => a.offerStatus === 'PENDING' && new Date(a.offerExpiresAt).getTime() > now)
        .map((a) => ({ assignment: a, complaint: db.complaints.find((c) => c.id === a.complaintId)! }))
        .filter((item) => Boolean(item.complaint)),
      rejectedOrExpired: mine
        .filter((a) => a.offerStatus === 'REJECTED' || a.offerStatus === 'EXPIRED')
        .map((a) => ({ assignment: a, complaint: db.complaints.find((c) => c.id === a.complaintId) ?? null })),
    };
  },

  acceptStaffOffer: async (token: string, assignmentId: string) => {
    const db = loadDb();
    const user = requireUser(db, token, ['STAFF', 'ADMIN']);
    const assignment = db.assignments.find((a) => a.id === assignmentId);
    if (!assignment) throw new Error('Offer not found.');
    if (assignment.staffId !== user.id) throw new Error('This offer is not assigned to your account.');
    if (claimMutex.has(assignment.complaintId)) throw new Error('Assignment claim already in progress.');

    claimMutex.add(assignment.complaintId);
    try {
      const complaint = db.complaints.find((c) => c.id === assignment.complaintId);
      if (!complaint) throw new Error('Complaint not found.');
      if (assignment.offerStatus === 'REJECTED') throw new Error('Rejected offers cannot be accepted later.');
      if (assignment.offerStatus === 'EXPIRED' || Date.now() > new Date(assignment.offerExpiresAt).getTime()) {
        assignment.offerStatus = 'EXPIRED';
        saveDb(db);
        throw new Error('This offer has expired.');
      }
      if (assignment.offerStatus !== 'PENDING' || complaint.assignedStaffId || complaint.status !== 'OFFERED_TO_STAFF') {
        throw new Error('Another staff member has already claimed this request.');
      }
      const sp = db.staffProfiles.find((s) => s.userId === user.id);
      if (sp && sp.currentActiveJobs >= sp.maximumActiveJobs) {
        throw new Error('Maximum active jobs limit reached for your staff profile.');
      }

      clearTimer(complaint.id);
      const nowIso = new Date().toISOString();
      assignment.offerStatus = 'ACCEPTED';
      assignment.acceptedAt = nowIso;
      if (sp) sp.currentActiveJobs += 1;

      complaint.status = 'ASSIGNED';
      complaint.currentAssignmentId = assignment.id;
      complaint.assignedStaffId = assignment.staffId;
      complaint.assignedStaffName = assignment.staffName;
      complaint.assignmentType = assignment.assignmentType;
      complaint.updatedAt = nowIso;

      db.updates.push({
        id: uid('upd'),
        complaintId: complaint.id,
        status: 'ASSIGNED',
        message: `Accepted by ${assignment.staffName} (${assignment.assignmentType.replace(/_/g, ' ')}).`,
        updatedBy: assignment.staffName,
        updatedByRole: 'STAFF',
        createdAt: nowIso,
      });

      if (complaint.passengerId) {
        db.notifications.unshift({
          id: uid('ntf'),
          userId: complaint.passengerId,
          complaintId: complaint.id,
          complaintReference: complaint.complaintReference,
          message: `${complaint.complaintReference}: Assigned to ${assignment.staffName}.`,
          notificationType: 'ASSIGNMENT',
          read: false,
          channel: 'IN_APP',
          createdAt: nowIso,
        });
      }

      db.assignmentHistories.push({
        id: uid('hist'),
        complaintId: complaint.id,
        assignmentId: assignment.id,
        staffId: assignment.staffId,
        staffName: assignment.staffName,
        eventType: 'OFFER_ACCEPTED',
        timestamp: nowIso,
        remarks: `Accepted atomically by ${assignment.staffName}.`,
      });

      saveDb(db);
      emitRealtime({ type: 'offer:updated', complaintId: complaint.id, staffId: assignment.staffId, payload: { assignment } });
      emitRealtime({ type: 'complaint:updated', complaintId: complaint.id, payload: { complaint } });

      return { complaint, assignment, updates: db.updates.filter((u) => u.complaintId === complaint.id) };
    } finally {
      claimMutex.delete(assignment.complaintId);
    }
  },

  rejectStaffOffer: async (token: string, assignmentId: string, reason?: string) => {
    const db = loadDb();
    const user = requireUser(db, token, ['STAFF', 'ADMIN']);
    const assignment = db.assignments.find((a) => a.id === assignmentId);
    if (!assignment) throw new Error('Offer not found.');
    if (assignment.staffId !== user.id) throw new Error('This offer does not belong to you.');
    if (assignment.offerStatus !== 'PENDING') throw new Error(`Cannot reject offer in status ${assignment.offerStatus}.`);

    clearTimer(assignment.complaintId);
    const nowIso = new Date().toISOString();
    const cleanReason = reason?.trim() || 'Declined by staff member';
    assignment.offerStatus = 'REJECTED';
    assignment.rejectionReason = cleanReason;

    const complaint = db.complaints.find((c) => c.id === assignment.complaintId);
    if (complaint) {
      complaint.status = 'REJECTED';
      complaint.updatedAt = nowIso;
    }

    db.updates.push({
      id: uid('upd'),
      complaintId: assignment.complaintId,
      status: 'REJECTED',
      message: `${assignment.staffName} declined the offer (${cleanReason}). Searching next eligible staff.`,
      updatedBy: assignment.staffName,
      updatedByRole: 'STAFF',
      createdAt: nowIso,
    });

    db.assignmentHistories.push({
      id: uid('hist'),
      complaintId: assignment.complaintId,
      assignmentId: assignment.id,
      staffId: assignment.staffId,
      staffName: assignment.staffName,
      eventType: 'OFFER_REJECTED',
      timestamp: nowIso,
      remarks: cleanReason,
    });

    const trainStatus = complaint ? getLocalTrainStatus(db, complaint.trainNumber, complaint.journeyDate) : undefined;
    saveDb(db);
    emitRealtime({ type: 'offer:updated', complaintId: assignment.complaintId, staffId: assignment.staffId, payload: { assignmentId: assignment.id, offerStatus: 'REJECTED' } });

    const nextOffer = offerNextCandidate(assignment.complaintId, trainStatus);
    return { rejected: true, nextOffer };
  },

  getStaffComplaints: async (token: string) => {
    const db = loadDb();
    const user = requireUser(db, token, ['STAFF', 'ADMIN']);
    const list = user.role === 'ADMIN' ? db.complaints : db.complaints.filter((c) => c.assignedStaffId === user.id || c.status === 'UNASSIGNED');
    return { complaints: list };
  },

  getStaffComplaintDetail: async (token: string, id: string) => {
    const db = loadDb();
    const user = requireUser(db, token, ['STAFF', 'ADMIN']);
    const complaint = db.complaints.find((c) => c.id === id);
    if (!complaint) throw new Error('Complaint not found.');
    if (user.role === 'STAFF' && complaint.assignedStaffId && complaint.assignedStaffId !== user.id) {
      throw new Error('This complaint is assigned to another cleaning team member.');
    }
    return {
      complaint,
      updates: db.updates.filter((u) => u.complaintId === complaint.id),
      assignmentHistory: db.assignmentHistories.filter((h) => h.complaintId === complaint.id),
    };
  },

  updateStaffComplaintStatus: async (
    token: string,
    id: string,
    payload: { status: ComplaintStatus; note?: string; completionPhotoKey?: string }
  ) => {
    const db = loadDb();
    const user = requireUser(db, token, ['STAFF', 'ADMIN']);
    const complaint = db.complaints.find((c) => c.id === id);
    if (!complaint) throw new Error('Complaint not found.');
    if (user.role === 'STAFF' && complaint.assignedStaffId && complaint.assignedStaffId !== user.id) {
      throw new Error('You can only update complaints assigned to you.');
    }
    if (user.role === 'STAFF' && payload.status === 'RESOLVED') {
      throw new Error('Staff cannot mark a request RESOLVED directly. Start cleaning and submit completion first.');
    }
    if (!isValidStatusTransition(complaint.status, payload.status)) {
      throw new Error(`Invalid status transition from ${complaint.status} to ${payload.status}.`);
    }
    const cleanNote = payload.note?.trim().slice(0, 500) || '';
    if (payload.status === 'COMPLETION_SUBMITTED' && cleanNote.length < 5) {
      throw new Error('Please enter completion remarks (at least 5 characters) before submitting completion.');
    }

    const now = new Date().toISOString();
    complaint.status = payload.status;
    complaint.updatedAt = now;
    if (payload.completionPhotoKey) complaint.completionPhotoKey = payload.completionPhotoKey;
    if (cleanNote) complaint.resolutionNote = cleanNote;

    if (payload.status === 'COMPLETION_SUBMITTED') {
      if (complaint.currentAssignmentId) {
        const asg = db.assignments.find((a) => a.id === complaint.currentAssignmentId);
        if (asg) asg.completedAt = now;
      }
      if (complaint.assignedStaffId) {
        const sp = db.staffProfiles.find((s) => s.userId === complaint.assignedStaffId);
        if (sp && sp.currentActiveJobs > 0) sp.currentActiveJobs -= 1;
      }
    }
    if (payload.status === 'RESOLVED') complaint.resolvedAt = now;

    const updateMessage = cleanNote || `Status updated to ${getStatusLabel(payload.status)} by ${user.name}.`;
    db.updates.push({
      id: uid('upd'),
      complaintId: complaint.id,
      status: payload.status,
      message: updateMessage,
      updatedBy: user.name,
      updatedByRole: user.role,
      createdAt: now,
    });
    if (complaint.passengerId) {
      db.notifications.unshift({
        id: uid('ntf'),
        userId: complaint.passengerId,
        complaintId: complaint.id,
        complaintReference: complaint.complaintReference,
        message: `${complaint.complaintReference}: ${getStatusLabel(payload.status)} — ${updateMessage}`,
        notificationType: 'STATUS',
        read: false,
        channel: 'IN_APP',
        createdAt: now,
      });
    }
    db.assignmentHistories.push({
      id: uid('hist'),
      complaintId: complaint.id,
      assignmentId: complaint.currentAssignmentId,
      staffId: user.id,
      staffName: user.name,
      eventType: `STATUS_${payload.status}`,
      timestamp: now,
      remarks: updateMessage,
    });

    saveDb(db);
    emitRealtime({ type: 'complaint:updated', complaintId: complaint.id, payload: { complaint } });

    return {
      complaint,
      updates: db.updates.filter((u) => u.complaintId === complaint.id),
      assignmentHistory: db.assignmentHistories.filter((h) => h.complaintId === complaint.id),
    };
  },

  getAdminOverview: async (token: string): Promise<{ overview: AdminOverview }> => {
    const db = loadDb();
    requireUser(db, token, ['ADMIN']);
    const complaints = db.complaints;
    const totalComplaints = complaints.length;
    const searchingRequests = complaints.filter((c) => ['SUBMITTED', 'SEARCHING_FOR_STAFF', 'OFFERED_TO_STAFF'].includes(c.status)).length;
    const assignedRequests = complaints.filter((c) => ['ASSIGNED', 'STAFF_PREPARING', 'STAFF_APPROACHING', 'CLEANING_IN_PROGRESS'].includes(c.status)).length;
    const completedRequests = complaints.filter((c) => ['COMPLETION_SUBMITTED', 'RESOLVED'].includes(c.status)).length;
    const unassignedRequests = complaints.filter((c) => ['UNASSIGNED', 'ESCALATED'].includes(c.status)).length;
    const openRequests = totalComplaints - completedRequests - complaints.filter((c) => c.status === 'CANCELLED').length;

    const assignSeconds = db.assignments
      .filter((a) => a.acceptedAt)
      .map((a) => {
        const cmp = complaints.find((c) => c.id === a.complaintId);
        return cmp ? (new Date(a.acceptedAt!).getTime() - new Date(cmp.createdAt).getTime()) / 1000 : null;
      })
      .filter((v): v is number => v !== null && v >= 0);

    const resMins = complaints
      .filter((c) => c.resolvedAt)
      .map((c) => (new Date(c.resolvedAt!).getTime() - new Date(c.createdAt).getTime()) / 60_000)
      .filter((m) => m >= 0);

    const trainMap = new Map<string, { count: number; resolved: number }>();
    const coachMap = new Map<string, number>();
    const categoryMap = new Map<string, number>();
    const dayMap = new Map<string, { submitted: number; resolved: number }>();

    for (const c of complaints) {
      const t = trainMap.get(c.trainNumber) ?? { count: 0, resolved: 0 };
      t.count += 1;
      if (c.status === 'RESOLVED' || c.status === 'COMPLETION_SUBMITTED') t.resolved += 1;
      trainMap.set(c.trainNumber, t);
      coachMap.set(c.coach, (coachMap.get(c.coach) ?? 0) + 1);
      const catLabel = db.categories.find((cat) => cat.code === c.issueCategory)?.label ?? c.issueCategory;
      categoryMap.set(catLabel, (categoryMap.get(catLabel) ?? 0) + 1);
      const subDay = c.createdAt.slice(0, 10);
      const dEntry = dayMap.get(subDay) ?? { submitted: 0, resolved: 0 };
      dEntry.submitted += 1;
      dayMap.set(subDay, dEntry);
      if (c.resolvedAt) {
        const resDay = c.resolvedAt.slice(0, 10);
        const rEntry = dayMap.get(resDay) ?? { submitted: 0, resolved: 0 };
        rEntry.resolved += 1;
        dayMap.set(resDay, rEntry);
      }
    }

    const staffPerformance = db.staffProfiles.map((sp) => {
      const assigned = complaints.filter((c) => c.assignedStaffId === sp.userId);
      const resolved = assigned.filter((c) => c.resolvedAt);
      const mins = resolved.map((c) => (new Date(c.resolvedAt!).getTime() - new Date(c.createdAt).getTime()) / 60_000);
      return {
        staffId: sp.userId,
        name: sp.name,
        staffType: sp.staffType,
        availability: sp.availability,
        activeJobs: sp.currentActiveJobs,
        maxJobs: sp.maximumActiveJobs,
        assigned: assigned.length,
        resolved: resolved.length,
        avgMinutes: mins.length > 0 ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : null,
      };
    });

    return {
      overview: {
        totalComplaints,
        openRequests,
        searchingRequests,
        assignedRequests,
        completedRequests,
        unassignedRequests,
        averageAssignmentSeconds: assignSeconds.length ? Math.round(assignSeconds.reduce((a, b) => a + b, 0) / assignSeconds.length) : null,
        averageResolutionMinutes: resMins.length ? Math.round(resMins.reduce((a, b) => a + b, 0) / resMins.length) : null,
        onlineStaffCount: db.staffProfiles.filter((s) => s.availability === 'ONLINE').length,
        totalStaffCount: db.staffProfiles.length,
        byTrain: Array.from(trainMap.entries()).map(([train, v]) => ({ train, ...v })),
        byCoach: Array.from(coachMap.entries()).map(([coach, count]) => ({ coach, count })).slice(0, 10),
        byCategory: Array.from(categoryMap.entries()).map(([category, count]) => ({ category, count })),
        dailyTrend: Array.from(dayMap.entries()).map(([date, v]) => ({ date, ...v })).sort((a, b) => a.date.localeCompare(b.date)),
        staffPerformance,
      },
    };
  },

  getAdminComplaints: async (token: string) => {
    const db = loadDb();
    requireUser(db, token, ['ADMIN']);
    return {
      complaints: db.complaints,
      assignments: db.assignments,
      assignmentHistory: db.assignmentHistories,
    };
  },

  updateAdminComplaint: async (
    token: string,
    id: string,
    payload: { assignedStaffId?: string; priority?: PriorityLevel; status?: ComplaintStatus; note?: string; retriggerSearch?: boolean }
  ) => {
    const db = loadDb();
    const admin = requireUser(db, token, ['ADMIN']);
    const complaint = db.complaints.find((c) => c.id === id);
    if (!complaint) throw new Error('Complaint not found.');
    const now = new Date().toISOString();
    const msgs: string[] = [];

    if (payload.assignedStaffId) {
      const staffUser = db.users.find((u) => u.id === payload.assignedStaffId);
      if (!staffUser) throw new Error('Selected assignee not found.');
      if (complaint.assignedStaffId && complaint.assignedStaffId !== staffUser.id) {
        const oldSp = db.staffProfiles.find((s) => s.userId === complaint.assignedStaffId);
        if (oldSp && oldSp.currentActiveJobs > 0) oldSp.currentActiveJobs -= 1;
      }
      const newSp = db.staffProfiles.find((s) => s.userId === staffUser.id);
      if (newSp && complaint.assignedStaffId !== staffUser.id) newSp.currentActiveJobs += 1;

      const manual: Assignment = {
        id: uid('asg'),
        complaintId: complaint.id,
        staffId: staffUser.id,
        staffName: staffUser.name,
        assignmentType: 'MANUAL_ADMIN',
        offerStatus: 'ACCEPTED',
        offerCreatedAt: now,
        offerExpiresAt: now,
        acceptedAt: now,
      };
      db.assignments.unshift(manual);
      complaint.currentAssignmentId = manual.id;
      complaint.assignedStaffId = staffUser.id;
      complaint.assignedStaffName = staffUser.name;
      complaint.assignmentType = 'MANUAL_ADMIN';
      if (!payload.status) complaint.status = 'ASSIGNED';
      msgs.push(`Manually assigned to ${staffUser.name}`);
      db.assignmentHistories.push({
        id: uid('hist'),
        complaintId: complaint.id,
        assignmentId: manual.id,
        staffId: staffUser.id,
        staffName: staffUser.name,
        eventType: 'MANUAL_ASSIGNMENT',
        timestamp: now,
        remarks: `Assigned by administrator ${admin.name}.`,
      });
    }

    if (payload.priority && payload.priority !== complaint.priority) {
      complaint.priority = payload.priority;
      complaint.priorityOverridden = true;
      msgs.push(`Priority overridden to ${payload.priority}`);
    }

    if (payload.status) {
      complaint.status = payload.status;
      if (payload.status === 'RESOLVED') {
        complaint.resolvedAt = now;
        if (complaint.assignedStaffId) {
          const sp = db.staffProfiles.find((s) => s.userId === complaint.assignedStaffId);
          if (sp && sp.currentActiveJobs > 0) sp.currentActiveJobs -= 1;
        }
      }
      msgs.push(`Status updated to ${getStatusLabel(payload.status)}`);
    }

    if (payload.note?.trim()) {
      complaint.resolutionNote = payload.note.trim().slice(0, 500);
      msgs.push(payload.note.trim().slice(0, 200));
    }

    complaint.updatedAt = now;
    db.updates.push({
      id: uid('upd'),
      complaintId: complaint.id,
      status: complaint.status,
      message: msgs.join(' · ') || 'Updated by Administrator.',
      updatedBy: admin.name,
      updatedByRole: 'ADMIN',
      createdAt: now,
    });
    saveDb(db);

    if (payload.retriggerSearch) {
      if (complaint.assignedStaffId) {
        const sp = db.staffProfiles.find((s) => s.userId === complaint.assignedStaffId);
        if (sp && sp.currentActiveJobs > 0) sp.currentActiveJobs -= 1;
      }
      complaint.assignedStaffId = undefined;
      complaint.assignedStaffName = undefined;
      complaint.assignmentType = undefined;
      complaint.currentAssignmentId = undefined;
      complaint.status = 'SEARCHING_FOR_STAFF';
      saveDb(db);
      offerNextCandidate(complaint.id, getLocalTrainStatus(db, complaint.trainNumber, complaint.journeyDate));
    } else {
      emitRealtime({ type: 'complaint:updated', complaintId: complaint.id, payload: { complaint } });
    }

    const freshDb = loadDb();
    return {
      complaint: freshDb.complaints.find((c) => c.id === id)!,
      updates: freshDb.updates.filter((u) => u.complaintId === id),
      assignmentHistory: freshDb.assignmentHistories.filter((h) => h.complaintId === id),
    };
  },

  getAdminStaff: async (token: string) => {
    const db = loadDb();
    requireUser(db, token, ['ADMIN']);
    return { users: db.users.map(sanitizeUser), staffProfiles: db.staffProfiles };
  },

  createAdminStaff: async (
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
  ) => {
    const db = loadDb();
    requireUser(db, token, ['ADMIN']);
    const userId = uid('usr');
    const created: StoredLocalUser = {
      id: userId,
      name: payload.name.trim(),
      email: payload.email.trim().toLowerCase(),
      role: payload.role,
      assignedZone: payload.assignedZone,
      active: true,
      notificationPrefs: { inApp: true, emailArchitectureReady: false, smsArchitectureReady: false },
      createdAt: new Date().toISOString(),
      password: payload.password,
    };
    db.users.push(created);
    let sp: StaffProfile | undefined;
    if (payload.role === 'STAFF') {
      sp = {
        id: uid('stf'),
        userId,
        name: created.name,
        email: created.email,
        staffType: payload.staffType === 'STATION' ? 'STATION' : 'ONBOARD',
        availability: 'ONLINE',
        assignedTrainNumbers: payload.assignedTrainNumbers ?? [],
        assignedCoaches: payload.assignedCoaches ?? [],
        assignedStationCode: payload.assignedStationCode,
        maximumActiveJobs: payload.maximumActiveJobs ?? 3,
        currentActiveJobs: 0,
        locationSharingEnabled: false,
      };
      db.staffProfiles.push(sp);
    }
    saveDb(db);
    return { user: sanitizeUser(created), staffProfile: sp };
  },

  updateAdminStaff: async (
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
  ) => {
    const db = loadDb();
    requireUser(db, token, ['ADMIN']);
    const u = db.users.find((usr) => usr.id === id);
    if (!u) throw new Error('User not found.');
    if (payload.role) u.role = payload.role;
    if (typeof payload.active === 'boolean') u.active = payload.active;
    if (typeof payload.assignedZone === 'string') u.assignedZone = payload.assignedZone;

    const sp = db.staffProfiles.find((p) => p.userId === id);
    if (sp) {
      if (payload.staffType) sp.staffType = payload.staffType;
      if (payload.availability) sp.availability = payload.availability;
      if (Array.isArray(payload.assignedTrainNumbers)) sp.assignedTrainNumbers = payload.assignedTrainNumbers;
      if (Array.isArray(payload.assignedCoaches)) sp.assignedCoaches = payload.assignedCoaches;
      if (typeof payload.assignedStationCode === 'string') sp.assignedStationCode = payload.assignedStationCode || undefined;
      if (typeof payload.maximumActiveJobs === 'number') sp.maximumActiveJobs = payload.maximumActiveJobs;
    }
    saveDb(db);
    return { user: sanitizeUser(u), staffProfile: sp };
  },

  getAdminNetwork: async (token: string) => {
    const db = loadDb();
    requireUser(db, token, ['ADMIN']);
    return {
      trains: db.trains,
      routes: db.routes,
      stations: db.stations,
      config: db.operationalConfig,
      providerStatus: {
        activeProvider: db.operationalConfig.activeTrainProvider,
        ntesConfigured: false,
        thirdPartyConfigured: false,
      },
    };
  },

  createAdminTrain: async (token: string, payload: { trainNumber: string; trainName: string }) => {
    const db = loadDb();
    requireUser(db, token, ['ADMIN']);
    const train: Train = {
      id: `trn-${payload.trainNumber.trim()}`,
      trainNumber: payload.trainNumber.trim(),
      trainName: payload.trainName.trim(),
      routeId: `rte-${payload.trainNumber.trim()}`,
      providerConfiguration: db.operationalConfig.activeTrainProvider,
      active: true,
    };
    db.trains = [...db.trains.filter((t) => t.trainNumber !== train.trainNumber), train];
    saveDb(db);
    return { train };
  },

  createAdminStation: async (
    token: string,
    payload: { stationCode: string; stationName: string; stationTeamAvailability: boolean; eligibleForCleaningHalt: boolean }
  ) => {
    const db = loadDb();
    requireUser(db, token, ['ADMIN']);
    const st: Station = {
      id: `stn-${payload.stationCode.trim().toLowerCase()}`,
      stationCode: payload.stationCode.trim().toUpperCase(),
      stationName: payload.stationName.trim(),
      stationTeamAvailability: payload.stationTeamAvailability,
      eligibleForCleaningHalt: payload.eligibleForCleaningHalt,
    };
    db.stations = [...db.stations.filter((s) => s.stationCode !== st.stationCode), st];
    saveDb(db);
    return { station: st };
  },

  updateAdminStation: async (
    token: string,
    code: string,
    payload: { stationTeamAvailability?: boolean; eligibleForCleaningHalt?: boolean }
  ) => {
    const db = loadDb();
    requireUser(db, token, ['ADMIN']);
    const st = db.stations.find((s) => s.stationCode.toUpperCase() === code.trim().toUpperCase());
    if (!st) throw new Error('Station not found.');
    if (typeof payload.stationTeamAvailability === 'boolean') st.stationTeamAvailability = payload.stationTeamAvailability;
    if (typeof payload.eligibleForCleaningHalt === 'boolean') st.eligibleForCleaningHalt = payload.eligibleForCleaningHalt;
    saveDb(db);
    return { station: st };
  },

  updateAdminConfig: async (token: string, payload: Partial<OperationalConfig>) => {
    const db = loadDb();
    requireUser(db, token, ['ADMIN']);
    db.operationalConfig = { ...db.operationalConfig, ...payload };
    saveDb(db);
    return { config: db.operationalConfig };
  },

  downloadAdminCsv: async (token: string) => {
    const db = loadDb();
    requireUser(db, token, ['ADMIN']);
    const esc = (v: unknown) => {
      const raw = v === null || v === undefined ? '' : String(v);
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const headers = ['Reference', 'Train', 'Coach', 'Category', 'Priority', 'Status', 'Assigned Staff', 'Created At'];
    const rows = db.complaints.map((c) => [c.complaintReference, c.trainNumber, c.coach, c.issueCategory, c.priority, c.status, c.assignedStaffName ?? 'Unassigned', c.createdAt]);
    const csv = [headers, ...rows].map((r) => r.map(esc).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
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
